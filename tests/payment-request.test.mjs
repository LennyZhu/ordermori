import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fixture, port, DATE } from './helpers/notice-bilingual.mjs';
import { legacyNoticeContext } from './helpers/legacy-notice-context.mjs';
import { OrderStore } from '../src/data/store.ts';
import { blankInput, editable, DomainError } from '../src/domain/model.ts';
import { buildCurrencyPaymentLinkConfirmation, paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { pendingLink, editorFromOrder, validateEditorPaymentLink, draftFromEditor } from '../src/ui/paymentLinkEditor.ts';
import { validatePaymentUrl, validateCurrentPaymentUrl } from '../src/domain/paymentLinkUrl.ts';
import { buildNotice, firstNoticeLocale, isLinkNotice, noticeSourceKey, noticeTextBlocks } from '../src/domain/notice.ts';
import { buildPaymentMessage } from '../src/domain/paymentMessage.ts';
import { PaymentRequestCopier } from '../src/domain/paymentClipboard.ts';
import { prepareNoticeExport, NoticeExporter } from '../src/domain/noticeExport.ts';
import { noticeDiagnostic } from '../src/domain/noticeDiagnostics.ts';
import { pngCrc } from '../src/domain/noticePixels.ts';
import { readNoticePngHeader } from '../src/domain/noticePng.ts';
import { readBackupData, validateDataAsync, mediaReferences, replaceData, checkSchema, migrateInspected } from '../src/backup/data.ts';
import { writeArchive, inspectArchive, copyEntry } from '../src/backup/archive.ts';
import { parseManifest, verifySummary } from '../src/backup/manifest.ts';
import { verifyBackupMedia } from '../src/backup/media.ts';
import { stackPaymentCopyButtons } from '../src/ui/paymentRequestLayout.ts';
import { noticePreviewLoadProblem, noticePreviewProblem } from '../src/ui/noticePreviewProblem.ts';

const hash = value => createHash('sha256').update(value).digest('hex');
const v1Goldens = JSON.parse(readFileSync(new URL('./fixtures/notice-v1-a3a-goldens.json', import.meta.url), 'utf8'));
for (const g of v1Goldens.cases) test(`[frozen A3A V1 golden] ${g.kind}/${g.template}/${g.locale}/${g.removeBranding ? 'unbranded' : 'branded'}`, () => {
  assert.equal(v1Goldens.baseline, '60870dcc48be9f31da29c09c187d90210a4f6a90');
  const document = buildNotice(legacyNoticeContext(g.kind, g.template, g.locale, g.removeBranding));
  assert.equal(document.version, 1); assert.ok(!('currency' in document) && !('minorUnitDigits' in document));
  assert.equal(hash(noticeSourceKey(document)), g.sourceHash);
  assert.equal(hash(JSON.stringify(noticeTextBlocks(document))), g.textHash);
});
const sha = async value => hash(value);
const raw = 'https://例子.example.invalid:8443/pay?z=1&z=2&sig=synthetic+%2B%25#synthetic-token';
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const source = bytes => ({ size: bytes.length, read: async (offset, length) => new Uint8Array(bytes.subarray(offset, offset + length)) });
const reference = async () => { const db = new DatabaseSync(':memory:'); return { db: port(db), close: async () => db.close() }; };
function png() {
  const chunk = (type, data) => { const name = Buffer.from(type), out = Buffer.alloc(data.length + 12); out.writeUInt32BE(data.length); name.copy(out, 4); data.copy(out, 8); out.writeUInt32BE((pngCrc(Buffer.concat([name, data])) ^ 0xffffffff) >>> 0, out.length - 4); return out; };
  const header = Buffer.alloc(13); header.writeUInt32BE(1080); header.writeUInt32BE(16, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc((1080 * 4 + 1) * 16, 255); for (let y = 0; y < 16; y++) rows[y * (1080 * 4 + 1)] = 0;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
async function setup({ pro = false, payee = 'Synthetic Payee', url = raw, service = 'Synthetic checkout', confirmed = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ordermori-a3b-')), f = await fixture(undefined, false, join(dir, 'live.sqlite'));
  f.clock = 0; f.digestHook = null; f.rightsRevision = 0; f.pro = pro;
  f.runtime = { nonce: randomUUID, nowMs: () => f.clock, sha256: async text => { await f.digestHook?.(text); return hash(text); } };
  f.rights = { current: () => ({ revision: f.rightsRevision, transactionId: f.pro ? 'synthetic' : null, unlimited: f.pro }),
    refresh: async () => f.rights.current(), assertCurrent: grant => { if (grant.revision !== f.rightsRevision) throw Error('synthetic rights changed'); } };
  f.store = new OrderStore(f.adapter, f.newId, () => DATE, async () => 'available', f.rights, f.runtime);
  const method = await f.store.savePaymentLinkMethod({ serviceName: service, accountName: payee, confirmed: true }, null), draft = await f.store.openDataDraft();
  f.value = { ...blankInput('item'), buyer: 'PRIVATE BUYER', note: 'PRIVATE NOTE / ADDRESS / CONTACT', items: [{ id: 'item', name: 'Synthetic item', price: '12.34', quantity: '2' }], payment: { ...paymentLinkSnapshotOfMethod(method), paymentUrl: url } };
  const options = confirmed ? await authorize(f, { requestId: draft.requestId }, f.value) : {};
  f.id = await f.store.createOrder(draft.requestId, f.value, options); f.dir = dir;
  f.close = () => { f.db.close(); rmSync(dir, { recursive: true, force: true }); }; return f;
}
async function authorize(f, target, value) { const review = await f.store.preparePaymentLinkReview(target, value); const result = await f.store.confirmPaymentLinkReview(review.reviewId); return { paymentLinkConfirmationToken: result.confirmationToken }; }
async function select(f, template = 'editorial', locale = 'zh-HK', removeBranding = false) {
  const c = await f.store.getNoticeContext(f.id);
  await f.store.saveNoticePreferences(f.id, c.detail.order.revision, c.preferences.revision, { template, locale, includeNote: false, removeBranding });
  return f.store.getPaymentRequest(f.id);
}
async function saveFile(f, document = null) {
  document ??= await f.store.getPaymentRequest(f.id); const id = randomUUID(), bytes = png();
  const file = { id, orderId: f.id, shopId: document.shopId, orderRevision: document.orderRevision, preferencesRevision: document.preferencesRevision,
    template: document.template, locale: document.locale, ...(document.branding === '' ? { branding: '' } : {}), relativePath: `payment-notices/${id}.png`,
    width: 1080, height: 16, bytes: bytes.length, sha256: hash(bytes), dataHash: hash(noticeSourceKey(document)), createdAt: DATE };
  await f.store.recordNoticeFile(file, noticeSourceKey(document)); return { file, bytes, document };
}
async function changeLink(f, url = raw + '&changed=1') {
  const detail = await f.store.getStoredOrder(f.id), value = editorFromOrder(detail);
  value.payment = { ...pendingLink(value.payment), paymentUrl: url };
  const options = await authorize(f, { orderId: f.id, revision: detail.order.revision }, value);
  await f.store.updateOrder(f.id, detail.order.revision, value, options);
  return value;
}
const rows = f => Object.fromEntries(['orders','order_items','order_payment_snapshots','notice_preferences','notice_files','status_history','quota_events','quota_state','app_state'].map(table => [table, f.db.prepare(`SELECT * FROM ${table}`).all()]));
async function blocked(f, file) {
  let writes = 0;
  await assert.rejects(f.store.getPaymentRequest(f.id));
  for (const kind of ['link', 'message']) await assert.rejects(f.store.copyPaymentRequest(f.id, kind, async () => { writes++; return true; }));
  await assert.rejects(prepareNoticeExport(f.store, file, sha, async () => 'file:///synthetic.png'));
  await assert.rejects(f.store.handoffNoticeFile(file, async () => { writes++; }, () => true));
  assert.equal(writes, 0);
}

test('[SQLite] one fresh formal gate permits confirmed V2 requests without mutating financial, quota or history rows', async () => {
  const f = await setup(); try {
    const document = await f.store.getPaymentRequest(f.id), before = rows(f), copied = [];
    assert.equal(document.version, 2); assert.equal(document.currency, 'HKD'); assert.equal(document.minorUnitDigits, 2);
    assert.equal(document.requestId, document.payment.confirmation.requestId); assert.equal(document.totalCents, 2468); assert.equal(document.qr, null);
    await f.store.copyPaymentRequest(f.id, 'link', async text => { copied.push(text); return true; });
    await f.store.copyPaymentRequest(f.id, 'message', async text => { copied.push(text); return true; });
    assert.equal(copied[0], raw); assert.ok(copied[1].includes(raw)); assert.deepEqual(rows(f), before);
  } finally { f.close(); }
});
for (const defect of ['empty', 'pending', 'scheme', 'hash', 'proofAmount', 'actualAmount', 'request', 'shop', 'rowKind', 'currency']) {
  test(`[SQLite qualification] ${defect} blocks generation, export, raw copy and message copy`, async () => {
    const f = await setup(); try {
      const { file } = await saveFile(f), p = (await f.store.getOrder(f.id)).payment;
      if (defect === 'empty') { p.paymentUrl = ''; p.confirmed = false; p.confirmedAt = null; p.confirmation = null; }
      if (defect === 'pending') { p.confirmed = false; p.confirmedAt = null; p.confirmation = null; }
      if (defect === 'scheme') p.paymentUrl = 'javascript:synthetic';
      if (defect === 'hash') p.confirmation.sourceHash = 'f'.repeat(64);
      if (defect === 'proofAmount') p.confirmation.totalMinor++;
      if (defect === 'request') p.confirmation.requestId = 'different-order-request';
      if (defect === 'shop') p.shopId = 'different-shop';
      if (defect === 'actualAmount') f.db.prepare("UPDATE orders SET shipping_method='custom',shipping_cents=1,total_cents=total_cents+1 WHERE id=?").run(f.id);
      if (defect === 'currency') { f.db.exec('DROP TRIGGER order_currency_immutable; PRAGMA ignore_check_constraints=ON'); f.db.prepare("UPDATE orders SET currency='USD' WHERE id=?").run(f.id); f.db.exec('PRAGMA ignore_check_constraints=OFF'); }
      f.db.prepare('UPDATE order_payment_snapshots SET payload=?,kind=? WHERE order_id=?').run(JSON.stringify(p), defect === 'rowKind' ? 'bank' : 'payment_link', f.id);
      await blocked(f, file);
    } finally { f.close(); }
  });
}
for (const state of ['paid', 'refunded', 'cancelled', 'fulfilled', 'inconsistent']) {
  test(`[SQLite qualification] ${state} cannot initiate a current payment request`, async () => {
    const f = await setup(); try {
      const { file } = await saveFile(f);
      const act = async action => { const d = await f.store.getOrder(f.id); await f.store.changeStatus(f.id, d.order.revision, action, 'Synthetic reason'); };
      if (state === 'cancelled') await act('cancel');
      else if (state === 'inconsistent') f.db.prepare("UPDATE orders SET payment_status='paid',paid_at=?,financial_locked_at=? WHERE id=?").run(DATE, DATE, f.id);
      else { await act('mark_paid'); if (state === 'refunded') await act('refund'); if (state === 'fulfilled') await act('fulfill'); }
      await blocked(f, file); assert.equal((await f.store.listNoticeFiles(f.id))[0].sha256, file.sha256);
    } finally { f.close(); }
  });
}
test('[SQLite qualification] a valid confirmation from another real order cannot authorize outputs', async () => {
  const f = await setup(); try {
    const first = (await f.store.getOrder(f.id)).payment, draft = await f.store.openDataDraft();
    const value = { ...f.value, payment: pendingLink(first) }, options = await authorize(f, { requestId: draft.requestId }, value);
    f.id = await f.store.createOrder(draft.requestId, value, options); const { file } = await saveFile(f);
    f.db.prepare('UPDATE order_payment_snapshots SET payload=? WHERE order_id=?').run(JSON.stringify(first), f.id);
    await blocked(f, file);
  } finally { f.close(); }
});
test('[SQLite] corrected former payment can request with its original locked snapshot, while edits remain impossible', async () => {
  const f = await setup(); try {
    const p = (await f.store.getOrder(f.id)).payment;
    await f.store.changeStatus(f.id, 1, 'mark_paid', ''); await f.store.changeStatus(f.id, 2, 'correct_payment', 'Synthetic correction');
    const detail = await f.store.getOrder(f.id); assert.equal(editable(detail.order, detail.financialState), false);
    assert.deepEqual((await f.store.getPaymentRequest(f.id)).payment, p);
    const copied = []; await f.store.copyPaymentRequest(f.id, 'link', async text => { copied.push(text); return true; }); assert.deepEqual(copied, [raw]);
    await assert.rejects(f.store.updateOrder(f.id, detail.order.revision, { ...editorFromOrder(detail), payment: { ...pendingLink(p), paymentUrl: 'https://changed.example.invalid' } }), { code: 'locked' });
    await saveFile(f); assert.deepEqual((await f.store.getOrder(f.id)).payment, p);
  } finally { f.close(); }
});
test('[SQLite] changed total revokes output until a new explicit confirmation', async () => {
  const f = await setup(); try {
    const { file } = await saveFile(f), d = await f.store.getOrder(f.id);
    await f.store.updateOrder(f.id, d.order.revision, { ...editorFromOrder(d), discount: '1.00' }); await blocked(f, file);
    const next = await f.store.getOrder(f.id), value = editorFromOrder(next), options = await authorize(f, { orderId: f.id, revision: next.order.revision }, value);
    await f.store.updateOrder(f.id, next.order.revision, value, options); assert.equal((await f.store.getPaymentRequest(f.id)).totalCents, 2368);
  } finally { f.close(); }
});

// Executes NoticePaper and all Copy components through React SSR, with native
// primitives/SVG adapted to HTML. No native layout, rasterization or view-shot.
const require = createRequire(import.meta.url), paperModule = { exports: {} };
const native = tag => function NativePrimitive({ children }) { return React.createElement(tag, null, children); };
const compiled = ts.transpileModule(readFileSync('src/ui/NoticePaper.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
runInNewContext(compiled, { exports: paperModule.exports, module: paperModule, require: name => {
  if (name === 'react-native') return { View: native('div'), Text: native('span'), Image: () => { throw Error('Link notice must not render a QR asset'); }, Platform: { OS: 'ios' }, StyleSheet: { hairlineWidth: 1 } };
  if (name === 'react-native-svg') return { __esModule: true, default: native('svg'), Path: native('path') };
  if (name === '../domain/notice') return { noticeTextBlocks };
  if (name === '../data/paymentFiles') return { paymentAssetUri: () => { throw Error('No link QR'); } };
  return require(name);
} });
const renderPaper = document => renderToStaticMarkup(React.createElement(paperModule.exports.NoticePaper, { document, width: 360, observe: {} }));
for (const pro of [false, true]) for (const template of ['editorial', 'soft']) for (const locale of ['zh-HK', 'en']) {
  test(`[React SSR/native adapters, no pixels] HKD ${template}/${locale}/${pro ? 'Pro without branding' : 'Free branded'}`, async () => {
    const f = await setup({ pro, service: 'S'.repeat(120), payee: pro ? '' : 'Synthetic Payee' }); try {
      const d = await select(f, template, locale, pro), blocks = noticeTextBlocks(d), rendered = renderPaper(d);
      assert.ok(rendered.includes('S'.repeat(120))); assert.ok(rendered.includes('xn--fsqu00a.example.invalid:8443'));
      assert.ok(rendered.includes(locale === 'en' ? 'Use the payment link sent separately by the shop.' : '請使用商家另行傳送的付款連結。'));
      assert.ok(rendered.includes(locale === 'en' ? 'Check the recipient, amount and currency before paying.' : '付款前請核對收款對象、金額及幣別。'));
      assert.equal(rendered.includes('Made with OrderMori'), !pro); assert.equal(blocks.payee, pro ? undefined : 'Synthetic Payee');
      assert.ok(!rendered.includes(raw) && !rendered.includes('synthetic-token') && !rendered.includes('sig='));
      assert.equal(d.qr, null); assert.equal(blocks.qrLabel, undefined); assert.equal(blocks.qrReminder, undefined);
    } finally { f.close(); }
  });
}
test('[React SSR/native adapters] long payment domain is fully present without truncation props', async () => {
  const host = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.example.invalid:8443`, f = await setup({ url: `https://${host}/pay?secret=synthetic` }); try {
    const d = await f.store.getPaymentRequest(f.id); assert.ok(renderPaper(d).includes(host));
    assert.doesNotMatch(readFileSync('src/ui/NoticePaper.tsx', 'utf8'), /numberOfLines|ellipsizeMode/);
  } finally { f.close(); }
});
test('[B3B React SSR/native adapters] both templates retain the full V3 strings for all currencies, languages and branding', async () => {
  const f = await setup({ service: 'S'.repeat(120) });
  try {
    const link = await f.store.getNoticeContext(f.id), longName = '長品名'.repeat(40), max = Number.MAX_SAFE_INTEGER;
    const amounts = { CNY: 'CN¥90,071,992,547,409.91', TWD: 'NT$90,071,992,547,409.91', JPY: '¥9,007,199,254,740,991', KRW: '₩9,007,199,254,740,991' };
    for (const currency of Object.keys(amounts)) for (const kind of ['bank', 'payment_link']) {
      const c = kind === 'bank' ? legacyNoticeContext('bank', 'editorial', 'zh-HK', false) : structuredClone(link);
      const digits = currency === 'TWD' || currency === 'CNY' ? 2 : 0, o = c.detail.order;
      Object.assign(o, { currency, minor_unit_digits: digits, subtotal_cents: max, total_cents: max, shipping_method: 'included', shipping_cents: 0, discount_cents: 0 });
      const first = c.detail.items[0];
      c.detail.items = [{ ...first, position: 0, name_snapshot: longName, quantity: 1, unit_price_cents: max, line_total_cents: max },
        { ...first, id: randomUUID(), position: 1, name_snapshot: 'LAST PRODUCT', quantity: 999, unit_price_cents: 0, line_total_cents: 0 }];
      if (kind === 'payment_link') c.detail.payment.confirmation = await buildCurrencyPaymentLinkConfirmation({
        ...c.detail.payment, requestId: o.creation_request_id, totalMinor: max, currency, minorUnitDigits: digits,
      }, sha);
      for (const template of ['editorial', 'soft']) for (const locale of ['zh-HK', 'en']) for (const pro of [false, true]) {
        const document = buildNotice({ ...c, preferences: { ...c.preferences, template, locale, removeBranding: true }, canRemoveBranding: pro });
        const output = renderPaper(document);
        assert.ok(output.includes(amounts[currency]) && output.includes(` · ${currency}`));
        assert.ok(output.includes(longName) && output.includes('LAST PRODUCT') && output.includes('999'));
        assert.equal(output.includes('Made with OrderMori'), !pro);
        if (kind === 'payment_link') {
          assert.ok(output.includes('xn--fsqu00a.example.invalid:8443'));
          assert.doesNotMatch(output, /sig=|synthetic-token/);
        } else assert.ok(output.includes(locale === 'en' ? 'Check that the account is suitable' : '轉帳前請核對適用的銀行帳戶'));
      }
    }
  } finally { f.close(); }
});
for (const locale of ['zh-HK', 'en']) test(`[message] ${locale} uses saved notice language and historical snapshots without private buyer/note/address`, async () => {
  const f = await setup({ payee: '' }); try {
    await select(f, 'editorial', locale); await f.store.saveShop('CURRENT SHOP MUST NOT APPEAR', 'CURRENT DESCRIPTION');
    const document = await f.store.getPaymentRequest(f.id), text = buildPaymentMessage(document), copied = [];
    assert.ok(text.includes(document.shopName) && text.includes(document.number)); assert.ok(text.includes('HKD') && text.includes('24.68'));
    assert.ok(text.includes(raw)); assert.doesNotMatch(text, /PRIVATE BUYER|PRIVATE NOTE|ADDRESS|CONTACT|CURRENT SHOP|CURRENT DESCRIPTION|Payee:|收款人：/);
    assert.ok(text.includes(locale === 'en' ? 'Total due:' : '應付金額：'));
    await f.store.copyPaymentRequest(f.id, 'message', async value => { copied.push(value); return true; }); assert.deepEqual(copied, [text]);
  } finally { f.close(); }
});
test('[clipboard mock + SQLite] exact raw string, default notice language and successful handoff timing', async () => {
  const f = await setup(); try {
    const copier = new PaymentRequestCopier(), writeWait = deferred(), started = deferred(); let feedback = false, text = '';
    const promise = copier.run(f.store, f.id, 'link', async () => async value => { text = value; started.resolve(); return writeWait.promise; }, () => true).then(result => { feedback = true; return result; });
    await started.promise; assert.equal(feedback, false); assert.equal(text, raw); writeWait.resolve(true);
    assert.match(await promise, /已複製/); assert.equal(feedback, true);
    const d = await f.store.getPaymentRequest(f.id); assert.equal(d.locale, 'zh-HK'); assert.match(buildPaymentMessage(d), /應付金額/);
  } finally { f.close(); }
});
test('[clipboard mock] duplicate clicks, native false/rejection, safe errors and retry', async () => {
  const f = await setup(); try {
    const copier = new PaymentRequestCopier(), wait = deferred();
    const first = copier.run(f.store, f.id, 'link', async () => { await wait.promise; return async () => true; }, () => true);
    await assert.rejects(copier.run(f.store, f.id, 'message', async () => async () => true, () => true), { code: 'payment_copy_busy' }); wait.resolve(); await first;
    for (const write of [async () => false, async () => { throw Error(raw + ' native secret'); }]) {
      await assert.rejects(copier.run(f.store, f.id, 'link', async () => write, () => true), error => error.code === 'payment_copy' && !error.message.includes(raw) && !error.cause);
    }
    assert.match(await copier.run(f.store, f.id, 'message', async () => async () => true, () => true), /訊息已複製/);
  } finally { f.close(); }
});
test('[production adapter with mocked Expo module + SQLite] explicit native write receives raw text; background never reads or writes clipboard', async () => {
  const f = await setup(); try {
    const code = ts.transpileModule(readFileSync('src/data/paymentClipboardNative.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} }, state = { currentState: 'active' }, writes = [];
    const api = new Proxy({ setStringAsync: async text => { writes.push(text); return true; } }, { get(target, name) { if (name === 'setStringAsync' || name === '__esModule') return target[name]; throw Error('Unexpected clipboard read'); } });
    runInNewContext(code, { module, exports: module.exports, require: name => {
      if (name === 'react-native') return { AppState: state };
      if (name === '../domain/paymentClipboard') return { PaymentRequestCopier };
      if (name === '../domain/model') return { DomainError };
      if (name === '../domain/notice') return { firstNoticeLocale };
      if (name === 'expo') return { requireOptionalNativeModule: () => api };
      throw Error('Unexpected module');
    } });
    assert.match(await module.exports.copyNativePaymentRequest(f.store, f.id, 'link', () => true), /已複製/); assert.deepEqual(writes, [raw]);
    state.currentState = 'background'; await assert.rejects(module.exports.copyNativePaymentRequest(f.store, f.id, 'message', () => true)); assert.deepEqual(writes, [raw]);
  } finally { f.close(); }
});
test('[production adapter mock + SQLite] first message uses first-notice language policy, then follows saved output language independently', async () => {
  const f = await setup(); try {
    const code = ts.transpileModule(readFileSync('src/data/paymentClipboardNative.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const module = { exports: {} }, writes = [];
    runInNewContext(code, { module, exports: module.exports, require: name => {
      if (name === 'react-native') return { AppState: { currentState: 'active' } };
      if (name === '../domain/paymentClipboard') return { PaymentRequestCopier };
      if (name === '../domain/model') return { DomainError };
      if (name === '../domain/notice') return { firstNoticeLocale };
      if (name === 'expo') return { requireOptionalNativeModule: () => ({ setStringAsync: async text => { writes.push(text); return true; } }) };
      throw Error('Unexpected module');
    } });
    await module.exports.copyNativePaymentRequest(f.store, f.id, 'message', () => true, 'en');
    assert.match(writes[0], /Total due:/); assert.equal((await f.store.getNoticeContext(f.id)).preferences.locale, 'en');
    await module.exports.copyNativePaymentRequest(f.store, f.id, 'message', () => true, 'zh-HK');
    assert.match(writes[1], /Total due:/); assert.equal((await f.store.listNoticeFiles(f.id)).length, 0);
    assert.equal((await f.store.getQuota()).used, 1);
  } finally { f.close(); }
});
test('[clipboard mock + SQLite] module-loading delay rechecks current status before any native write', async () => {
  const f = await setup(); try {
    const load = deferred(), copier = new PaymentRequestCopier(); let writes = 0;
    const promise = copier.run(f.store, f.id, 'link', async () => { await load.promise; return async () => { writes++; return true; }; }, () => true);
    await f.store.changeStatus(f.id, 1, 'mark_paid', ''); load.resolve(); await assert.rejects(promise); assert.equal(writes, 0);
  } finally { f.close(); }
});
test('[clipboard mock + SQLite] source changed during loading copies the latest confirmed raw URL, never page cache', async () => {
  const f = await setup(); try {
    const load = deferred(), copier = new PaymentRequestCopier(), copied = [];
    const promise = copier.run(f.store, f.id, 'link', async () => { await load.promise; return async text => { copied.push(text); return true; }; }, () => true);
    const value = await changeLink(f); load.resolve(); await promise; assert.deepEqual(copied, [value.payment.paymentUrl]);
  } finally { f.close(); }
});
test('[clipboard mock + SQLite] Store serializes final validation and native write; later changes cannot retract clipboard text', async () => {
  const f = await setup(); try {
    const wait = deferred(), started = deferred(), events = [];
    const copy = f.store.copyPaymentRequest(f.id, 'link', async text => { events.push(text); started.resolve(); return wait.promise; });
    await started.promise;
    const paid = f.store.changeStatus(f.id, 1, 'mark_paid', '').then(() => events.push('paid'));
    await Promise.resolve(); assert.deepEqual(events, [raw]); wait.resolve(true); await copy; await paid;
    assert.deepEqual(events, [raw, 'paid']); await assert.rejects(f.store.copyPaymentRequest(f.id, 'link', async () => true));
  } finally { f.close(); }
});
test('[clipboard mock + SQLite] background during trusted digest blocks handoff', async () => {
  const f = await setup(); try {
    const wait = deferred(), started = deferred(); let active = true, writes = 0;
    f.digestHook = async () => { started.resolve(); await wait.promise; };
    const promise = f.store.copyPaymentRequest(f.id, 'link', async () => { writes++; return true; }, () => active);
    await started.promise; active = false; wait.resolve(); await assert.rejects(promise, { code: 'payment_copy' }); assert.equal(writes, 0);
  } finally { f.close(); }
});
test('[sources + SQLite] raw URL and binding change V2 source/hash even when visible PNG text is identical; old files stay immutable', async () => {
  const f = await setup(); try {
    const old = await saveFile(f), beforeRows = f.db.prepare('SELECT * FROM notice_files').all(), oldHash = old.file.dataHash;
    await changeLink(f); const current = await f.store.getPaymentRequest(f.id);
    assert.deepEqual(noticeTextBlocks(current), noticeTextBlocks(old.document)); assert.notEqual(hash(noticeSourceKey(current)), oldHash);
    await assert.rejects(prepareNoticeExport(f.store, old.file, sha, async () => 'file:///synthetic.png'), { code: 'notice_export_stale' });
    await assert.rejects(f.store.recordNoticeFile({ ...old.file, id: randomUUID() }, noticeSourceKey(old.document)));
    assert.deepEqual(f.db.prepare('SELECT * FROM notice_files').all(), beforeRows); assert.equal(hash(old.bytes), old.file.sha256);
    await saveFile(f, current); assert.equal((await f.store.listNoticeFiles(f.id)).length, 2);
  } finally { f.close(); }
});
test('[export + SQLite] status changes during asynchronous file verification block export', async () => {
  const f = await setup(); try {
    const { file } = await saveFile(f), wait = deferred(), started = deferred();
    const promise = prepareNoticeExport(f.store, file, sha, async () => { started.resolve(); await wait.promise; return 'file:///synthetic.png'; });
    await started.promise; await f.store.changeStatus(f.id, 1, 'mark_paid', ''); wait.resolve(); await assert.rejects(promise);
  } finally { f.close(); }
});
test('[export + SQLite] final Store handoff blocks changes after preparation and permits current original files', async () => {
  const f = await setup(); try {
    const { file } = await saveFile(f), events = [], exporter = new NoticeExporter();
    const prepare = requested => prepareNoticeExport(f.store, requested, sha, async () => 'file:///synthetic.png');
    const ports = { prepare, sharingAvailable: async () => true, share: async () => f.store.handoffNoticeFile(file, async () => { events.push('share'); }, () => true), photoPermission: async () => ({ granted: true, canAskAgain: true }), savePhoto: async () => f.store.handoffNoticeFile(file, async () => { events.push('photos'); }, () => true) };
    assert.match(await exporter.run('share', file, ports), /未確認是否傳送/); await exporter.run('photos', file, ports); assert.deepEqual(events, ['share', 'photos']);
    await assert.rejects(exporter.run('share', file, { ...ports, share: async () => { await f.store.changeStatus(f.id, 1, 'mark_paid', ''); await ports.share(); } }));
    assert.deepEqual(events, ['share', 'photos']);
  } finally { f.close(); }
});
test('[Store] invalid V2 dataHash and backgrounded registration never commit a PNG record', async () => {
  const f = await setup(); try {
    const original = await saveFile(f), before = rows(f);
    const id = randomUUID(), bad = { ...original.file, id, relativePath: `payment-notices/${id}.png`, dataHash: 'f'.repeat(64) };
    await assert.rejects(f.store.recordNoticeFile(bad, noticeSourceKey(original.document)));
    await assert.rejects(f.store.recordNoticeFile({ ...bad, dataHash: original.file.dataHash }, noticeSourceKey(original.document), () => false));
    assert.deepEqual(rows(f), before);
  } finally { f.close(); }
});
test('[Free/Pro + SQLite] copying is free, branding needs verified rights, and revocation invalidates unbranded exports', async () => {
  const f = await setup({ pro: true }); try {
    const d = await select(f, 'soft', 'en', true), { file } = await saveFile(f, d);
    f.pro = false; f.rightsRevision++;
    assert.equal((await f.store.getPaymentRequest(f.id)).branding, 'Made with OrderMori');
    await assert.rejects(f.store.handoffNoticeFile(file, async () => {}, () => true));
    await f.store.copyPaymentRequest(f.id, 'message', async () => true);
    assert.equal((await f.store.getQuota()).used, 1);
  } finally { f.close(); }
});

test('[real ZIP + SQLite + PNG bytes] V2 confirmation and current/historical notice files roundtrip with Manifest v1', async () => {
  const f = await setup(), target = await setup(); try {
    const old = await saveFile(f); await changeLink(f); const current = await saveFile(f);
    const method = await f.store.getPaymentLinkMethod(), draft = await f.store.openDataDraft();
    const selection = { kind: 'payment_link', draftVersion: 1, methodId: method.methodId, shopId: method.shopId, revision: method.revision, serviceName: method.serviceName, accountName: method.accountName, paymentUrl: 'https://' };
    await f.store.savePaymentLinkDraft(draft.requestId, 1, { ...f.value, payment: selection });
    const path = join(f.dir, 'snapshot.sqlite'); f.db.prepare('VACUUM INTO ?').run(path);
    const data = await readBackupData(f.adapter, sha), summary = await validateDataAsync(data, sha);
    const files = new Map([['data.sqlite', readFileSync(path)], [`media/${old.file.relativePath}`, old.bytes], [`media/${current.file.relativePath}`, current.bytes]]);
    const manifest = { format: 'OrderMori', version: 1, schemaVersion: summary.schemaVersion, createdAt: DATE, summary, files: [...files].map(([path, bytes]) => ({ path, size: bytes.length, sha256: hash(bytes) })) };
    files.set('manifest.json', Buffer.from(JSON.stringify(manifest))); const chunks = [];
    await writeArchive([...files].map(([path, bytes]) => ({ path, source: source(bytes) })), { write: async bytes => { chunks.push(Buffer.from(bytes)); } });
    const zip = Buffer.concat(chunks), entries = await inspectArchive(source(zip)), unpacked = new Map();
    for (const entry of entries) { const output = []; await copyEntry(source(zip), entry, { write: async bytes => { output.push(Buffer.from(bytes)); } }); unpacked.set(entry.path, Buffer.concat(output)); }
    const parsed = parseManifest(unpacked.get('manifest.json').toString(), entries);
    for (const file of parsed.files) assert.equal(hash(unpacked.get(file.path)), file.sha256);
    const importedPath = join(f.dir, 'imported.sqlite'); writeFileSync(importedPath, unpacked.get('data.sqlite'));
    const db = new DatabaseSync(importedPath); let imported;
    try { assert.equal(await checkSchema(port(db), reference), summary.schemaVersion); await migrateInspected(port(db)); imported = await readBackupData(port(db), sha); verifySummary(parsed, await validateDataAsync(imported, sha)); }
    finally { db.close(); }
    const media = path => unpacked.get(`media/${path}`);
    await verifyBackupMedia(mediaReferences(imported), { size: async path => media(path)?.length ?? null, hash: async path => hash(media(path)), header: async path => new Uint8Array(media(path).subarray(0, 32)), dimensions: async path => readNoticePngHeader(media(path)) });
    await target.store.maintenance(db => replaceData(db, imported, randomUUID(), randomUUID(), DATE, undefined, sha));
    assert.deepEqual((await target.store.getOrder(f.id)).payment, (await f.store.getOrder(f.id)).payment);
    assert.equal((await target.store.getPaymentRequest(f.id)).version, 2);
    assert.equal((await target.store.openDataDraft()).input.payment.paymentUrl, 'https://');
    assert.deepEqual(target.db.prepare('SELECT * FROM notice_files ORDER BY id').all(), f.db.prepare('SELECT * FROM notice_files ORDER BY id').all());
    assert.deepEqual(media(old.file.relativePath), old.bytes); assert.equal(old.file.dataHash, hash(noticeSourceKey(old.document)));
    assert.equal(target.rights.current().unlimited, false);
    await assert.rejects(prepareNoticeExport(target.store, old.file, sha, async () => 'file:///old.png'));
    await prepareNoticeExport(target.store, current.file, sha, async () => 'file:///current.png');
  } finally { f.close(); target.close(); }
});
test('[privacy/static] diagnostics omit URL and proof; production clipboard only writes on explicit events and dependencies stay scoped', () => {
  const diagnostic = noticeDiagnostic('settings-read', 'editorial', Error(raw)); assert.ok(!JSON.stringify(diagnostic).includes(raw));
  const native = readFileSync('src/data/paymentClipboardNative.ts', 'utf8');
  assert.match(native, /clipboard.setStringAsync\(text, \{\}\)/); assert.doesNotMatch(native, /getString|hasString|getUrl|getImage|addClipboardListener|openURL|fetch\(|WebView|console\./);
  const actions = readFileSync('src/ui/PaymentRequestActions.tsx', 'utf8'); assert.match(actions, /onPress=\{\(\) => \{ void copy\('message'\)/);
  const dependency = JSON.parse(readFileSync('package.json', 'utf8')).dependencies['expo-clipboard'];
  assert.equal(dependency, JSON.parse(readFileSync('node_modules/expo/bundledNativeModules.json', 'utf8'))['expo-clipboard']);
  const locked = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages['node_modules/expo-clipboard']; assert.equal(locked.version, '58.0.4');
  assert.doesNotMatch(readFileSync('src/ui/OrderEditor.tsx', 'utf8') + readFileSync('app/order/[id].tsx', 'utf8'), /實際主機|下一階段開放/);
  assert.match(readFileSync('src/ui/PaymentLinkDetails.tsx', 'utf8'), /payment.confirmed && \{ color: color.green \}/);
});

function guardedNativeAdapter(lookup, state = { currentState: 'active' }) {
  const code = ts.transpileModule(readFileSync('src/data/paymentClipboardNative.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name === 'react-native') return { AppState: state };
    if (name === 'expo') return { requireOptionalNativeModule: lookup };
    if (name === '../domain/paymentClipboard') return { PaymentRequestCopier };
    if (name === '../domain/model') return { DomainError };
    if (name === '../domain/notice') return { firstNoticeLocale };
    throw Error('Unexpected eager module load: ' + name);
  } }); return module.exports;
}
test('[actual Metro loader in VM, not iOS] eager native-module initialization can report fatal before outer catch', () => {
  const errors = [], sandbox = { __DEV__: false, __METRO_GLOBAL_PREFIX__: '', ErrorUtils: { reportFatalError: e => errors.push(e) } };
  sandbox.global = sandbox;
  runInNewContext(readFileSync('node_modules/metro-runtime/src/polyfills/require.js', 'utf8'), sandbox);
  sandbox.__d(() => { throw Error("Cannot find native module 'ExpoClipboard'"); }, 1, []);
  try { sandbox.__r.importAll(1); } catch { /* An outer catch cannot retract the prior fatal report. */ }
  assert.equal(errors.length, 1); assert.match(errors[0].message, /ExpoClipboard/);
});
for (const defect of ['missing', 'lookupThrows', 'noWriteMethod', 'methodGetterThrows']) {
  test(`[native bridge mock] ${defect} yields a safe unavailable error and permits a healthy retry`, async () => {
    const f = await setup(); try {
      let broken = true, writes = 0, probes = 0;
      const native = guardedNativeAdapter(name => {
        probes++; assert.equal(name, 'ExpoClipboard');
        if (!broken) return { setStringAsync: async (text, options) => { writes++; assert.equal(text, raw); assert.deepEqual(Object.keys(options), []); return true; } };
        if (defect === 'lookupThrows') throw Error(raw);
        if (defect === 'noWriteMethod') return {};
        if (defect === 'methodGetterThrows') return { get setStringAsync() { throw Error(raw); } };
        return null;
      });
      await assert.rejects(native.copyNativePaymentRequest(f.store, f.id, 'link', () => true), e => e.code === 'clipboard_unavailable' && e.message === '暫時無法使用系統剪貼簿，請稍後再試。' && !e.message.includes(raw) && !e.cause);
      assert.equal(writes, 0); broken = false;
      assert.match(await native.copyNativePaymentRequest(f.store, f.id, 'link', () => true), /已複製/); assert.equal(writes, 1); assert.equal(probes, 2);
    } finally { f.close(); }
  });
}
for (const failure of ['syncThrow', 'asyncReject', 'false']) {
  test(`[native bridge mock + SQLite] ${failure} never reports success and releases the copy gate`, async () => {
    const f = await setup(); try {
      let fail = true, success = false;
      const native = guardedNativeAdapter(() => ({ setStringAsync(text, options) {
        assert.equal(text, raw); assert.deepEqual(Object.keys(options), []);
        if (!fail) return Promise.resolve(true);
        if (failure === 'syncThrow') throw Error(raw);
        return failure === 'asyncReject' ? Promise.reject(Error(raw)) : Promise.resolve(false);
      } }));
      await assert.rejects(native.copyNativePaymentRequest(f.store, f.id, 'link', () => true).then(() => { success = true; }), e => e.code === 'payment_copy' && !e.message.includes(raw));
      assert.equal(success, false); fail = false; assert.match(await native.copyNativePaymentRequest(f.store, f.id, 'link', () => true), /已複製/);
    } finally { f.close(); }
  });
}
test('[loader rejection mock] asynchronous module/import rejection is handled, sanitized and retryable', async () => {
  const f = await setup(); try {
    const copier = new PaymentRequestCopier(); let wrote = false;
    await assert.rejects(copier.run(f.store, f.id, 'link', () => Promise.reject(Error(raw)), () => true), e => e.code === 'payment_copy' && !e.message.includes(raw));
    await copier.run(f.store, f.id, 'link', async () => async text => { wrote = true; assert.equal(text, raw); return true; }, () => true); assert.equal(wrote, true);
  } finally { f.close(); }
});
test('[guarded production adapter + SQLite] present native bridge never bypasses current paid-order qualification', async () => {
  const f = await setup(); try {
    let writes = 0;
    const native = guardedNativeAdapter(() => ({ setStringAsync: async () => { writes++; return true; } }));
    await f.store.changeStatus(f.id, 1, 'mark_paid', '');
    await assert.rejects(native.copyNativePaymentRequest(f.store, f.id, 'link', () => true)); assert.equal(writes, 0);
  } finally { f.close(); }
});
test('[layout policy only] normal Chinese is horizontal; English, narrow screens and large text stack without truncation', () => {
  assert.equal(stackPaymentCopyButtons('zh-HK', 353, 1), false);
  assert.equal(stackPaymentCopyButtons('en', 353, 1), true);
  assert.equal(stackPaymentCopyButtons('zh-HK', 280, 1), true);
  assert.equal(stackPaymentCopyButtons('zh-HK', 353, 1.5), true);
  assert.equal(stackPaymentCopyButtons('zh-HK', 320, 1.15), true);
  const source = readFileSync('src/ui/PaymentRequestActions.tsx', 'utf8');
  assert.doesNotMatch(source, /numberOfLines|ellipsizeMode|adjustsFontSizeToFit|minimumFontScale/);
  assert.doesNotMatch(readFileSync('src/data/paymentClipboardNative.ts', 'utf8'), /import\('expo-clipboard'\)|require\('expo-clipboard'\)/);
});
test('[component logic harness, no RN render] full secondary buttons, duplicate protection, failure recovery and successful retry', async () => {
  const slots = [], pendingEffects = []; let cursor = 0, calls = 0, fail = true; const wait = deferred();
  const useState = initial => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
    return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; };
  const useRef = initial => { const i = cursor++; if (!(i in slots)) slots[i] = { current: initial }; return slots[i]; };
  const recordEffect = (fn, deps) => { const i = cursor++; if (!slots[i] || deps.some((v, n) => v !== slots[i][n])) { slots[i] = deps; pendingEffects.push(fn); } };
  const store = { getPaymentRequest: async () => ({ version: 2, payment: { kind: 'payment_link' } }), listNoticeFiles: async () => [] };
  const module = { exports: {} }, code = ts.transpileModule(readFileSync('src/ui/PaymentRequestActions.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name === 'react') return { useState, useRef, useEffect: recordEffect, useCallback: fn => fn };
    if (name === 'react-native') return { View: 'View', Text: 'Text', AppState: { addEventListener: () => ({ remove() {} }) }, useWindowDimensions: () => ({ width: 393, fontScale: 1 }) };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ left: 0, right: 0 }) };
    if (name === 'expo-router') return { useRouter: () => ({ push() {} }), useFocusEffect: fn => recordEffect(fn, []) };
    if (name === '../AppProvider') return { useApp: () => ({ store, version: 0 }) };
    if (name === '../i18n') return { tr: text => text, trMessage: text => text };
    if (name === '../i18n/react') return { useLanguage: () => ({ locale: 'zh-HK' }) };
    if (name === '../domain/model') return { errorMessage: e => e.message };
    if (name === '../domain/notice') return { isLinkNotice };
    if (name === '../data/paymentClipboardNative') return { copyNativePaymentRequest: async () => { calls++; await wait.promise; if (fail) throw new DomainError('clipboard_unavailable', '暫時無法使用系統剪貼簿，請稍後再試。'); return '付款連結已複製，請自行傳送給客人。'; } };
    if (name === './editorial') return { ActionButton: 'ActionButton', TextAction: 'TextAction', e: {} };
    if (name === './theme') return { color: {}, tokens: { page: 20 } };
    if (name === './paymentRequestLayout') return { stackPaymentCopyButtons };
    if (name === './noticePreviewProblem') return { noticePreviewLoadProblem };
    if (name === './common') return { ErrorNotice: 'ErrorNotice' };
    if (name === './NoticeFilesModal') return { NoticeFilesModal: 'NoticeFilesModal' };
    return require(name);
  } });
  const render = () => { cursor = 0; const tree = module.exports.PaymentRequestActions({ id: 'synthetic', sourceRevision: '1', createNotice: true }); pendingEffects.splice(0).forEach(fn => fn()); return tree; };
  const settle = async () => { let tree; for (let i = 0; i < 5; i++) { tree = render(); await Promise.resolve(); } return tree; };
  const all = node => Array.isArray(node) ? node.flatMap(all) : node && typeof node === 'object' && node.props ? [node, ...all(node.props.children)] : [];
  let tree = await settle(), buttons = all(tree).filter(n => n.type === 'ActionButton');
  assert.equal(buttons.length, 3); assert.ok(!buttons[0].props.secondary); assert.ok(buttons[1].props.secondary && buttons[2].props.secondary);
  const row = all(tree).find(n => n.type === 'View' && n.props.style?.gap === 10); assert.equal(row.props.style.flexDirection, 'row'); assert.ok(row.props.children.every(n => n.props.style.flex === 1));
  buttons[1].props.onPress(); buttons[2].props.onPress(); assert.equal(calls, 1);
  tree = render(); buttons = all(tree).filter(n => n.type === 'ActionButton'); assert.ok(buttons.every(b => b.props.disabled)); assert.equal(buttons[1].props.busy, true);
  wait.resolve(); tree = await settle(); buttons = all(tree).filter(n => n.type === 'ActionButton'); assert.ok(buttons.every(b => !b.props.disabled));
  assert.ok(all(tree).some(n => n.props.children === '暫時無法使用系統剪貼簿，請稍後再試。'));
  fail = false; buttons[2].props.onPress(); tree = await settle(); assert.equal(calls, 2);
  assert.ok(all(tree).some(n => n.props.children === '付款連結已複製，請自行傳送給客人。'));
});

for (const host of ['fsdfdsf', 'abc', 'localhost', '例子']) {
  test(`[current domain policy] single-label ${host} is rejected without altering historical parsing`, () => {
    const url = `https://${host}:8443/pay?sig=synthetic+%2B#token`;
    assert.equal(validatePaymentUrl(url).original, url);
    assert.throws(() => validateCurrentPaymentUrl(url), e => e.code === 'url_domain' && e.message === '請輸入包含完整網域的 HTTPS 付款連結。' && !e.message.includes(url));
  });
}
test('[current domain policy] complete DNS names, IDN and existing IP literals preserve the entire original string', () => {
  for (const raw of ['https://pay.example.com', 'https://pay.example.com:8443/checkout', 'https://checkout.stripe.com/example',
    'HTTPS://Pay.Example.COM:443/pay/%2f?b=2&a=1&a=3&sig=synthetic+%2B%25#token=%2f',
    'https://例子.测试:8443/付款?sig=%2f+synthetic#片段', 'https://127.0.0.1:8443/pay', 'https://[::1]/pay', 'https://[2001:db8::1]:8443/pay']) {
    assert.deepEqual(validateCurrentPaymentUrl(raw), validatePaymentUrl(raw)); assert.equal(validateCurrentPaymentUrl(raw).original, raw);
  }
});
test('[current domain policy] old HTTPS, DNS label, authority and IP ambiguity defenses remain enforced', () => {
  for (const raw of ['http://pay.example.com', 'https://example..com', 'https://.example.com', 'https://example.com.',
    'https://bad_label.example.com', 'https://-bad.example.com', 'https://bad-.example.com', `https://${'a'.repeat(64)}.example.com`,
    'https://user:synthetic@example.com', 'https://example.com:0443', 'https://example.com:65536', 'https://127.1', 'https://2130706433', 'https://0177.0.0.1', 'https://exa%6dple.com', 'https://example。com', 'javascript:synthetic']) {
    assert.throws(() => validatePaymentUrl(raw)); assert.throws(() => validateCurrentPaymentUrl(raw), e => !e.message.includes(raw));
  }
});
for (const url of ['https://fsdfdsf', 'https://abc', 'https://localhost']) test(`[SQLite current policy] ${url} can be drafted but cannot create or mint a new review`, async () => {
  const f = await setup(); try {
    const draft = await f.store.openDataDraft(), value = { ...f.value, payment: { ...f.value.payment, paymentUrl: url } };
    await f.store.savePaymentLinkDraft(draft.requestId, 1, draftFromEditor(value));
    assert.equal((await f.store.getDraftInput()).payment.paymentUrl, url);
    let nonces = 0; f.runtime.nonce = () => { nonces++; return randomUUID(); };
    const before = rows(f);
    await assert.rejects(f.store.preparePaymentLinkReview({ requestId: draft.requestId }, value), { code: 'url_domain' }); assert.equal(nonces, 0);
    await assert.rejects(f.store.createOrder(draft.requestId, value), { code: 'url_domain' }); assert.deepEqual(rows(f), before);
    assert.throws(() => validateEditorPaymentLink(value), { code: 'url_domain' });
    const blank = { ...value, payment: { ...value.payment, paymentUrl: '' } }; validateEditorPaymentLink(blank);
    const id = await f.store.createOrder(draft.requestId, blank); assert.equal((await f.store.getOrder(id)).payment.paymentUrl, '');
    assert.equal((await f.store.getOrder(id)).payment.confirmed, false);
  } finally { f.close(); }
});

// Synthetic archive produced by the actual saved A3B-R1 Store and Notice code
// before R2. It used the real two-step confirmation, SQLite writer and ZIP
// writer. PNG bytes are a synthetic fixture, not native template rasterization.
// R1 Store SHA-256: c8ceff291d930460e78524950a0f0574937c69e6d561bf44e898658121957261
// R1 Notice SHA-256: 32cc6e909d5388aa0d582db00ee663f7e642424b1317b4f72e2f8e6e2951fc0a
const legacyDomainZip = readFileSync(new URL('./fixtures/payment-link-single-label-v12.ordermori.zip', import.meta.url));
async function inspectLegacyDomainBackup(f, bytes = legacyDomainZip) {
  if (bytes === legacyDomainZip) assert.equal(hash(bytes), '2e40a1bafddc40fd5ede2b4f93f2dc8a20fe3aff7712df615f1054ebf485cb92');
  const entries = await inspectArchive(source(bytes)), files = new Map();
  for (const entry of entries) { const chunks = []; await copyEntry(source(bytes), entry, { write: async b => chunks.push(Buffer.from(b)) }); files.set(entry.path, Buffer.concat(chunks)); }
  const manifest = parseManifest(files.get('manifest.json').toString(), entries);
  for (const file of manifest.files) { assert.equal(hash(files.get(file.path)), file.sha256); assert.equal(files.get(file.path).length, file.size); }
  const path = join(f.dir, randomUUID() + '.sqlite'); writeFileSync(path, files.get('data.sqlite'));
  const db = new DatabaseSync(path); let data;
  try {
    assert.equal(await checkSchema(port(db), reference), 12); await migrateInspected(port(db));
    data = await readBackupData(port(db), sha); verifySummary(manifest, await validateDataAsync(data, sha));
  } finally { db.close(); }
  const media = path => files.get(`media/${path}`);
  await verifyBackupMedia(mediaReferences(data), { size: async p => media(p)?.length ?? null, hash: async p => hash(media(p)), header: async p => new Uint8Array(media(p).subarray(0, 32)), dimensions: async p => readNoticePngHeader(media(p)) });
  return { data, files, manifest };
}
async function restoreLegacyDomain(f) {
  const archive = await inspectLegacyDomainBackup(f);
  await f.store.maintenance(db => replaceData(db, archive.data, randomUUID(), randomUUID(), DATE, undefined, sha));
  f.id = archive.data.orders[0].id;
  const file = (await f.store.listNoticeFiles(f.id))[0], payment = JSON.parse(archive.data.order_payment_snapshots[0].payload);
  return { ...archive, file, payment };
}
test('[real old v12 ZIP + SQLite] legacy single-label confirmation restores unchanged but every current request path is blocked', async () => {
  const f = await setup(); try {
    const old = await restoreLegacyDomain(f), before = rows(f), detail = await f.store.getOrder(f.id);
    assert.deepEqual(detail.payment, old.payment); assert.equal(detail.payment.confirmed, true);
    assert.equal(validatePaymentUrl(detail.payment.paymentUrl).hostname, 'fsdfdsf');
    assert.deepEqual((await f.store.getNoticeContext(f.id)).detail.payment, old.payment);
    assert.equal((await f.store.getHome('Synthetic legacy buyer')).orders[0].id, f.id);
    await assert.rejects(f.store.getPaymentRequest(f.id), e => e.message === '此付款連結不符合目前的網域格式要求。');
    await blocked(f, old.file);
    const id = randomUUID(); await assert.rejects(f.store.recordNoticeFile({ ...old.file, id, relativePath: `payment-notices/${id}.png` }, ''), e => e.message === '此付款連結不符合目前的網域格式要求。');
    assert.deepEqual(rows(f), before);
    assert.equal(hash(old.files.get(`media/${old.file.relativePath}`)), old.file.sha256);
    assert.equal(old.file.dataHash, old.data.notice_files[0].data_hash);
    assert.equal(f.db.prepare('SELECT payload FROM order_payment_snapshots WHERE order_id=?').get(f.id).payload, old.data.order_payment_snapshots[0].payload);
  } finally { f.close(); }
});
test('[legacy SQLite + editor adapter] unrelated note edits retain confirmation; amount edits retain URL and revoke consent normally', async () => {
  const f = await setup(); try {
    const old = await restoreLegacyDomain(f); let detail = await f.store.getOrder(f.id);
    const note = { ...editorFromOrder(detail), note: 'Changed internal note' }; validateEditorPaymentLink(note, detail.payment);
    await f.store.updateOrder(f.id, detail.order.revision, note); detail = await f.store.getOrder(f.id);
    assert.deepEqual(detail.payment, old.payment); assert.equal(detail.order.note, note.note);
    await assert.rejects(f.store.preparePaymentLinkReview({ orderId: f.id, revision: detail.order.revision }, { ...editorFromOrder(detail), payment: pendingLink(detail.payment) }), { code: 'url_domain' });
    const amount = { ...editorFromOrder(detail), discount: '1.00' }; validateEditorPaymentLink(amount, detail.payment);
    await f.store.updateOrder(f.id, detail.order.revision, amount); detail = await f.store.getOrder(f.id);
    assert.equal(detail.payment.paymentUrl, old.payment.paymentUrl); assert.equal(detail.payment.confirmed, false);
    assert.equal(detail.payment.confirmedAt, null); assert.equal(detail.payment.confirmation, null); assert.equal(detail.order.total_cents, 2368);
    assert.deepEqual((await f.store.listNoticeFiles(f.id))[0], old.file);
    await blocked(f, old.file);
  } finally { f.close(); }
});
test('[legacy SQLite] URL or service replacement uses current rules; a compliant URL can be explicitly confirmed without rewriting history', async () => {
  const f = await setup(); try {
    const old = await restoreLegacyDomain(f), detail = await f.store.getOrder(f.id), input = editorFromOrder(detail);
    const invalid = { ...input, payment: { ...pendingLink(input.payment), paymentUrl: 'https://different-single-label' } };
    assert.throws(() => validateEditorPaymentLink(invalid, detail.payment), { code: 'url_domain' });
    await assert.rejects(f.store.updateOrder(f.id, detail.order.revision, invalid), { code: 'url_domain' });
    const method = await f.store.getPaymentLinkMethod();
    const changed = await f.store.savePaymentLinkMethod({ serviceName: 'New service', accountName: '', confirmed: false }, method.revision);
    const newService = { ...input, payment: { ...paymentLinkSnapshotOfMethod(changed), paymentUrl: old.payment.paymentUrl } };
    assert.throws(() => validateEditorPaymentLink(newService, detail.payment), { code: 'url_domain' });
    await assert.rejects(f.store.updateOrder(f.id, detail.order.revision, newService), { code: 'url_domain' });
    const raw = 'HTTPS://Pay.Example.invalid:443/pay?b=2&a=1&a=3&sig=synthetic+%2B%25#token=%2f';
    const valid = { ...input, payment: { ...pendingLink(input.payment), paymentUrl: raw } }; validateEditorPaymentLink(valid, detail.payment);
    const options = await authorize(f, { orderId: f.id, revision: detail.order.revision }, valid);
    await f.store.updateOrder(f.id, detail.order.revision, valid, options);
    const current = await f.store.getPaymentRequest(f.id); assert.equal(current.payment.paymentUrl, raw); assert.equal(current.payment.confirmed, true);
    let copied = ''; await f.store.copyPaymentRequest(f.id, 'link', async text => { copied = text; return true; }); assert.equal(copied, raw);
    await assert.rejects(prepareNoticeExport(f.store, old.file, sha, async () => 'file:///historical.png'), { code: 'notice_export_stale' });
    assert.deepEqual((await f.store.listNoticeFiles(f.id))[0], old.file); assert.equal(hash(old.files.get(`media/${old.file.relativePath}`)), old.file.sha256);
  } finally { f.close(); }
});
test('[legacy SQLite] clearing the old URL permits an ordinary pending order', async () => {
  const f = await setup(); try {
    await restoreLegacyDomain(f); const detail = await f.store.getOrder(f.id);
    const blank = { ...editorFromOrder(detail), payment: { ...pendingLink(detail.payment), paymentUrl: '' } }; validateEditorPaymentLink(blank, detail.payment);
    await f.store.updateOrder(f.id, detail.order.revision, blank); const saved = await f.store.getOrder(f.id);
    assert.equal(saved.payment.paymentUrl, ''); assert.equal(saved.payment.confirmed, false); await assert.rejects(f.store.getPaymentRequest(f.id));
  } finally { f.close(); }
});
test('[legacy SQLite] legitimate payment and correction preserve the permanent lock; domain policy never unlocks the URL', async () => {
  const f = await setup(); try {
    const old = await restoreLegacyDomain(f); let detail = await f.store.getOrder(f.id);
    await f.store.changeStatus(f.id, detail.order.revision, 'mark_paid', ''); detail = await f.store.getOrder(f.id);
    await f.store.changeStatus(f.id, detail.order.revision, 'correct_payment', 'Synthetic correction'); detail = await f.store.getOrder(f.id);
    assert.equal(editable(detail.order, detail.financialState), false); assert.deepEqual(detail.payment, old.payment);
    const valid = { ...editorFromOrder(detail), payment: { ...pendingLink(detail.payment), paymentUrl: 'https://pay.example.invalid' } };
    await assert.rejects(f.store.updateOrder(f.id, detail.order.revision, valid), { code: 'locked' });
    await assert.rejects(f.store.preparePaymentLinkReview({ orderId: f.id, revision: detail.order.revision }, valid));
    await blocked(f, old.file); assert.deepEqual((await f.store.listNoticeFiles(f.id))[0], old.file);
  } finally { f.close(); }
});
for (const defect of ['confirmationHash', 'unsafeUrl']) test(`[real ZIP + SQLite] legacy-domain compatibility still rejects ${defect} even with correct archive file hashes`, async () => {
  const f = await setup(); try {
    const { files, manifest } = await inspectLegacyDomainBackup(f), path = join(f.dir, 'tampered.sqlite'); writeFileSync(path, files.get('data.sqlite'));
    const db = new DatabaseSync(path);
    try { const row = db.prepare('SELECT order_id,payload FROM order_payment_snapshots').get(), p = JSON.parse(row.payload);
      if (defect === 'confirmationHash') p.confirmation.sourceHash = 'f'.repeat(64); else p.paymentUrl = 'javascript:synthetic';
      db.prepare('UPDATE order_payment_snapshots SET payload=? WHERE order_id=?').run(JSON.stringify(p), row.order_id);
    } finally { db.close(); }
    files.set('data.sqlite', readFileSync(path));
    files.set('manifest.json', Buffer.from(JSON.stringify({ ...manifest, files: manifest.files.map(file => ({ ...file, size: files.get(file.path).length, sha256: hash(files.get(file.path)) })) })));
    const chunks = []; await writeArchive([...files].map(([path, bytes]) => ({ path, source: source(bytes) })), { write: async bytes => chunks.push(Buffer.from(bytes)) });
    const before = rows(f);
    await assert.rejects((async () => { const imported = await inspectLegacyDomainBackup(f, Buffer.concat(chunks)); await f.store.maintenance(db => replaceData(db, imported.data, randomUUID(), randomUUID(), DATE, undefined, sha)); })());
    assert.deepEqual(rows(f), before);
  } finally { f.close(); }
});
test('[static copy audit only] preview has one send-message instruction below the button; approved PNG and detail instructions remain', () => {
  const preview = readFileSync('app/order/notice/[id].tsx', 'utf8'), actions = readFileSync('src/ui/PaymentRequestActions.tsx', 'utf8');
  assert.ok(!preview.includes('請同時將付款連結以文字訊息傳送給客人。'));
  assert.equal(actions.split('圖片不包含完整付款連結，請另行傳送付款訊息給客人。').length - 1, 1);
  assert.ok(actions.indexOf("tr('圖片不包含完整付款連結") > actions.indexOf("title={tr('複製付款訊息')}"));
  assert.ok(actions.includes("createNotice ? tr('請將付款訊息或連結傳送給客人。')"));
});

test('[SQLite + preview presentation] a historical single-label domain takes priority over missing confirmation', async () => {
  const f = await setup(); try {
    await restoreLegacyDomain(f);
    const detail = await f.store.getOrder(f.id);
    await f.store.updateOrder(f.id, detail.order.revision, { ...editorFromOrder(detail), discount: '1.00' });
    const context = await f.store.getNoticeContext(f.id);
    assert.equal(context.detail.payment.confirmed, false);
    assert.throws(() => buildNotice(context));
    assert.deepEqual(noticePreviewProblem(context), {
      reason: '此付款連結不符合目前的網域格式要求。',
      action: 'edit', guidance: '請修改本單付款連結，並重新核對付款資料。',
    });
    await changeLink(f, raw);
    assert.equal(buildNotice(await f.store.getNoticeContext(f.id)).version, 2);
  } finally { f.close(); }
});
for (const [url, reason] of [['', '本單尚未填寫付款連結。'], [raw, '本單尚未完成付款資料核對。']]) {
  test('[SQLite + preview presentation] empty and unconfirmed links have distinct actions and copy ' + (url ? 'pending' : 'empty'), async () => {
    const f = await setup({ url, confirmed: false }); try {
      const problem = noticePreviewProblem(await f.store.getNoticeContext(f.id));
      assert.equal(problem.reason, reason);
      assert.equal(problem.action, 'edit');
      if (url) assert.match(problem.guidance, /應付金額/);
    } finally { f.close(); }
  });
}
test('[SQLite + preview presentation] paid, corrected but locked, and inconsistent orders have no repair or retry action', async () => {
  const f = await setup(); try {
    await restoreLegacyDomain(f);
    await f.store.changeStatus(f.id, 1, 'mark_paid', '');
    const paid = await f.store.getNoticeContext(f.id);
    assert.deepEqual(noticePreviewProblem(paid), { reason: '此訂單已付款，不能製作新的付款通知。' });
    const inconsistent = { ...paid, detail: { ...paid.detail, financialState: 'inconsistent' } };
    assert.equal(noticePreviewProblem(inconsistent).action, undefined);
    assert.notEqual(noticePreviewProblem(inconsistent).reason, noticePreviewProblem(paid).reason);
    await f.store.changeStatus(f.id, 2, 'correct_payment', 'Synthetic correction');
    assert.deepEqual(noticePreviewProblem(await f.store.getNoticeContext(f.id)), { reason: '此付款連結不符合目前的網域格式要求。' });
  } finally { f.close(); }
});
test('[preview presentation] known consistency errors and unknown errors are sanitized, while read failures are retryable', () => {
  for (const code of ['payment_link_structure', 'url_authority', 'missing', 'unknown']) {
    const problem = noticePreviewLoadProblem(new DomainError(code, raw));
    assert.equal(problem.action, undefined);
    assert.ok(!problem.reason.includes(raw));
  }
  assert.deepEqual(noticePreviewLoadProblem(new Error(raw)), { reason: '暫時未能讀取付款通知資料。', action: 'retry' });
});
test('[static route audit] blocked branch owns the reason and uses only the current order’s history and recovery actions', () => {
  const source = readFileSync('app/order/notice/[id].tsx', 'utf8');
  const blocked = source.slice(source.indexOf('  if (problem) {'), source.indexOf('  const nativeReady'));
  assert.equal(blocked.split('trMessage(problem.reason)').length, 2);
  assert.doesNotMatch(blocked, /PaymentRequestActions|NOTICE_TEMPLATES|chooseNoticeLanguage|removeBranding|NoticeWorkspace/);
  assert.match(blocked, /problem.action === 'retry'/);
  assert.match(blocked, /problem.action === 'edit'/);
  assert.match(blocked, /problem.action === 'legacyPayment'[\s\S]+管理店舖收款資料/);
  assert.match(blocked, /files.filter\(file => file.orderId === id\)/);
  assert.match(blocked, /historyFiles.length > 0/);
  assert.match(blocked, /NoticeFilesModal store=\{store\} files=\{historyFiles\}/);
  assert.match(source, /derived.document && nativeReady \? <NoticeWorkspace/);
});

for(const pro of [false,true]) test('[160 A1B] confirmation paper excludes payment data and leaves notice history unchanged, Pro='+pro,async()=>{
  const f=await setup({pro});
  try {
    const original=await f.store.getPaymentRequest(f.id);
    const before=noticeSourceKey(original);
    for(const template of ['soft','editorial']) for(const locale of ['zh-HK','en']){
      const options={template,locale,removeBranding:pro};
      const doc=await f.store.getOrderConfirmation(f.id,1,options);
      const blocks=noticeTextBlocks(doc),paper=renderPaper(doc);
      assert.equal(doc.payment,null);
      assert.equal(doc.qr,null);
      assert.equal(blocks.paymentTitle,undefined);
      assert.equal(paper.includes('Made with OrderMori'),!pro);
      assert.ok(paper.includes(locale==='en'?'Order Summary':'訂單通知'));
      assert.ok(paper.includes('Synthetic item'));
      assert.doesNotMatch(JSON.stringify(doc)+paper,/Synthetic checkout|PRIVATE NOTE|Synthetic Payee|synthetic-token|example.invalid|sig=/);
      if(!pro)await assert.rejects(f.store.getOrderConfirmation(f.id,1,{...options,removeBranding:true}),{code:'pro_required'});
    }
    assert.equal(noticeSourceKey(await f.store.getPaymentRequest(f.id)),before);
    assert.deepEqual(await f.store.listNoticeFiles(f.id),[]);
  }finally{f.close();}
});
