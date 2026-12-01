import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { PaymentLinkReviewController } from '../src/ui/paymentLinkReview.ts';
import { changeEditorPayment, draftFromEditor, editorFromDraft, editorFromOrder, paymentLinkEditorKey } from '../src/ui/paymentLinkEditor.ts';
import { hasDraftInput } from '../src/ui/home.ts';
import { OrderStore } from '../src/data/store.ts';
import { blankInput, editable, FREE_LIMIT } from '../src/domain/model.ts';
import { PAYMENT_KINDS, snapshotOf } from '../src/domain/payment.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { validatePaymentUrl } from '../src/domain/paymentLinkUrl.ts';
import { fixture, DATE } from './helpers/notice-bilingual.mjs';

// Pure controller/adapter tests and real SQLite tests. These do not render RN.
const raw = 'https://例子.example.invalid:8443/pay?a=1&a=2&sig=synthetic+%2B#token';
const method = { kind: 'payment_link', methodId: 'synthetic-method', shopId: 'synthetic-shop', revision: 1,
  serviceName: 'Synthetic service', accountName: '合成 Payee', confirmed: true, confirmedAt: DATE, updatedAt: DATE };
const input = () => ({ ...blankInput('item'), buyer: 'Synthetic buyer', items: [{ id: 'item', name: 'Synthetic item', price: '12.34', quantity: '2' }], payment: { ...paymentLinkSnapshotOfMethod(method), paymentUrl: raw }, paymentChosen: true });
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function controller() {
  const f = { clock: 0, prepared: [], confirmed: [], cancelled: [], prepareWait: null, confirmWait: null };
  f.details = { reviewId: 'review', serviceName: method.serviceName, accountName: method.accountName, paymentUrl: raw,
    displayHost: validatePaymentUrl(raw).displayHost, totalMinor: 2468, currency: 'HKD', expiresAtMs: 600000 };
  f.port = {
    preparePaymentLinkReview: async (target, value) => { f.prepared.push({ target, value }); return f.prepareWait ? await f.prepareWait.promise : f.details; },
    confirmPaymentLinkReview: async id => { f.confirmed.push(id); return f.confirmWait ? await f.confirmWait.promise : { confirmationToken: 'synthetic-capability' }; },
    cancelPaymentLinkReview: async id => { f.cancelled.push(id); },
  };
  f.review = new PaymentLinkReviewController(f.port, () => f.clock); return f;
}
test('[controller] preparation alone never confirms or produces a commit credential', async () => {
  const f = controller(), value = input();
  await f.review.prepare({ requestId: 'request' }, value);
  assert.equal(f.review.getSnapshot().phase, 'review'); assert.deepEqual(f.confirmed, []);
  assert.deepEqual(f.review.commitOptions(value), {});
  assert.equal(f.review.getSnapshot().details.paymentUrl, raw);
  assert.equal(f.review.getSnapshot().details.displayHost, 'xn--fsqu00a.example.invalid:8443');
  assert.equal(value.payment.confirmed, false);
});
test('[controller] only explicit confirmation produces an in-memory credential, never a client snapshot proof', async () => {
  const f = controller(), value = input(), before = structuredClone(value);
  await f.review.confirm(value); assert.equal(f.confirmed.length, 0);
  await f.review.prepare({ requestId: 'request' }, value); await f.review.confirm(value);
  assert.equal(f.review.getSnapshot().phase, 'confirmed');
  assert.deepEqual(f.review.commitOptions(value), { paymentLinkConfirmationToken: 'synthetic-capability' });
  assert.deepEqual(value, before); assert.doesNotMatch(JSON.stringify(f.review.getSnapshot()), /synthetic-capability/);
});
test('[controller] duplicate prepare and confirm taps each make one Store call', async () => {
  const f = controller(), value = input(); f.prepareWait = deferred();
  const a = f.review.prepare({ requestId: 'request' }, value), b = f.review.prepare({ requestId: 'request' }, value);
  assert.equal(f.prepared.length, 1); f.prepareWait.resolve(f.details); await Promise.all([a, b]);
  f.confirmWait = deferred(); const c = f.review.confirm(value), d = f.review.confirm(value);
  assert.equal(f.confirmed.length, 1); f.confirmWait.resolve({ confirmationToken: 'synthetic' }); await Promise.all([c, d]);
  assert.equal(f.review.getSnapshot().phase, 'confirmed');
});
for (const phase of ['idle', 'changed']) {
  test(`[controller] ${phase} invalidation during preparation revokes a late result`, async () => {
    const f = controller(); f.prepareWait = deferred(); const value = input();
    const pending = f.review.prepare({ requestId: 'request' }, value);
    value.payment.paymentUrl = 'https://changed.example.invalid';
    assert.equal(f.prepared[0].value.payment.paymentUrl, raw, 'prepare captures the caller input');
    f.review.invalidate(phase); f.prepareWait.resolve(f.details); await pending;
    assert.equal(f.review.getSnapshot().phase, phase); assert.deepEqual(f.review.commitOptions(value), {});
    assert.deepEqual(f.cancelled, ['review']); assert.deepEqual(f.confirmed, []);
  });
  test(`[controller] ${phase} invalidation during confirmation cannot resurrect confirmed UI`, async () => {
    const f = controller(), value = input(); await f.review.prepare({ requestId: 'request' }, value);
    f.confirmWait = deferred(); const pending = f.review.confirm(value); f.review.invalidate(phase);
    f.confirmWait.resolve({ confirmationToken: 'late-token' }); await pending;
    assert.equal(f.review.getSnapshot().phase, phase); assert.deepEqual(f.review.commitOptions(value), {});
    assert.ok(f.cancelled.includes('review'));
  });
}
test('[controller] cancelling a visible review creates no new confirmation capability', async () => {
  const f = controller(), value = input(); await f.review.prepare({ requestId: 'request' }, value);
  f.review.invalidate('idle'); await f.review.confirm(value);
  assert.equal(f.confirmed.length, 0); assert.deepEqual(f.cancelled, ['review']); assert.deepEqual(f.review.commitOptions(value), {});
});
test('[controller] expiry is enforced at ten minutes before confirmation and again before commit', async () => {
  for (const confirmFirst of [false, true]) {
    const f = controller(), value = input(); await f.review.prepare({ requestId: 'request' }, value);
    if (confirmFirst) await f.review.confirm(value);
    f.clock = 600000;
    assert.deepEqual(f.review.commitOptions(value), {}); await f.review.confirm(value);
    assert.equal(f.review.getSnapshot().phase, 'expired'); assert.equal(f.confirmed.length, confirmFirst ? 1 : 0);
  }
});
test('[controller] amount or raw URL changes invalidate credentials even without a render', async () => {
  for (const mutate of [v => { v.items[0].price = '99.00'; }, v => { v.payment.paymentUrl += '&x=synthetic'; }, v => { v.payment.accountName = 'Changed'; }]) {
    const f = controller(), value = input(); await f.review.prepare({ requestId: 'request' }, value); await f.review.confirm(value);
    mutate(value); assert.deepEqual(f.review.commitOptions(value), {}); assert.equal(f.review.getSnapshot().phase, 'changed');
  }
});
test('[controller] confirmation failures and expired preparation never expose a confirmed state', async () => {
  const f = controller(), value = input(); await f.review.prepare({ requestId: 'request' }, value);
  f.confirmWait = deferred(); const pending = f.review.confirm(value); f.confirmWait.reject(new Error('synthetic sensitive error'));
  await pending; assert.deepEqual(f.review.getSnapshot(), { phase: 'error', details: null });
  f.clock = 600001; await f.review.prepare({ requestId: 'request' }, value); assert.equal(f.review.getSnapshot().phase, 'expired');
});
test('[adapter] draft roundtrip preserves raw incomplete input and strips every confirmation field', () => {
  for (const paymentUrl of ['', 'https://', 'javascript:synthetic', raw]) {
    const value = input(); value.payment.paymentUrl = paymentUrl;
    const draft = draftFromEditor(value), restored = editorFromDraft(draft);
    assert.equal(restored.payment.paymentUrl, paymentUrl); assert.equal(restored.payment.confirmed, false);
    assert.equal(restored.payment.confirmation, null); assert.equal(draft.payment.draftVersion, 1);
    for (const key of ['version', 'confirmed', 'confirmedAt', 'confirmation', 'confirmationToken']) assert.ok(!(key in draft.payment));
    assert.equal(hasDraftInput({ ...blankInput('item'), payment: draft.payment }), true);
  }
  const old = blankInput('old'); assert.deepEqual(editorFromDraft(old), old); assert.deepEqual(draftFromEditor(old), old);
});
test('[adapter] every bound change clears saved consent immediately; unrelated history keeps it', () => {
  const old = input(); old.payment = { ...old.payment, confirmed: true, confirmedAt: DATE, confirmation: { synthetic: true } };
  const edits = [v => { v.payment.paymentUrl += '#changed'; }, v => { v.payment.serviceName = 'Changed'; }, v => { v.payment.accountName = ''; },
    v => { v.payment.revision++; }, v => { v.payment.methodId = 'changed'; }, v => { v.payment.shopId = 'changed'; },
    v => { v.items[0].price = '20.00'; }, v => { v.discount = '1.00'; }, v => { v.shipping = 'custom'; v.shippingFee = '2.00'; }];
  for (const edit of edits) {
    const next = structuredClone(old); edit(next); const changed = changeEditorPayment(old, next);
    assert.equal(changed.payment.confirmed, false); assert.equal(changed.payment.confirmation, null); assert.equal(changed.payment.confirmedAt, null);
  }
  const unrelated = { ...old, note: 'Changed note', buyer: 'Changed buyer' };
  assert.deepEqual(changeEditorPayment(old, unrelated).payment, old.payment);
  assert.equal(paymentLinkEditorKey(old), paymentLinkEditorKey(unrelated));
});

