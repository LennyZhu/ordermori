import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PAYMENT_URL_MAX_BYTES, validatePaymentUrl, validatePaymentLinkDraft } from '../src/domain/paymentLinkUrl.ts';
import { validatePaymentLinkMethod, paymentLinkSnapshotOfMethod, validatePaymentLinkSnapshot,
  paymentLinkBindingSource, buildPaymentLinkConfirmation, paymentLinkBindingMatches } from '../src/domain/paymentLink.ts';
import { PAYMENT_KINDS, QR_PAYMENT_KINDS, isPaymentKind, isQrPaymentKind, emptyPayment, snapshotOf, paymentName, paymentStatus } from '../src/domain/payment.ts';
import { blankInput, parseCents, money } from '../src/domain/model.ts';
import { OrderStore } from '../src/data/store.ts';
import { SCHEMA_VERSION } from '../src/data/migrations.ts';
import { createSchema } from '../src/backup/data.ts';
import { catalog } from '../src/i18n/catalog.ts';

const date = '2026-12-01T00:00:00.000Z';
const sha256 = async source => createHash('sha256').update(source, 'utf8').digest('hex');
const method = () => ({ kind: 'payment_link', methodId: 'synthetic-method', shopId: 'synthetic-shop', revision: 1,
  serviceName: 'Synthetic Service 合成', accountName: '', confirmed: true, confirmedAt: date, updatedAt: date });
const context = () => ({ requestId: 'synthetic-request', totalMinor: 12345, currency: 'HKD', minorUnitDigits: 2 });
const binding = () => ({ ...context(), shopId: method().shopId, methodId: method().methodId, revision: 1,
  serviceName: method().serviceName, accountName: '', paymentUrl: 'https://checkout.example.invalid/pay?sig=synthetic%2Btoken&n=1&n=2#synthetic' });
const orderContext = () => ({ ...context(), shopId: method().shopId });
const snapshot = () => ({ ...paymentLinkSnapshotOfMethod(method()), paymentUrl: binding().paymentUrl });
async function confirmed() {
  return { ...snapshot(), confirmed: true, confirmedAt: date, confirmation: await buildPaymentLinkConfirmation(binding(), sha256) };
}
const errorCode = code => error => error.code === code && !/synthetic_secret|example\.invalid|https:/i.test(error.message);

test('HTTPS validation preserves the entire signed URL, repeated query order and fragment byte-for-byte', () => {
  const raw = 'HTTPS://Checkout.Example.invalid:443/pay/%2f?b=2&a=1&a=3&sig=synthetic+%2B%25%26%3D#token=%2f';
  assert.deepEqual(validatePaymentUrl(raw), { original: raw, hostname: 'checkout.example.invalid', port: null, displayHost: 'checkout.example.invalid' });
  const long = `https://example.invalid/pay?signature=${'a+b%2B&repeat=1&repeat=2'.repeat(180)}#synthetic`;
  assert.equal(validatePaymentUrl(long).original, long);
});

