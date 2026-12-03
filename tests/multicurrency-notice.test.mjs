import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { OrderStore } from '../src/data/store.ts';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { buildNotice, defaultNoticePreferences, noticeSourceKey, noticeTextBlocks } from '../src/domain/notice.ts';
import { PaymentRequestCopier } from '../src/domain/paymentClipboard.ts';
import { emptyPayment, snapshotOf } from '../src/domain/payment.ts';
import { buildCurrencyPaymentLinkConfirmation, paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { readBackupData } from '../src/backup/data.ts';
import { DATE, fixture } from './helpers/notice-bilingual.mjs';

const raw = 'HTTPS://Pay.example.invalid:8443/Order%2fA?p=10%2B20&token=synthetic+only#Return';
const digest = source => createHash('sha256').update(source).digest('hex');
async function setup(t) {
  const f = await fixture();
  t.after(() => f.db.close());
  const store = new OrderStore(f.adapter, randomUUID, () => DATE, undefined, undefined, {
    nonce: randomUUID, nowMs: () => 0, sha256: async source => digest(source),
  });
  const method = await store.savePaymentLinkMethod({ serviceName: 'Synthetic payment', accountName: 'Synthetic payee', confirmed: true }, null);
  await store.savePaymentMethod('bank', { ...emptyPayment(), bankName: 'Synthetic bank', accountName: 'Synthetic merchant', accountNumber: 'TEST', confirmed: true });
  const bank = (await store.getPaymentSettings()).methods.find(value => value.kind === 'bank');
  return { ...f, store, bank, method };
}

async function create(f, code, kind, paymentUrl = raw) {
  const settings = await f.store.getShopCurrency();
  if (settings.currency !== code) await f.store.saveShopCurrency(settings.shopId, settings.revision, code);
  const draft = await f.store.openCurrencyDraft();
  const payment = kind === 'bank' ? snapshotOf(f.bank) : { ...paymentLinkSnapshotOfMethod(f.method), paymentUrl };
  const write = currencyOrderInput({ ...draft.input, buyer: 'Synthetic buyer', shipping: 'custom', shippingFee: '7', discount: '2',
    items: [{ id: 'line', name: 'Synthetic product', quantity: '2', price: '50' }], payment }, code);
  const options = {};
  if (kind === 'payment_link' && paymentUrl) {
    const review = await f.store.prepareCurrencyPaymentLinkReview({ requestId: draft.requestId }, write);
    const { confirmationToken } = await f.store.confirmPaymentLinkReview(review.reviewId);
    options.paymentLinkConfirmationToken = confirmationToken;
  }
  const id = await f.store.createCurrencyOrder(draft.requestId, write, options);
  const detail = await f.store.getCurrencyOrder(id);
  const context = { detail, preferences: defaultNoticePreferences(), payment: kind === 'bank' ? await f.store.inspectPayment(payment) : null };
  return { id, context, write };
}

for (const [code, digits] of [['CNY', 2], ['TWD', 2], ['JPY', 0], ['KRW', 0]]) {
  test(`[B3A SQLite + domain] ${code} bank and link carry actual amounts and distinct V3 source identities`, async t => {
    const f = await setup(t);
    for (const kind of ['bank', 'payment_link']) {
      const { context } = await create(f, code, kind);
      const d = buildNotice(context);
      const scale = 10 ** digits;
      assert.deepEqual([d.version, d.currency, d.minorUnitDigits, d.payment.kind, d.qr], [3, code, digits, kind, null]);
      assert.deepEqual([d.items[0].unitCents, d.items[0].lineCents, d.subtotalCents, d.discountCents, d.shippingCents, d.totalCents],
        [50, 100, 100, 2, 7, 105].map(n => n * scale));
      const source = noticeSourceKey(d);
      assert.equal(noticeSourceKey(buildNotice(context)), source);
      assert.notEqual(noticeSourceKey(buildNotice({ ...context, preferences: { ...context.preferences, template: 'soft', locale: 'en' } })), source);
      if (kind === 'payment_link') {
        assert.equal(d.payment.paymentUrl, raw);
        assert.doesNotMatch(source, /token=|#Return|Order%2fA/);
        assert.match(source, /pay.example.invalid:8443/);
      }
    }
  });
}

test('[B3A SQLite + domain] malformed precision, foreign method, reused consent and locked status fail closed', async t => {
  const f = await setup(t);
  const { context } = await create(f, 'JPY', 'payment_link');
  const bad = patch => ({ ...context, detail: { ...context.detail, order: { ...context.detail.order, ...patch } } });
  for (const patch of [{ minor_unit_digits: 2 }, { currency: 'KRW' }, { creation_request_id: randomUUID() },
    { total_cents: 106 }, { payment_status: 'paid' }]) assert.throws(() => buildNotice(bad(patch)));
  assert.throws(() => buildNotice({ ...context, detail: { ...context.detail, financialState: 'inconsistent' } }));
  const bank = await create(f, 'JPY', 'bank');
  const krw = { ...bank.context, detail: { ...bank.context.detail, order: { ...bank.context.detail.order, currency: 'KRW' } } };
  assert.notEqual(digest(noticeSourceKey(buildNotice(krw))), digest(noticeSourceKey(buildNotice(bank.context))));
  const fps = { ...bank.context.detail.payment, kind: 'fps', fpsValue: '123456' };
  assert.throws(() => buildNotice({ ...bank.context, detail: { ...bank.context.detail, payment: fps },
    payment: { snapshot: fps, asset: null, qrState: 'none', status: 'ready' } }));
});

test('[B3B SQLite + document] all five currencies, methods, templates, languages and branding combinations', async t => {
  const f = await setup(t);
  const totals = { HKD: 'HK$ 105.00', CNY: 'CN¥105.00', TWD: 'NT$105.00', JPY: '¥105', KRW: '₩105' };
  const unitPrices = { HKD: 'HK$ 50.00', CNY: 'CN¥50.00', TWD: 'NT$50.00', JPY: '¥50', KRW: '₩50' };
  for (const code of Object.keys(totals)) for (const kind of ['bank', 'payment_link']) {
    const { id } = await create(f, code, kind);
    const stored = await f.store.getNoticeContext(id);
    for (const template of ['editorial', 'soft']) for (const locale of ['zh-HK', 'en']) for (const canRemoveBranding of [false, true]) {
      const document = buildNotice({ ...stored, preferences: { ...stored.preferences, template, locale, removeBranding: true }, canRemoveBranding });
      const blocks = noticeTextBlocks(document);
      assert.equal(blocks.total, totals[code]);
      assert.equal(blocks['item-0-unit'], unitPrices[code]);
      assert.deepEqual([blocks.subtotal, blocks['item-0-line']], [totals[code].replace('105', '100'), totals[code].replace('105', '100')]);
      assert.equal(blocks.discount, '− ' + totals[code].replace('105', '2'));
      assert.equal(blocks.delivery, totals[code].replace('105', '7'));
      assert.equal(blocks.totalLabel.includes(code), code !== 'HKD');
      assert.equal(blocks.brand, canRemoveBranding ? undefined : 'Made with OrderMori');
      assert.equal(document.qr, null);
      if (kind === 'payment_link') {
        assert.equal(blocks.domain, 'pay.example.invalid:8443');
        assert.ok(blocks.linkInstruction && blocks.linkCheck);
        assert.doesNotMatch(JSON.stringify(blocks), /token=|#Return|Order%2fA/);
      } else {
        assert.equal(blocks.account, 'TEST');
        if (code !== 'HKD') assert.ok(blocks.bankCheck);
      }
    }
  }
});

test('[B3B SQLite] all copy and save actions use a fresh formal gate and preserve locked history', async t => {
  const f = await setup(t);
  const { id } = await create(f, 'JPY', 'payment_link');
  const d = await f.store.getPaymentRequest(id);
  const fileId = randomUUID(), source = noticeSourceKey(d);
  const file = { id: fileId, orderId: id, shopId: d.shopId, orderRevision: d.orderRevision, preferencesRevision: d.preferencesRevision,
    template: d.template, locale: d.locale, dataHash: digest(source), sha256: 'a'.repeat(64), relativePath: `payment-notices/${fileId}.png`,
    createdAt: DATE, width: 1080, height: 16, bytes: 100 };
  await assert.rejects(f.store.recordNoticeFile({ ...file, dataHash: '0'.repeat(64) }, source));
  await f.store.recordNoticeFile(file, source);
  assert.deepEqual(await f.store.listNoticeFiles(id), [file]);
  const outputs = [];
  await f.store.copyPaymentRequest(id, 'message', async text => { outputs.push(text); return true; });
  assert.ok(outputs[0].includes('JPY 105') && outputs[0].includes(raw));
  assert.doesNotMatch(outputs[0], /Synthetic buyer/);
  const copier = new PaymentRequestCopier();
  await assert.rejects(copier.run(f.store, id, 'link', async () => async () => false, () => true), { code: 'payment_copy' });
  let release, started;
  const waiting = new Promise(resolve => { release = resolve; }), entered = new Promise(resolve => { started = resolve; });
  const copying = f.store.copyPaymentRequest(id, 'link', async text => { outputs.push(text); started(); await waiting; return true; });
  await entered;
  const marking = f.store.changeCurrencyOrderStatus(id, d.orderRevision, 'mark_paid', '');
  release();
  await Promise.all([copying, marking]);
  assert.equal(outputs[1], raw);
  await assert.rejects(f.store.copyPaymentRequest(id, 'link', async () => { throw Error('Unexpected Clipboard write'); }));
  await assert.rejects(f.store.handoffNoticeFile(file, async () => { throw Error('Unexpected export'); }, () => true));
  assert.deepEqual(await f.store.listNoticeFiles(id), [file]);
  const paid = await f.store.getCurrencyOrder(id);
  await f.store.changeCurrencyOrderStatus(id, paid.order.revision, 'correct_payment', 'Synthetic correction');
  const corrected = await f.store.getCurrencyOrder(id);
  assert.equal(corrected.financialState, 'locked');
  assert.equal((await f.store.getPaymentRequest(id)).payment.paymentUrl, raw);
  await assert.rejects(f.store.saveNoticePreferences(id, corrected.order.revision, d.preferencesRevision, { template: 'soft', includeNote: false }), { code: 'locked' });
  await assert.rejects(f.store.handoffNoticeFile(file, async () => { throw Error('Unexpected historical export'); }, () => true), { code: 'notice_export_stale' });
});

test('[B3B SQLite] amount edits revoke link consent until re-review, and bank cannot copy a link', async t => {
  const f = await setup(t);
  const { id, write } = await create(f, 'CNY', 'payment_link');
  const before = await f.store.getPaymentRequest(id);
  const edit = { ...write, input: { ...write.input, discount: '3' } };
  await f.store.updateCurrencyOrder(id, before.orderRevision, edit);
  await assert.rejects(f.store.getPaymentRequest(id), { code: 'notice' });
  const { order } = await f.store.getCurrencyOrder(id);
  const review = await f.store.prepareCurrencyPaymentLinkReview({ orderId: id, revision: order.revision }, edit);
  const { confirmationToken } = await f.store.confirmPaymentLinkReview(review.reviewId);
  await f.store.updateCurrencyOrder(id, order.revision, edit, { paymentLinkConfirmationToken: confirmationToken });
  assert.notEqual(noticeSourceKey(await f.store.getPaymentRequest(id)), noticeSourceKey(before));
  const bank = await create(f, 'CNY', 'bank');
  await assert.rejects(f.store.copyPaymentRequest(bank.id, 'message', async () => true), { code: 'payment_copy' });
  const pending = await create(f, 'CNY', 'payment_link', '');
  await assert.rejects(f.store.getPaymentRequest(pending.id), { code: 'notice' });
});

test('[B3A/B3C SQLite] historical non-HKD single-label links restore as data but current output rejects the domain', async t => {
  const f = await setup(t);
  const { id } = await create(f, 'KRW', 'payment_link');
  const { order, payment } = await f.store.getCurrencyOrder(id);
  const historical = { ...payment, paymentUrl: 'https://legacyhost/pay?token=synthetic' };
  historical.confirmation = await buildCurrencyPaymentLinkConfirmation({ ...historical, requestId: order.creation_request_id,
    totalMinor: order.total_cents, currency: 'KRW', minorUnitDigits: 0 }, async value => digest(value));
  f.db.prepare('UPDATE order_payment_snapshots SET payload=? WHERE order_id=?').run(JSON.stringify(historical), id);
  assert.equal((await f.store.getCurrencyOrder(id)).payment.confirmed, true);
  assert.equal((await readBackupData(f.adapter, async value => digest(value))).order_payment_snapshots[0].payload, JSON.stringify(historical));
  await assert.rejects(f.store.getPaymentRequest(id), error => error.code === 'notice' && /網域格式/.test(error.message));
  let writes = 0;
  await assert.rejects(f.store.copyPaymentRequest(id, 'link', async () => { writes++; return true; }));
  assert.equal(writes, 0);
});