async function sqlite() {
  const f = await fixture(); f.clock = 0;
  f.runtime = { sha256: async text => createHash('sha256').update(text).digest('hex'), nonce: randomUUID, nowMs: () => f.clock };
  f.store = new OrderStore(f.adapter, f.newId, () => DATE, async () => 'available', undefined, f.runtime);
  const saved = await f.store.savePaymentLinkMethod({ serviceName: method.serviceName, accountName: method.accountName, confirmed: true }, null);
  f.draft = await f.store.openDataDraft(); f.input = { ...input(), payment: { ...paymentLinkSnapshotOfMethod(saved), paymentUrl: raw } };
  f.controller = new PaymentLinkReviewController(f.store, () => f.clock); return f;
}
async function saveConfirmed(f) {
  await f.store.savePaymentLinkDraft(f.draft.requestId, 1, draftFromEditor(f.input));
  await f.controller.prepare({ requestId: f.draft.requestId }, f.input);
  await f.controller.confirm(f.input);
  return f.store.createOrder(f.draft.requestId, f.input, f.controller.commitOptions(f.input));
}
test('[SQLite + controller] explicit review saves trusted confirmation and all home/search/filter reads work', async () => {
  const f = await sqlite(); try {
    const id = await saveConfirmed(f), detail = await f.store.getStoredOrder(id);
    assert.equal(detail.payment.confirmed, true); assert.equal(detail.payment.paymentUrl, raw);
    assert.equal(detail.payment.confirmation.totalMinor, 2468);
    assert.deepEqual((await f.store.getOrder(id)).payment, detail.payment);
    assert.deepEqual(editorFromOrder(detail).payment, detail.payment);
    for (const [search, filter] of [['', 'all'], ['', 'unpaid'], ['Synthetic buyer', 'all'], [detail.order.order_number, 'all']]) {
      const home = await f.store.getHome(search, filter); assert.equal(home.orders[0].id, id); assert.equal(home.unpaid, 1);
    }
    assert.equal((await f.store.getHome('missing', 'all')).orders.length, 0);
    await f.store.changeStatus(id, detail.order.revision, 'mark_paid', '');
    assert.equal((await f.store.getHome('', 'fulfillment')).orders[0].id, id);
    assert.equal((await f.store.getHome()).fulfillment, 1);
  } finally { f.db.close(); }
});
test('[SQLite + controller] cancellation revokes a minted credential in Store, not just the UI', async () => {
  const f = await sqlite(); try {
    await f.controller.prepare({ requestId: f.draft.requestId }, f.input); await f.controller.confirm(f.input);
    const options = f.controller.commitOptions(f.input); assert.ok(options.paymentLinkConfirmationToken);
    f.controller.invalidate('idle');
    await assert.rejects(f.store.createOrder(f.draft.requestId, f.input, options), { code: 'payment_link_data' });
    assert.equal((await f.store.getHome()).orders.length, 0);
  } finally { f.db.close(); }
});
test('[SQLite + adapter] versioned draft projection is read-only and reopen preserves input but revokes sessions', async () => {
  const f = await sqlite(); try {
    const draft = draftFromEditor(f.input); draft.payment.paymentUrl = 'https://';
    await f.store.savePaymentLinkDraft(f.draft.requestId, 1, draft);
    const before = f.db.prepare('SELECT * FROM drafts').get();
    assert.deepEqual(await f.store.getDraftInput(), draft); assert.equal(hasDraftInput(await f.store.getDraftInput()), true);
    assert.deepEqual(f.db.prepare('SELECT * FROM drafts').get(), before);
    await f.controller.prepare({ requestId: f.draft.requestId }, f.input); await f.controller.confirm(f.input);
    const options = f.controller.commitOptions(f.input);
    const oldMethod = await f.store.getPaymentLinkMethod();
    await f.store.savePaymentLinkMethod({ serviceName: 'Updated shop', accountName: '', confirmed: false }, oldMethod.revision);
    const reopened = await f.store.openDataDraft();
    assert.equal(reopened.requestId, f.draft.requestId); assert.equal(reopened.input.payment.paymentUrl, 'https://');
    assert.equal(reopened.input.payment.serviceName, method.serviceName);
    assert.equal(editorFromDraft(reopened.input).payment.confirmed, false);
    await assert.rejects(f.store.createOrder(f.draft.requestId, f.input, options), { code: 'payment_link_data' });
    assert.equal((await f.store.openDraft()).input.payment.paymentUrl, 'https://');
  } finally { f.db.close(); }
});
test('[SQLite + adapter] editable link amount clears consent, re-review works, unrelated saves preserve history', async () => {
  const f = await sqlite(); try {
    const id = await saveConfirmed(f); let detail = await f.store.getStoredOrder(id);
    const original = detail.payment;
    const current = editorFromOrder(detail), note = { ...current, note: 'Changed note' };
    await f.store.updateOrder(id, detail.order.revision, note); detail = await f.store.getStoredOrder(id);
    assert.deepEqual(detail.payment, original);
    const next = changeEditorPayment(editorFromOrder(detail), { ...editorFromOrder(detail), discount: '1.00' });
    assert.equal(next.payment.confirmed, false);
    await f.controller.prepare({ orderId: id, revision: detail.order.revision }, next); await f.controller.confirm(next);
    await f.store.updateOrder(id, detail.order.revision, next, f.controller.commitOptions(next)); detail = await f.store.getStoredOrder(id);
    assert.equal(detail.payment.confirmed, true); assert.equal(detail.payment.confirmation.totalMinor, 2368);
    assert.equal(detail.order.total_cents, 2368);
  } finally { f.db.close(); }
});
test('[SQLite + adapter] empty and valid pending links save; invalid nonempty links cannot become formal orders', async () => {
  for (const paymentUrl of ['', raw, 'javascript:synthetic']) {
    const f = await sqlite(); try {
      const value = { ...f.input, payment: { ...f.input.payment, paymentUrl } };
      await f.store.savePaymentLinkDraft(f.draft.requestId, 1, draftFromEditor(value));
      if (paymentUrl === 'javascript:synthetic') {
        await assert.rejects(f.store.createOrder(f.draft.requestId, value)); assert.equal((await f.store.getHome()).orders.length, 0);
      } else { const id = await f.store.createOrder(f.draft.requestId, value); assert.equal((await f.store.getOrder(id)).payment.confirmed, false); }
    } finally { f.db.close(); }
  }
});
test('[SQLite] shop revision and confirmation are independent of order consent and never default', async () => {
  const f = await sqlite(); try {
    let saved = await f.store.getPaymentLinkMethod(); assert.equal(saved.confirmed, true); assert.equal(f.input.payment.confirmed, false);
    await assert.rejects(f.store.setDefaultPaymentMethod(saved.methodId));
    saved = await f.store.savePaymentLinkMethod({ serviceName: 'Updated', accountName: 'Payee', confirmed: true }, saved.revision);
    assert.equal(saved.confirmed, false); assert.equal(saved.confirmedAt, null);
    await assert.rejects(f.store.savePaymentLinkMethod({ serviceName: 'Old revision', accountName: '', confirmed: true }, 1));
    saved = await f.store.savePaymentLinkMethod({ serviceName: saved.serviceName, accountName: saved.accountName, confirmed: true }, saved.revision);
    assert.equal(saved.confirmed, true); assert.equal(FREE_LIMIT, 15);
    assert.deepEqual(PAYMENT_KINDS, ['fps', 'payme', 'alipayhk', 'wechat_pay_hk', 'bank']);
    for (const count of [120, 121]) {
      const form = { serviceName: '🌱'.repeat(count), accountName: '', confirmed: false };
      if (count === 121) await assert.rejects(f.store.savePaymentLinkMethod(form, saved.revision));
      else { saved = await f.store.savePaymentLinkMethod(form, saved.revision); assert.equal(saved.serviceName, form.serviceName); }
    }
  } finally { f.db.close(); }
});
test('[SQLite] paid and corrected orders remain readable and permanently uneditable through the new adapters', async () => {
  const f = await sqlite(); try {
    const id = await saveConfirmed(f); let detail = await f.store.getStoredOrder(id);
    await f.store.changeStatus(id, detail.order.revision, 'mark_paid', ''); detail = await f.store.getOrder(id);
    const payment = detail.payment;
    assert.equal(editable(detail.order, detail.financialState), false);
    await f.store.changeStatus(id, detail.order.revision, 'correct_payment', 'Synthetic correction'); detail = await f.store.getOrder(id);
    assert.equal(detail.order.payment_status, 'unpaid'); assert.equal(editable(detail.order, detail.financialState), false);
    const changed = { ...editorFromOrder(detail), payment: { ...payment, paymentUrl: 'https://changed.example.invalid' } };
    await assert.rejects(f.store.updateOrder(id, detail.order.revision, changed), { code: 'locked' });
    await assert.rejects(f.store.preparePaymentLinkReview({ orderId: id, revision: detail.order.revision }, changed));
    assert.deepEqual((await f.store.getOrder(id)).payment, payment);
  } finally { f.db.close(); }
});
test('[SQLite] A3A link reads do not enable any old notice operation; legacy notice path remains usable', async () => {
  const f = await sqlite(); try {
    const id = await saveConfirmed(f), detail = await f.store.getOrder(id);
    await assert.rejects(f.store.getNoticeContext(id), { code: 'payment_link_unavailable' });
    await assert.rejects(f.store.saveNoticePreferences(id, detail.order.revision, 0, { template: 'minimal', includeNote: false }));
    await assert.rejects(f.store.recordNoticeFile({ orderId: id }, ''), { code: 'payment_link_unavailable' });
    await f.store.savePaymentMethod('bank', { bankName: 'Synthetic bank', accountName: 'Payee', accountNumber: '123', confirmed: true, qrAssetId: null, fpsType: 'id', fpsValue: '' });
    const legacy = (await f.store.getPaymentSettings()).methods[0], draft = await f.store.openDataDraft();
    const legacyId = await f.store.createOrder(draft.requestId, { ...f.input, payment: snapshotOf(legacy) });
    assert.equal((await f.store.getNoticeContext(legacyId)).detail.payment.kind, 'bank');
  } finally { f.db.close(); }
});