for (const raw of ['http://example.invalid', 'javascript:synthetic_secret', 'data:text/plain,synthetic_secret',
  'file:///synthetic_secret', 'wallet://synthetic_secret', '//example.invalid/path', '/synthetic_secret', 'example.invalid/pay', '']) {
  test(`URL rejects unsupported scheme or relative input ${JSON.stringify(raw)}`, () => {
    assert.throws(() => validatePaymentUrl(raw), errorCode('url_scheme'));
  });
}
for (const raw of ['https://synthetic_secret@example.invalid', 'https://user:synthetic_secret@example.invalid',
  'https://@example.invalid', 'https://user@@example.invalid']) {
  test(`URL rejects credential structure ${JSON.stringify(raw)}`, () => assert.throws(() => validatePaymentUrl(raw), errorCode('url_credentials')));
}
for (const suffix of [' ', '\t', '\n', '\r', '\0', '\x7f', '\x85', '\u061c', '\u200e', '\u200f', '\u202a', '\u202e', '\u2066', '\u2069', '\ufeff', '\\', '\ud800']) {
  test(`URL and draft reject unsafe character U+${suffix.charCodeAt(0).toString(16)}`, () => {
    const raw = `https://example.invalid/synthetic_secret${suffix}`;
    assert.throws(() => validatePaymentUrl(raw), errorCode('url_characters'));
    assert.throws(() => validatePaymentLinkDraft(raw), errorCode('url_characters'));
  });
}
for (const raw of ['https:example.invalid', 'https:/example.invalid', 'https:///example.invalid', 'https:////example.invalid',
  'https://example.invalid:', 'https://example.invalid:0443', 'https://example.invalid:65536', 'https://example.invalid:abc',
  'https://example.invalid:443:80', 'https://example..invalid', 'https://example.invalid.', 'https://exa%6dple.invalid',
  'https://example\u3002invalid', 'https://ｅxample.invalid', 'https://127.1', 'https://2130706433', 'https://0x7f000001', 'https://0177.0.0.1']) {
  test(`URL rejects ambiguous authority ${JSON.stringify(raw)}`, () => assert.throws(() => validatePaymentUrl(raw), errorCode('url_authority')));
}
test('URL rejects malformed escapes or hosts without disclosing parser errors', () => {
  for (const raw of ['https://example.invalid/synthetic_secret%', 'https://example.invalid/?sig=%2', 'https://example.invalid/#%GG',
    'https://[invalid]/synthetic_secret', 'https://xn--/synthetic_secret']) {
    assert.throws(() => validatePaymentUrl(raw), error => ['url_format','url_authority'].includes(error.code) && !error.message.includes('synthetic_secret'));
  }
  for (const raw of [null, 4, {}, ['https://example.invalid']]) assert.throws(() => validatePaymentUrl(raw), errorCode('url_format'));
});
test('IDN has an ASCII hostname; ports and standard IP literals are explicit, without altering input', () => {
  const raw = 'https://例子.测试:8443/付款?sig=%2f+synthetic#片段';
  assert.deepEqual(validatePaymentUrl(raw), { original: raw, hostname: 'xn--fsqu00a.xn--0zwm56d', port: '8443', displayHost: 'xn--fsqu00a.xn--0zwm56d:8443' });
  assert.equal(validatePaymentUrl('https://127.0.0.1:8443/pay').displayHost, '127.0.0.1:8443');
  assert.equal(validatePaymentUrl('https://[2001:db8::1]:8443/pay').displayHost, '[2001:db8::1]:8443');
  assert.equal(validatePaymentUrl('https://example.invalid:65535/pay').port, '65535');
});
test('UTF-8 limit includes multibyte characters and supplementary code points; over-limit input is never truncated', () => {
  for (const unit of ['a', '界', '😀']) {
    const base = 'https://example.invalid/';
    const length = Buffer.byteLength(unit);
    const count = Math.floor((PAYMENT_URL_MAX_BYTES - Buffer.byteLength(base)) / length);
    const raw = base + unit.repeat(count) + 'a'.repeat(PAYMENT_URL_MAX_BYTES - Buffer.byteLength(base) - count * length);
    assert.equal(Buffer.byteLength(raw), 8192);
    assert.equal(validatePaymentUrl(raw).original, raw);
    assert.equal(validatePaymentLinkDraft(raw), raw);
    assert.throws(() => validatePaymentUrl(raw + 'a'), errorCode('url_too_long'));
    assert.throws(() => validatePaymentLinkDraft(raw + 'a'), errorCode('url_too_long'));
    assert.equal(Buffer.byteLength(raw), 8192);
  }
});
test('draft syntax is deliberately incomplete, bounded and distinct from a formal URL', () => {
  for (const raw of ['', 'https:', 'https://', 'https://example.invalid/pay?sig=%2']) {
    assert.equal(validatePaymentLinkDraft(raw), raw);
    assert.throws(() => validatePaymentUrl(raw));
  }
  assert.throws(() => validatePaymentUrl(' https://example.invalid'), errorCode('url_characters'));
});
test('all new fixed diagnostics have English coverage and never include sensitive input', async () => {
  const errors = [];
  for (const raw of ['https://example.invalid/' + 'a'.repeat(8192), 'https://example.invalid/ synthetic_secret',
    'http://example.invalid/synthetic_secret', 'https:///synthetic_secret', 'https://synthetic_secret@example.invalid',
    'https://example.invalid/synthetic_secret%']) {
    try { validatePaymentUrl(raw); } catch (error) { errors.push(error); }
  }
  try { validatePaymentLinkMethod({}); } catch (error) { errors.push(error); }
  try { await buildPaymentLinkConfirmation(binding(), async () => { throw Error('synthetic_secret'); }); }
  catch (error) { errors.push(error); }
  assert.equal(errors.length, 8);
  for (const error of errors) {
    const translated = catalog.find(entry => entry.zh === error.message);
    assert.ok(translated && !/\p{Script=Han}/u.test(translated.en));
    assert.doesNotMatch(error.message, /synthetic_secret|example\.invalid/);
    assert.deepEqual(error.fields, {});
  }
});