test('[static AST only] confirmation is wired to one explicit modal event, never an effect or autosave', () => {
  const source = readFileSync('src/ui/OrderEditor.tsx', 'utf8'), sf = ts.createSourceFile('editor.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let count = 0;
  const visit = node => {
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'review.confirm') {
      count++; let parent = node.parent;
      while (parent && !ts.isJsxAttribute(parent)) {
        assert.ok(!ts.isCallExpression(parent) || parent.expression.getText(sf) !== 'useEffect'); parent = parent.parent;
      }
      assert.equal(parent?.name.getText(sf), 'onConfirm');
    }
    ts.forEachChild(node, visit);
  }; visit(sf); assert.equal(count, 1);
  const modal = readFileSync('src/ui/PaymentLinkReviewModal.tsx', 'utf8');
  assert.match(modal, /title=\{tr\('確認本單付款資料'\)\}[^\n]*onPress=\{onConfirm\}/);
  assert.match(source, /await persist\(value, sequence.current\)/);
  assert.match(source, /attempt !== reviewAttempt.current/);
  assert.match(source, /state !== 'active'[\s\S]*?review.invalidate\('idle'\)/);
});
test('[static only] new native surfaces use existing controls and contain no network, opening, clipboard or URL logging', () => {
  const files = ['src/ui/PaymentLinkDetails.tsx', 'src/ui/PaymentLinkReviewModal.tsx', 'src/ui/PaymentLinkSettingsScreen.tsx', 'src/ui/paymentLinkReview.ts', 'src/ui/paymentLinkEditor.ts'];
  for (const file of files) assert.doesNotMatch(readFileSync(file, 'utf8'), /console\.|fetch\(|XMLHttpRequest|WebView|Linking|openURL|Clipboard|expo-clipboard|https\.get|https\.request/);
  const editor = readFileSync('src/ui/OrderEditor.tsx', 'utf8');
  for (const flag of ['autoCorrect={false}', 'autoCapitalize="none"', 'smartInsertDelete={false}', 'spellCheck={false}']) assert.ok(editor.includes(flag));
  const detail = readFileSync('app/order/[id].tsx', 'utf8');
  assert.match(detail, /data.payment\?\.kind === 'payment_link' \? <Text/);
  assert.match(readFileSync('src/ui/OrderPaymentSection.tsx', 'utf8'), /selectedValue\?\.kind === 'payment_link' \? null : selectedValue/);
});