test('shop consent never becomes order consent, and shop payload forbids global URL or unknown fields', async () => {
  const selected = paymentLinkSnapshotOfMethod(method());
  assert.equal(selected.paymentUrl, ''); assert.equal(selected.confirmed, false);
  assert.equal(selected.confirmedAt, null); assert.equal(selected.confirmation, null);
  assert.deepEqual(await validatePaymentLinkSnapshot(selected, orderContext(), sha256), selected);
  assert.deepEqual(validatePaymentLinkMethod({ ...method(), confirmed: false, confirmedAt: null }), { ...method(), confirmed: false, confirmedAt: null });
  for (const patch of [{ paymentUrl: binding().paymentUrl }, { version: 2 }, { kind: 'bank' }, { serviceName: '' },
    { serviceName: ' '.repeat(5) }, { accountName: '界'.repeat(121) }, { serviceName: '😀'.repeat(121) },
    { confirmed: false }, { confirmedAt: 'invalid' }, { updatedAt: '2026-02-30T00:00:00.000Z' }]) {
    assert.throws(() => validatePaymentLinkMethod({ ...method(), ...patch }), errorCode('payment_link_structure'));
  }
  assert.equal(validatePaymentLinkMethod({ ...method(), serviceName: '😀'.repeat(120) }).serviceName, '😀'.repeat(120));
});
test('formal V2 accepts empty or valid unconfirmed links, never invalid nonempty links or mixed confirmation states', async () => {
  assert.deepEqual(await validatePaymentLinkSnapshot(snapshot(), orderContext(), sha256), snapshot());
  for (const patch of [{ version: 1 }, { kind: 'fps' }, { qrAssetId: 'synthetic-image' }, { fpsValue: '' },
    { confirmedAt: date }, { confirmation: {} }, { confirmed: true }, { revision: 0 }, { accountName: 3 }, { serviceName: '' }]) {
    await assert.rejects(validatePaymentLinkSnapshot({ ...snapshot(), ...patch }, orderContext(), sha256), errorCode('payment_link_structure'));
  }
  await assert.rejects(validatePaymentLinkSnapshot({ ...snapshot(), paymentUrl: 'https://' }, orderContext(), sha256), errorCode('url_authority'));
  await assert.rejects(validatePaymentLinkSnapshot(snapshot(), { ...orderContext(), shopId: 'another-shop' }, sha256), errorCode('payment_link_structure'));
  const missing = snapshot(); delete missing.accountName;
  await assert.rejects(validatePaymentLinkSnapshot(missing, orderContext(), sha256));
});
test('binding uses an exact versioned SHA-256 tuple and is deterministic; a hash alone is not consent', async () => {
  const input = binding(), proof = await buildPaymentLinkConfirmation(input, sha256);
  const source = JSON.stringify([1, input.shopId, input.requestId, input.methodId, input.revision,
    input.serviceName, input.accountName, input.paymentUrl, input.totalMinor, input.currency, input.minorUnitDigits]);
  assert.equal(paymentLinkBindingSource(input), source);
  assert.equal(proof.sourceHash, createHash('sha256').update(source).digest('hex'));
  assert.deepEqual(await buildPaymentLinkConfirmation(input, sha256), proof);
  assert.equal(await paymentLinkBindingMatches(proof, input, sha256), true);
  assert.equal(Object.hasOwn(proof, 'confirmed'), false);
  assert.equal(Object.hasOwn(proof, 'confirmedAt'), false);
  assert.equal(snapshot().confirmed, false);
  const value = await confirmed();
  assert.deepEqual(await validatePaymentLinkSnapshot(value, orderContext(), sha256), value);
});
for (const [key, next] of Object.entries({ requestId: 'other-order', shopId: 'other-shop', methodId: 'other-method', revision: 2,
  serviceName: 'Other Service', accountName: 'Other Payee', paymentUrl: 'https://example.invalid/other', totalMinor: 12346,
  currency: 'TWD', minorUnitDigits: 0 })) {
  test(`old confirmation cannot match changed ${key}`, async () => {
    const proof = await buildPaymentLinkConfirmation(binding(), sha256);
    assert.equal(await paymentLinkBindingMatches(proof, { ...binding(), [key]: next }, sha256), false);
  });
}
test('status, order revision and confirmation time are outside the binding; draft reload does not inherit consent', async () => {
  const input = binding(), proof = await buildPaymentLinkConfirmation(input, sha256);
  for (const extra of [{ orderRevision: 5, paymentStatus: 'paid' }, { orderRevision: 6, paymentStatus: 'unpaid' }, { confirmedAt: '2026-12-02T00:00:00.000Z' }]) {
    assert.equal(await paymentLinkBindingMatches(proof, { ...input, ...extra }, sha256), true);
  }
  const saved = await confirmed();
  assert.deepEqual(await validatePaymentLinkSnapshot(JSON.parse(JSON.stringify(saved)), orderContext(), sha256), saved);
  assert.equal(paymentLinkSnapshotOfMethod(method()).confirmed, false);
});
test('confirmed V2 rejects nested unknown fields, corrupt proofs, empty links and mismatched actual order contexts', async () => {
  const value = await confirmed();
  for (const patch of [{ version: 2 }, { sourceHash: 'a'.repeat(64) }, { extra: true }, { totalMinor: '12345' }]) {
    await assert.rejects(validatePaymentLinkSnapshot({ ...value, confirmation: { ...value.confirmation, ...patch } }, orderContext(), sha256));
  }
  for (const patch of [{ paymentUrl: '' }, { confirmedAt: null }, { confirmation: null }, { confirmed: false }]) {
    await assert.rejects(validatePaymentLinkSnapshot({ ...value, ...patch }, orderContext(), sha256));
  }
  for (const patch of [{ requestId: 'other-request' }, { totalMinor: 1 }, { currency: 'JPY', minorUnitDigits: 0 }]) {
    await assert.rejects(validatePaymentLinkSnapshot(value, { ...orderContext(), ...patch }, sha256));
  }
  for (const bad of [null, [], {}, { ...value, [Symbol('unexpected')]: true }]) {
    await assert.rejects(validatePaymentLinkSnapshot(bad, orderContext(), sha256));
  }
});
test('binding validates safe positive amounts, HKD/2 only, and sanitizes digest failures', async () => {
  for (const patch of [{ totalMinor: 0 }, { totalMinor: -1 }, { totalMinor: 1.1 }, { totalMinor: Number.MAX_SAFE_INTEGER + 1 },
    { totalMinor: NaN }, { requestId: '' }, { revision: 1.5 }, { currency: 'TWD' }, { minorUnitDigits: 0 }]) {
    await assert.rejects(buildPaymentLinkConfirmation({ ...binding(), ...patch }, sha256), errorCode('payment_link_structure'));
  }
  await buildPaymentLinkConfirmation({ ...binding(), totalMinor: Number.MAX_SAFE_INTEGER }, sha256);
  await assert.rejects(buildPaymentLinkConfirmation(binding(), async () => { throw new Error(binding().paymentUrl); }), errorCode('payment_link_digest'));
  await assert.rejects(buildPaymentLinkConfirmation(binding(), async () => 'not-a-hash'), errorCode('payment_link_structure'));
});
test('async digest cannot mix a mutated input context with an earlier source', async () => {
  const input = binding();
  const proof = await buildPaymentLinkConfirmation(input, async source => { input.totalMinor = 999; return sha256(source); });
  assert.equal(proof.totalMinor, context().totalMinor);
  const value = await confirmed();
  const checked = await validatePaymentLinkSnapshot(value, orderContext(), async source => {
    value.paymentUrl = 'https://example.invalid/changed'; value.confirmation.sourceHash = '0'.repeat(64); return sha256(source);
  });
  assert.equal(checked.paymentUrl, binding().paymentUrl);
  assert.notEqual(checked.confirmation.sourceHash, '0'.repeat(64));
});
test('legacy five kinds, V1 serialization order, four QR kinds and HKD money remain unchanged', () => {
  assert.deepEqual(PAYMENT_KINDS, ['fps','payme','alipayhk','wechat_pay_hk','bank']);
  assert.deepEqual(QR_PAYMENT_KINDS, ['fps','payme','alipayhk','wechat_pay_hk']);
  for (const kind of PAYMENT_KINDS) {
    assert.equal(isQrPaymentKind(kind), kind !== 'bank');
    const value = { ...emptyPayment(), version: 1, kind, methodId: 'synthetic', shopId: 'synthetic', revision: 1, confirmedAt: null };
    assert.deepEqual(Object.keys(snapshotOf(value)), ['version','methodId','shopId','kind','revision','fpsType','fpsValue','bankName','accountName','accountNumber','qrAssetId','confirmed','confirmedAt']);
    assert.equal(snapshotOf(value).version, 1);
    assert.equal(paymentStatus(kind, value, 'none'), 'not_configured');
    assert.equal(typeof paymentName[kind], 'string');
  }
  assert.equal(isPaymentKind('payment_link'), false); assert.equal(isQrPaymentKind('payment_link'), false);
  assert.equal(parseCents('100.01'), 10001); assert.equal(money(10001), 'HK$100.01');
});
test('legacy UI APIs remain isolated and historical v11 SQLite rejects the new type', async () => {
  const db = new DatabaseSync(':memory:');
  const port = { exec: async sql => db.exec(sql), run: async (sql, params = []) => db.prepare(sql).run(...params),
    first: async (sql, params = []) => db.prepare(sql).get(...params) ?? null, all: async (sql, params = []) => db.prepare(sql).all(...params) };
  let seq = 0;
  const store = new OrderStore(port, () => `synthetic-${++seq}`, () => date);
  try {
    await createSchema(port, 11);
    db.exec('PRAGMA foreign_keys=ON');
    db.prepare('INSERT INTO shops(id,name,description,updated_at) VALUES(?,?,?,?)').run('synthetic-shop', 'Synthetic', '', date);
    db.prepare('INSERT INTO app_state(id,profile_id,active_shop_id) VALUES(1,?,?)').run('synthetic-profile','synthetic-shop');
    assert.equal(SCHEMA_VERSION, 14); assert.equal(db.prepare('PRAGMA user_version').get().user_version, 11);
    const draft = await store.openDraft(), input = { ...blankInput('item'), buyer: 'Synthetic Buyer', items: [{ id: 'item', name: 'Synthetic Product', price: '12', quantity: '1' }] };
    await assert.rejects(store.inspectPayment(snapshot()), { code: 'payment' });
    await assert.rejects(store.savePaymentMethod('payment_link', emptyPayment()), { code: 'payment' });
    await assert.rejects(store.createOrder(draft.requestId, { ...input, payment: snapshot() }), { code: 'payment_link_data' });
    assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n, 0);
    assert.equal(db.prepare('SELECT count(*) n FROM quota_events').get().n, 0);
    assert.equal((await store.openDraft()).requestId, draft.requestId);
    const id = await store.createOrder(draft.requestId, input);
    assert.throws(() => db.prepare('INSERT INTO order_payment_snapshots(order_id,shop_id,kind,payload) VALUES(?,?,?,?)')
      .run(id, draft.shopId, 'payment_link', JSON.stringify(snapshot())), /CHECK constraint failed/);
  } finally { db.close(); }
});
