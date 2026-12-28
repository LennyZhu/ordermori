import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deflateSync } from 'node:zlib';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { checkSchema, readBackupData, validateDataAsync } from '../src/backup/data.ts';
import { writeArchive } from '../src/backup/archive.ts';
import { OrderStore } from '../src/data/store.ts';
import { blankInput, toInput } from '../src/domain/model.ts';
import { currencyOrderInput, currencyOrderToInput } from '../src/domain/currencyOrder.ts';
import { emptyPayment, snapshotOf } from '../src/domain/payment.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { noticeSourceKey } from '../src/domain/notice.ts';
import { pngCrc } from '../src/domain/noticePixels.ts';
import { nativeBackupNode } from './helpers/backup-native-node.mjs';
import { DATE, fixture, order, port } from './helpers/notice-bilingual.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const sha256 = async value => hash(value);
const newStore = adapter => new OrderStore(adapter, randomUUID, () => DATE, async () => 'available',
  undefined, { nonce: randomUUID, nowMs: () => 0, sha256 });
const reference = async () => { const db = new DatabaseSync(':memory:'); return { db: port(db), close: async () => db.close() }; };
const rawUrl = 'https://checkout.example.invalid/pay?order=11&sig=a%2BB#test-token';
const read = app => readBackupData(app.adapter, sha256);
const bytes = data => ({ size: data.length, read: async (start, size) => data.subarray(start, start + size) });
const rejected = { code: 'backup_financial_conflict' };

async function setup(t, version) {
  const dir = mkdtempSync(join(tmpdir(), 'ordermori-lock-restore-'));
  const path = join(dir, 'live.sqlite');
  const app = { ...await fixture(version, false, path), dir, path };
  app.store = newStore(app.adapter);
  const native = nativeBackupNode(app);
  mkdirSync(native.work, { recursive: true });
  t.after(() => { app.db.close(); rmSync(dir, { recursive: true, force: true }); });
  return {
    app, native,
    async save() {
      const before = new Set(readdirSync(native.work));
      await native.backup.createBackup(app.store);
      const folder = join(native.work, readdirSync(native.work).find(name => !before.has(name)));
      return join(folder, readdirSync(folder).find(name => name.endsWith('.ordermori.zip')));
    },
    async preview(path) { native.choose(path); return native.backup.chooseBackup(app.store); },
    async restore(path) { await native.backup.restoreBackup(app.store, await this.preview(path)); },
    async restart() {
      app.db.close();
      app.db = new DatabaseSync(path);
      app.adapter = port(app.db);
      app.store = newStore(app.adapter);
      await app.store.initialize();
    },
  };
}

async function makeZip(dir, database, summary, media = []) {
  const files = [['data.sqlite', readFileSync(database)], ...media];
  const manifest = { format: 'OrderMori', version: 1, createdAt: DATE, schemaVersion: summary.schemaVersion, summary,
    files: files.map(([path, payload]) => ({ path, size: payload.length, sha256: hash(payload) })) };
  const chunks = [];
  await writeArchive([['manifest.json', Buffer.from(JSON.stringify(manifest))], ...files]
    .map(([path, payload]) => ({ path, source: bytes(payload) })), { write: async chunk => { chunks.push(Buffer.from(chunk)); } });
  const path = join(dir, randomUUID() + '.ordermori.zip');
  writeFileSync(path, Buffer.concat(chunks));
  return path;
}

function pngChunk(type, payload) {
  const result = Buffer.alloc(payload.length + 12);
  result.writeUInt32BE(payload.length); result.write(type, 4); payload.copy(result, 8);
  result.writeUInt32BE((pngCrc(result.subarray(4, -4)) ^ 0xffffffff) >>> 0, result.length - 4);
  return result;
}
const png = Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),
  pngChunk('IHDR', Buffer.from([0,0,4,56,0,0,0,16,8,6,0,0,0])),
  pngChunk('IDAT', deflateSync(Buffer.alloc((1080 * 4 + 1) * 16))), pngChunk('IEND', Buffer.alloc(0))]);

async function savePng(f, orderId) {
  const doc = await f.app.store.getPaymentRequest(orderId), key = noticeSourceKey(doc);
  const id = randomUUID(), relativePath = `payment-notices/${id}.png`;
  const row = { id, orderId, shopId: doc.shopId, orderRevision: doc.orderRevision,
    preferencesRevision: doc.preferencesRevision, template: doc.template, locale: doc.locale, relativePath,
    width: 1080, height: 16, bytes: png.length, sha256: hash(png), dataHash: hash(key), createdAt: DATE };
  const path = join(f.native.business, relativePath);
  mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, png);
  await f.app.store.recordNoticeFile(row, key);
  return { row, path };
}

async function currencyOrder(f, currency, link = false) {
  const store = f.app.store, settings = await store.getShopCurrency();
  if (settings.currency !== currency) await store.saveShopCurrency(settings.shopId, settings.revision, currency);
  let payment;
  if (link) {
    const method = await store.savePaymentLinkMethod({ serviceName: 'Synthetic checkout', accountName: 'Synthetic payee', confirmed: true }, null);
    payment = { ...paymentLinkSnapshotOfMethod(method), paymentUrl: rawUrl };
  } else {
    await store.savePaymentMethod('bank', { ...emptyPayment(), bankName: 'Synthetic bank', accountName: 'Test', accountNumber: '123', confirmed: true });
    payment = snapshotOf((await store.getPaymentSettings()).methods.find(method => method.kind === 'bank'));
  }
  const draft = await store.openCurrencyDraft();
  const value = currencyOrderInput({ ...blankInput('item'), buyer: 'Synthetic buyer',
    items: [{ id: 'item', name: 'Synthetic item', quantity: '2', price: '12' }], payment }, currency);
  if (!link) return store.createCurrencyOrder(draft.requestId, value);
  const review = await store.prepareCurrencyPaymentLinkReview({ requestId: draft.requestId }, value);
  const { confirmationToken } = await store.confirmPaymentLinkReview(review.reviewId);
  return store.createCurrencyOrder(draft.requestId, value, { paymentLinkConfirmationToken: confirmationToken });
}

test('[B4-R1 production restore] a valid pre-payment ZIP cannot remove the same order’s lock', async t => {
  const f = await setup(t);
  const id = await order(f.app), earlier = await f.save();
  await f.app.store.changeStatus(id, 1, 'mark_paid', '');
  const before = await readBackupData(f.app.adapter);
  await assert.rejects(f.restore(earlier), { code: 'backup_financial_conflict' });
  assert.deepEqual(await readBackupData(f.app.adapter), before);
  await assert.rejects(f.app.store.getPaymentRequest(id));
  await assert.rejects(f.app.store.updateOrder(id, 2, {}), { code: 'locked' });
});

test('[B4-R1 production restore] two omission restores with restarts retain the earlier payment evidence', async t => {
  const f = await setup(t);
  const empty = await f.save();
  await f.app.store.saveShop('Another synthetic version', '');
  const secondEmpty = await f.save();
  const id = await order(f.app), earlier = await f.save();
  await f.app.store.changeStatus(id, 1, 'mark_paid', '');
  for (const archive of [empty, secondEmpty]) {
    await f.restore(archive);
    await f.restart();
    assert.equal((await f.app.store.getCurrencyHome()).orders.length, 0);
  }
  const before = await readBackupData(f.app.adapter);
  await assert.rejects(f.restore(earlier), { code: 'backup_financial_conflict' });
  assert.deepEqual(await readBackupData(f.app.adapter), before);
});

test('[B4-R1 production restore] old payer snapshots cannot be resurrected on a fresh import of a v25 tombstone ZIP', async t => {
  const f = await setup(t), fresh = await setup(t);
  const omitted = await f.save();
  const id = await order(f.app), older = await f.save();
  await f.app.store.changeStatus(id, 1, 'mark_paid', '');
  await f.restore(omitted);
  await f.restart();
  const tombstoneZip = await f.save();
  const manifest = JSON.parse(Buffer.from(unzipSync(readFileSync(tombstoneZip))['manifest.json']).toString());
  assert.equal(manifest.version, 1);
  assert.equal(manifest.schemaVersion, 25);
  await fresh.restore(tombstoneZip);
  await fresh.restart();
  assert.equal((await read(fresh.app)).orders.length, 0);
  assert.deepEqual((await read(fresh.app)).financial_locks, (await read(f.app)).financial_locks);
  assert.deepEqual((await read(fresh.app)).financial_lock_events, (await read(f.app)).financial_lock_events);
  await assert.rejects(fresh.restore(older), rejected);
});

test('[B4-R1 production restore] compatible correction, repayment and refund extend the exact observed prefix', async t => {
  const source = await setup(t), target = await setup(t);
  const id = await order(source.app);
  const initial = await source.app.store.getOrder(id);
  await source.app.store.changeStatus(id, 1, 'mark_paid', '');
  const paidZip = await source.save();
  await source.app.store.changeStatus(id, 2, 'correct_payment', 'Synthetic correction');
  const correctedZip = await source.save();
  await source.app.store.changeStatus(id, 3, 'mark_paid', '');
  const repaidZip = await source.save();
  await source.app.store.changeStatus(id, 4, 'refund', 'Synthetic refund');
  const refundedZip = await source.save();

  await target.restore(paidZip);
  await target.restart();
  await target.restore(correctedZip);
  await target.restart();
  const corrected = await target.app.store.getOrder(id);
  assert.equal(corrected.order.payment_status, 'unpaid');
  assert.equal(corrected.financialState, 'locked');
  assert.equal(corrected.order.financial_locked_at, DATE);
  assert.equal((await target.app.store.getPaymentRequest(id)).totalCents, initial.order.total_cents);
  await assert.rejects(target.app.store.updateOrder(id, 3, { ...toInput(initial), discount: '1' }), { code: 'locked' });
  await assert.rejects(target.restore(paidZip), rejected);
  await target.restore(refundedZip);
  await target.restart();
  const after = await read(target.app);
  assert.equal(after.orders[0].refunded_amount_cents, initial.order.total_cents);
  assert.deepEqual(after.financial_lock_events.map(event => event.to_value), ['paid', 'unpaid', 'paid', 'refunded']);
  await assert.rejects(target.restore(repaidZip), rejected);
  assert.deepEqual(await read(target.app), after);
});

test('[B4-R1 production restore] two distinct order identities can both have the same display number', async t => {
  const a = await setup(t), b = await setup(t);
  const aId = await order(a.app), bId = await order(b.app);
  const aOrder = await a.app.store.getOrder(aId), bOrder = await b.app.store.getOrder(bId);
  assert.equal(aOrder.order.order_number, bOrder.order.order_number);
  assert.notEqual(aOrder.order.creation_request_id, bOrder.order.creation_request_id);
  await a.app.store.changeStatus(aId, 1, 'mark_paid', '');
  await b.app.store.changeStatus(bId, 1, 'mark_paid', '');
  await a.restore(await b.save());
  await a.restart();
  const data = await read(a.app);
  assert.deepEqual(data.orders.map(order => order.id), [bId]);
  assert.deepEqual(new Set(data.financial_locks.map(lock => lock.order_id)), new Set([aId, bId]));
});

for (const [currency, digits] of [['HKD',2], ['CNY',2], ['TWD',2], ['JPY',0], ['KRW',0]]) {
  test(`[B4-R1 production restore] ${currency} preserves original minor units and bank payment snapshot`, async t => {
    const f = await setup(t);
    const id = await currencyOrder(f, currency), old = await f.save();
    const initial = await f.app.store.getCurrencyOrder(id);
    await f.app.store.changeCurrencyOrderStatus(id, 1, 'mark_paid', '');
    const before = await read(f.app);
    await assert.rejects(f.restore(old), rejected);
    const after = await read(f.app);
    assert.deepEqual(after, before);
    assert.equal(after.orders[0].currency, currency);
    assert.equal(after.orders[0].minor_unit_digits, digits);
    assert.equal(after.orders[0].total_cents, 24 * 10 ** digits);
    assert.equal(after.order_payment_snapshots[0].kind, 'bank');
    await assert.rejects(f.app.store.updateCurrencyOrder(id, 2, currencyOrderInput(currencyOrderToInput(initial), currency)), { code: 'locked' });
  });
}

test('[B4-R1 production restore] V2 link and historical PNG stay intact; notice, copy and handoff cannot bypass protection', async t => {
  const f = await setup(t);
  const id = await currencyOrder(f, 'HKD', true);
  const { row, path } = await savePng(f, id), earlier = await f.save();
  const initial = await f.app.store.getCurrencyOrder(id);
  await f.app.store.changeCurrencyOrderStatus(id, 1, 'mark_paid', '');
  const before = await read(f.app);
  await assert.rejects(f.restore(earlier), error => error.code === rejected.code && !error.message.includes(rawUrl));
  assert.deepEqual(await read(f.app), before);
  assert.deepEqual(readFileSync(path), png);
  assert.equal((await f.app.store.listNoticeFiles(id))[0].dataHash, row.dataHash);
  assert.equal(JSON.parse(before.order_payment_snapshots[0].payload).paymentUrl, rawUrl);
  assert.doesNotMatch(JSON.stringify([before.financial_locks, before.financial_lock_events]), /test-token|Synthetic buyer|Synthetic payee/);
  await assert.rejects(f.app.store.getPaymentRequest(id));
  const unexpected = () => assert.fail('No official output should reach the output adapter');
  for (const kind of ['message', 'link']) await assert.rejects(f.app.store.copyPaymentRequest(id, kind, unexpected));
  await assert.rejects(f.app.store.handoffNoticeFile(row, unexpected));
  const input = currencyOrderToInput(initial);
  await assert.rejects(f.app.store.updateCurrencyOrder(id, 2, currencyOrderInput({ ...input, discount: '1' }, 'HKD')), { code: 'locked' });
  await f.app.store.changeCurrencyOrderStatus(id, 2, 'correct_payment', 'Synthetic correction');
  let copied;
  await f.app.store.copyPaymentRequest(id, 'link', async value => { copied = value; return true; });
  assert.equal(copied, rawUrl);
  assert.equal((await f.app.store.getPaymentRequest(id)).totalCents, initial.order.total_cents);
});

for (const version of [10, 11, 12, 13, 14, 15]) {
  test(`[B4-R1 production restore] legal v${version} ZIP migrates factual paid history and never-paid rows to v21`, async t => {
    const legacy = await setup(t, version), target = await setup(t);
    const id = await order(legacy.app), plain = await order(legacy.app);
    await legacy.app.store.changeStatus(id, 1, 'mark_paid', '');
    const snapshot = join(legacy.app.dir, 'archive.sqlite');
    legacy.app.db.prepare('VACUUM INTO ?').run(snapshot);
    const summary = { ...await validateDataAsync(await read(legacy.app), sha256), schemaVersion: version };
    const archive = await makeZip(legacy.app.dir, snapshot, summary);
    await target.restore(archive);
    await target.restart();
    const after = await read(target.app);
    assert.equal(target.app.db.prepare('PRAGMA user_version').get().user_version, 25);
    assert.deepEqual(after.order_item_arrivals, []);
    assert.deepEqual(after.financial_locks.map(lock => lock.order_id), [id]);
    assert.equal((await target.app.store.getOrder(plain)).financialState, 'never_paid');
    assert.deepEqual(after.financial_lock_events.map(event => event.to_value), ['paid']);
    assert.deepEqual(after.order_payment_snapshots, (await read(legacy.app)).order_payment_snapshots);
  });
}

for (const version of [10, 11]) {
  test(`[B4-R1 legacy lock gap] real v${version} ZIP missing a lock rejects before replacement with rows, media and root intact`, async t => {
    const legacy = await setup(t, version), target = await setup(t);
    const id = await order(legacy.app), targetId = await order(target.app);
    const archivedPng = await savePng(legacy, id), existingPng = await savePng(target, targetId);
    await target.app.store.changeStatus(targetId, 1, 'mark_paid', '');
    const summary = { ...await validateDataAsync(await read(legacy.app), sha256), schemaVersion: version };
    const insert = legacy.app.db.prepare("INSERT INTO status_history VALUES(?,?,?,'payment',?,?,?,?)");
    for (const [from, to] of [['unpaid', 'paid'], ['paid', 'unpaid']]) {
      insert.run(randomUUID(), id, archivedPng.row.shopId, from, to, 'Synthetic legacy evidence', DATE);
    }
    assert.deepEqual({ ...legacy.app.db.prepare('SELECT financial_locked_at,payment_status FROM orders').get() },
      { financial_locked_at: null, payment_status: 'unpaid' });
    assert.equal(await checkSchema(legacy.app.adapter, reference), version);
    await legacy.app.adapter.exec('PRAGMA query_only=OFF');
    const database = join(legacy.app.dir, 'missing.sqlite');
    legacy.app.db.prepare('VACUUM INTO ?').run(database);
    const archive = await makeZip(legacy.app.dir, database, summary, [[`media/${archivedPng.row.relativePath}`, png]]);
    const before = await read(target.app);
    await assert.rejects(target.restore(archive), { code: 'backup', message: /付款紀錄與永久財務鎖不一致/ });
    assert.deepEqual(await read(target.app), before);
    assert.deepEqual(readFileSync(existingPng.path), png);
  });
}

test('[B4-R1 SQLite] v14 backfills corrected and refunded orders with all five currencies without rewriting history', async t => {
  const f = await setup(t, 14);
  for (const currency of ['HKD', 'CNY', 'TWD', 'JPY', 'KRW']) {
    const id = await currencyOrder(f, currency);
    await f.app.store.changeCurrencyOrderStatus(id, 1, 'mark_paid', 'Synthetic payment');
    await f.app.store.changeCurrencyOrderStatus(id, 2, 'correct_payment', 'Synthetic correction');
    if (currency === 'JPY' || currency === 'KRW') {
      await f.app.store.changeCurrencyOrderStatus(id, 3, 'mark_paid', 'Synthetic repayment');
      await f.app.store.changeCurrencyOrderStatus(id, 4, 'refund', 'Synthetic refund');
    }
  }
  const before = await read(f.app);
  await f.app.store.initialize({ activateQuota: false });
  const { financial_locks: locks, financial_lock_events: events, ...business } = await read(f.app);
  assert.deepEqual(business, before);
  assert.equal(locks.length, 5);
  assert.equal(events.length, 14);
  assert.equal(await checkSchema(f.app.adapter, reference), 25);
});

for (const point of ['backfill', 'version']) {
  test(`[B4-R1 SQLite] failure after v15 ${point} rolls back evidence, schema and version`, async t => {
    const f = await setup(t, 14);
    const id = await order(f.app); await f.app.store.changeStatus(id, 1, 'mark_paid', '');
    const before = await read(f.app);
    const schema = () => f.app.db.prepare('SELECT * FROM sqlite_master ORDER BY name').all();
    const previousSchema = schema();
    let injected = false;
    const attempted = { ...f.app.adapter,
      async run(sql, params) {
        const result = await f.app.adapter.run(sql, params);
        if (point === 'backfill' && sql.includes('INSERT INTO financial_lock_events')) { injected = true; throw Error('Synthetic backfill failure'); }
        return result;
      },
      async exec(sql) {
        await f.app.adapter.exec(sql);
        if (point === 'version' && sql === 'PRAGMA user_version=15') { injected = true; throw Error('Synthetic version failure'); }
      },
    };
    await assert.rejects(newStore(attempted).initialize(), /Synthetic/);
    assert.equal(injected, true);
    assert.equal(f.app.db.prepare('PRAGMA user_version').get().user_version, 14);
    assert.deepEqual(schema(), previousSchema);
    assert.deepEqual(await read(f.app), before);
    await f.app.store.initialize();
    assert.equal((await read(f.app)).financial_lock_events.length, 1);
  });
}

test('[B4-R1 SQLite] evidence write failure rolls back each financial Store transition and permits retry', async t => {
  const f = await setup(t);
  const id = await order(f.app);
  const failing = newStore({ ...f.app.adapter, async run(sql, params) {
    const result = await f.app.adapter.run(sql, params);
    if (sql.includes('INSERT INTO financial_lock_events')) throw Error('Synthetic evidence write failure');
    return result;
  } });
  const actions = ['mark_paid', 'correct_payment', 'mark_paid', 'refund'];
  for (const [index, action] of actions.entries()) {
    const before = await read(f.app);
    await assert.rejects(failing.changeStatus(id, index + 1, action, 'Synthetic transition'), /Synthetic evidence write/);
    assert.deepEqual(await read(f.app), before);
    await f.app.store.changeStatus(id, index + 1, action, 'Synthetic transition');
  }
  assert.deepEqual((await read(f.app)).financial_lock_events.map(event => event.to_value), ['paid', 'unpaid', 'paid', 'refunded']);
});

test('[B4-R1 SQLite] financial evidence outlives the business row and cannot be cleared by update, delete or replace', async t => {
  const f = await setup(t);
  const id = await order(f.app); await f.app.store.changeStatus(id, 1, 'mark_paid', '');
  const db = f.app.db, before = await read(f.app);
  assert.throws(() => db.exec('DELETE FROM financial_locks'), /financial evidence is permanent/);
  assert.throws(() => db.exec('UPDATE financial_lock_events SET recorded_at=recorded_at'), /financial evidence is permanent/);
  assert.throws(() => db.exec('INSERT OR REPLACE INTO financial_locks SELECT * FROM financial_locks'), /financial evidence already exists/);
  // No production order-delete API exists. Exercise independence using a
  // synthetic SQLite business-row removal with deferred referential checks.
  db.exec('BEGIN IMMEDIATE; PRAGMA defer_foreign_keys=ON; DELETE FROM orders; DELETE FROM order_items; DELETE FROM order_payment_snapshots; DELETE FROM status_history; DELETE FROM creation_ledger; COMMIT;');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  await f.restart();
  assert.equal(f.app.db.prepare('SELECT count(*) AS n FROM orders').get().n, 0);
  assert.deepEqual(f.app.db.prepare('SELECT * FROM financial_locks').all(), before.financial_locks);
  assert.deepEqual(f.app.db.prepare('SELECT * FROM financial_lock_events').all(), before.financial_lock_events);
});

test('[B4-R1 production restore] preview then queued payment cannot race restore into rewinding the lock', async t => {
  const f = await setup(t);
  const id = await order(f.app), old = await f.save(), preview = await f.preview(old);
  const started = f.app.store.changeStatus(id, 1, 'mark_paid', '');
  const restore = f.native.backup.restoreBackup(f.app.store, preview);
  await assert.rejects(f.app.store.changeStatus(id, 2, 'refund', 'Synthetic refund'), { code: 'maintenance' });
  await started;
  await assert.rejects(restore, rejected);
  assert.equal((await f.app.store.getOrder(id)).financialState, 'locked');
  assert.equal((await read(f.app)).financial_lock_events.length, 1);
});

function editWithTrustedSchema(db, triggers, edit) {
  const guards = triggers.map(name => db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").get(name).sql);
  for (const name of triggers) db.exec(`DROP TRIGGER ${name}`);
  edit(db);
  for (const sql of guards) db.exec(sql);
}

test('[B4-R1 production restore] self-consistent v14 archives with altered money, currency, bank snapshot or payment event conflict', async t => {
  const source = await setup(t, 14), target = await setup(t);
  const id = await order(source.app);
  await source.app.store.changeStatus(id, 1, 'mark_paid', 'Synthetic payment');
  const summary = { ...await validateDataAsync(await read(source.app), sha256), schemaVersion: 14 };
  const original = join(source.app.dir, 'original.sqlite');
  source.app.db.prepare('VACUUM INTO ?').run(original);
  await target.restore(await makeZip(source.app.dir, original, summary));
  await target.restart();
  const before = await read(target.app);
  const changes = [
    ['amount', ['locked_order_snapshot'], "UPDATE orders SET discount_cents=100,total_cents=total_cents-100,revision=900,updated_at='2027-01-01T00:00:00Z'"],
    ['currency', ['order_currency_immutable'], "UPDATE orders SET currency='TWD'"],
    ['snapshot', ['locked_payment_update'], "UPDATE order_payment_snapshots SET payload=json_set(payload,'$.accountNumber','OTHER TEST')"],
    ['history', [], "UPDATE status_history SET reason='Different synthetic reason' WHERE axis='payment'"],
  ];
  for (const [name, guards, sql] of changes) {
    const path = join(source.app.dir, name + '.sqlite');
    writeFileSync(path, readFileSync(original));
    const edited = new DatabaseSync(path);
    try { editWithTrustedSchema(edited, guards, db => db.exec(sql)); } finally { edited.close(); }
    const file = await makeZip(source.app.dir, path, summary);
    const preview = await target.preview(file); // Internally valid after staging migration.
    await assert.rejects(target.native.backup.restoreBackup(target.app.store, preview), rejected, name);
    assert.deepEqual(await read(target.app), before, name);
  }
});

test('[B4-R1 production restore] v25 ZIP with hash-valid but inconsistent ledger is rejected during inspection', async t => {
  const f = await setup(t), target = await setup(t);
  const id = await order(f.app);
  await f.app.store.changeStatus(id, 1, 'mark_paid', '');
  const before = await read(target.app);
  const summary = await validateDataAsync(await read(f.app), sha256);
  const path = join(f.app.dir, 'tampered.sqlite');
  f.app.db.prepare('VACUUM INTO ?').run(path);
  const db = new DatabaseSync(path);
  try {
    editWithTrustedSchema(db, ['financial_evidence_lock_update'], db => db.exec(
      "UPDATE financial_locks SET snapshot_hash='0000000000000000000000000000000000000000000000000000000000000000'"));
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
  await assert.rejects(target.restore(await makeZip(f.app.dir, path, summary)), { code: 'backup', message: /永久財務證據無效/ });
  assert.deepEqual(await read(target.app), before);
});

test('[B4-R1 production restore] staging, media, root-row and pre-commit failures keep paid rows, evidence, PNG and quota', async t => {
  const target = await setup(t), oldRoot = await setup(t), incoming = await setup(t);
  const kept = await order(oldRoot.app), next = await order(incoming.app);
  const retained = await savePng(oldRoot, kept), added = await savePng(incoming, next);
  await oldRoot.app.store.changeStatus(kept, 1, 'mark_paid', 'Synthetic payment');
  await incoming.app.store.changeStatus(next, 1, 'mark_paid', 'Synthetic payment');
  const candidate = await incoming.save();
  await target.restore(await oldRoot.save());
  await target.restart();
  const before = await read(target.app), generation = before.backup_state[0].media_generation;
  const rootPath = join(target.native.documents, 'ordermori', 'restored');
  assert.notEqual(generation, '');
  const image = join(rootPath, generation, retained.row.relativePath);
  const preview = await target.preview(candidate);
  const restore = () => target.native.backup.restoreBackup(target.app.store, preview);
  const unchanged = async () => {
    assert.deepEqual(await read(target.app), before);
    assert.deepEqual(readFileSync(image), png);
    assert.equal((await target.app.store.getOrder(kept)).financialState, 'locked');
  };
  for (const fault of ['migration', 'restore media write']) {
    target.native.failAt(fault);
    await assert.rejects(restore(), { code: 'backup' });
    await unchanged();
    target.native.failAt(undefined);
  }
  for (const point of ['root', 'commit']) {
    const adapter = target.app.adapter;
    let injected = false;
    target.app.store = newStore({ ...adapter,
      async run(sql, params) {
        const result = await adapter.run(sql, params);
        if (point === 'root' && sql.startsWith('INSERT INTO backup_state')) { injected = true; throw Error('Synthetic root write failure'); }
        return result;
      },
      async exec(sql) {
        if (point === 'commit' && sql === 'COMMIT') {
          assert.equal((await adapter.all('SELECT * FROM financial_locks')).length, 2);
          injected = true; throw Error('Synthetic pre-commit failure');
        }
        return adapter.exec(sql);
      },
    });
    await assert.rejects(restore(), { code: 'backup' });
    assert.equal(injected, true);
    await unchanged();
    await target.restart();
    await unchanged();
  }
  await restore();
  await target.restart();
  const after = await read(target.app);
  assert.equal(after.financial_locks.length, 2);
  assert.deepEqual(readFileSync(join(rootPath, after.backup_state[0].media_generation, added.row.relativePath)), png);
});

for (const currency of ['HKD','CNY','TWD','JPY','KRW']) {
  test(`[A1] ${currency} management keeps link consent, notice, customer copies and financial evidence unchanged`,async t => {
    const f=await setup(t), s=f.app.store;
    const { shopId }=await s.getShopArrivalSettings();
    await s.saveShopArrivalSettings(shopId,0,true);
    const id=await currencyOrder(f,currency,true), target={orderId:id,orderRevision:1,settingsRevision:1};
    const state=await s.getOrderArrivals(id), item=state.items[0].id;
    assert.equal(state.total,1); // quantity two
    assert.equal(state.pending,1);
    const customerOutput=async()=>{
      const output=[noticeSourceKey(await s.getPaymentRequest(id))];
      for (const kind of ['message','link']) await s.copyPaymentRequest(id,kind,async text=>{output.push(text);return true;});
      return output;
    };
    const before=await customerOutput();
    await s.saveOrderInternalNote(id,1,0,'PRIVATE_ONLY_🚫');
    const result=await s.setItemArrivalStatus(target,item,1,'out_of_stock');
    assert.equal(result.arrived,0);
    assert.equal(result.out_of_stock,1);
    assert.deepEqual(await customerOutput(),before);
    assert.equal(JSON.stringify(await s.getNoticeContext(id)).includes('PRIVATE_ONLY'),false);
    await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
    const frozen=await read(f.app);
    await s.setItemArrivalStatus({...target,orderRevision:2},item,2,'arrived');
    await s.saveOrderInternalNote(id,2,1,'second private note');
    const after=await read(f.app);
    for (const table of Object.keys(frozen)) {
      if (!['order_item_arrivals','order_internal_notes'].includes(table)) assert.deepEqual(after[table],frozen[table],table);
    }
  });
}

test('[A1] Manifest v1 production ZIP restores disabled tracking, notes, PNG and locked evidence',async t=>{
  const f=await setup(t), fresh=await setup(t), s=f.app.store;
  const {shopId}=await s.getShopArrivalSettings();
  await s.saveShopArrivalSettings(shopId,0,true);
  const id=await order(f.app,{count:2}), {row,path}=await savePng(f,id);
  const item=(await s.getOrderArrivals(id)).items[0].id;
  await s.saveOrderInternalNote(id,1,0,'private');
  await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},item,1,'arrived');
  assert.equal(hash(readFileSync(path)),row.sha256);
  assert.equal(hash(noticeSourceKey(await s.getPaymentRequest(id))),row.dataHash);
  await s.changeStatus(id,1,'mark_paid','');
  await s.saveShopArrivalSettings(shopId,1,false);
  const zip=await f.save();
  const manifest=JSON.parse(Buffer.from(unzipSync(readFileSync(zip))['manifest.json']).toString());
  assert.equal(manifest.version,1);
  assert.equal(manifest.schemaVersion,25);
  await fresh.restore(zip);
  await fresh.restart();
  const expected=await read(f.app), actual=await read(fresh.app);
  for (const table of ['order_item_arrivals','order_internal_notes','shop_arrival_settings','notice_files','financial_locks','financial_lock_events'])
    assert.deepEqual(actual[table],expected[table],table);
  assert.equal((await fresh.app.store.getOrderInternalNote(id)).content,'private');
  assert.equal((await fresh.app.store.getShopArrivalSettings()).enabled,false);
});

test('[A3] v15 preview shows each deletion, cancellation and missing approval keep all local data',async t=>{
  const legacy=await setup(t,15), f=await setup(t);
  const id=await order(legacy.app,{count:2}), path=join(legacy.app.dir,'old.sqlite');
  legacy.app.db.prepare('VACUUM INTO ?').run(path);
  const zip=await makeZip(legacy.app.dir,path,{...await validateDataAsync(await read(legacy.app),sha256),schemaVersion:15});
  await f.restore(zip);
  await f.restart();
  const s=f.app.store, backup=f.native.backup;
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  await s.startOrderArrivalTracking({orderId:id,orderRevision:1,settingsRevision:1});
  await s.saveOrderInternalNote(id,1,0,'private');
  const before=await read(f.app), preview=await f.preview(zip);
  assert.deepEqual(preview.impact,{arrivals:{removed:2,replaced:0},notes:{removed:1,replaced:0},settings:{removed:1,replaced:0},total:4});
  await backup.releaseBackup(preview);
  await assert.rejects(backup.restoreBackup(s,preview,true),/預覽已失效/);
  assert.deepEqual(await read(f.app),before);
  await assert.rejects(backup.restoreBackup(s,await f.preview(zip)),/請先確認/);
  assert.deepEqual(await read(f.app),before);
  await backup.restoreBackup(s,await f.preview(zip),true);
  await f.restart();
  const after=await read(f.app);
  for(const table of ['order_internal_notes','order_item_arrivals','shop_arrival_settings']) assert.deepEqual(after[table],[]);
  assert.equal(after.order_items.length,2);
});

test('[A3] same IDs and timestamps detect replacements and reject changed content even at identical revisions and counts',async t=>{
  const f=await setup(t),s=f.app.store;
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  const id=await order(f.app), item=(await s.getOrderArrivals(id)).items[0];
  await s.saveOrderInternalNote(id,1,0,'first');
  const zip=await f.save();
  await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},item.id,1,'out_of_stock');
  await s.saveShopArrivalSettings('synthetic-shop',1,false);
  f.app.db.prepare('UPDATE order_internal_notes SET content=?').run('second');
  const preview=await f.preview(zip);
  assert.deepEqual(preview.impact,{arrivals:{removed:0,replaced:1},notes:{removed:0,replaced:1},settings:{removed:0,replaced:1},total:3});
  f.app.db.prepare('UPDATE order_internal_notes SET content=?').run('third');
  const before=await read(f.app);
  await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/重新選擇備份/);
  assert.deepEqual(await read(f.app),before);
  await f.native.backup.restoreBackup(s,await f.preview(zip),true);
  await f.restart();
  assert.equal((await f.app.store.getOrderInternalNote(id)).content,'first');
  assert.equal((await f.app.store.getOrderArrivals(id)).pending,1);
});

test('[A3] empty impact preview also expires if local data or selected archive changes',async t=>{
  const f=await setup(t),s=f.app.store,id=await order(f.app),zip=await f.save();
  const preview=await f.preview(zip);
  assert.equal(preview.impact.total,0);
  await s.saveOrderInternalNote(id,1,0,'added later');
  const before=await read(f.app);
  await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/重新選擇備份/);
  const folders=new Set(readdirSync(f.native.work)), fresh=await f.preview(zip);
  const folder=readdirSync(f.native.work).find(name=>!folders.has(name));
  writeFileSync(join(f.native.work,folder,'input.ordermori'),'changed');
  await assert.rejects(f.native.backup.restoreBackup(s,fresh,true),/重新選擇備份/);
  assert.deepEqual(await read(f.app),before);
});

test('[A3] destructive approval cannot bypass a financial conflict, even after preview',async t=>{
  const f=await setup(t),s=f.app.store,id=await order(f.app),zip=await f.save();
  await s.saveOrderInternalNote(id,1,0,'local');
  const preview=await f.preview(zip);
  assert.equal(preview.impact.total,1);
  await s.changeStatus(id,1,'mark_paid','');
  const before=await read(f.app);
  for(const choice of [preview,await f.preview(zip)])
    await assert.rejects(f.native.backup.restoreBackup(s,choice,true),rejected);
  assert.deepEqual(await read(f.app),before);
});

test('[131] ZIP round trip preserves removal, warns before changing visibility and rejects stale approval',async t=>{
  const f=await setup(t),s=f.app.store,id=await order(f.app);
  await s.changeStatus(id,1,'cancel','test');
  const visible=await f.save();
  await s.manageCancelledOrder(id,2,'remove');
  const hidden=await f.save(), before=await read(f.app);
  const preview=await f.preview(visible);
  assert.equal(preview.impact.cancellations,1);
  await assert.rejects(f.native.backup.restoreBackup(s,preview),/請先確認/);
  assert.deepEqual(await read(f.app),before);
  await order(f.app);
  const evidence=(await read(f.app)).quota_events;
  assert.equal(evidence.length,2);
  await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/重新選擇備份/);
  await f.native.backup.restoreBackup(s,await f.preview(visible),true);
  await f.restart();
  assert.equal((await f.app.store.getOrder(id)).order.order_status,'cancelled');
  const next=await f.preview(hidden);
  assert.equal(next.impact.cancellations,1);
  await f.native.backup.restoreBackup(f.app.store,next,true);
  await f.restart();
  await assert.rejects(f.app.store.getOrder(id),{code:'missing'});
  assert.equal((await read(f.app)).status_history.at(-1).to_value,'removed');
  assert.deepEqual((await read(f.app)).quota_events,evidence);
});

test('[131] confirmed removal backup cannot conceal a later payment after restoration',async t=>{
  const f=await setup(t),s=f.app.store,id=await order(f.app);
  await s.changeStatus(id,1,'cancel','');
  const visible=await f.save();
  await s.manageCancelledOrder(id,2,'remove');
  const hidden=await f.save();
  await f.native.backup.restoreBackup(s,await f.preview(visible),true);
  await f.restart();
  await f.app.store.manageCancelledOrder(id,2,'restore');
  await f.app.store.changeStatus(id,3,'mark_paid','');
  const before=await read(f.app);
  await assert.rejects(f.native.backup.restoreBackup(f.app.store,await f.preview(hidden),true),rejected);
  assert.deepEqual(await read(f.app),before);
});

test('[140] production ZIP preserves linked order, customer profile and active draft, warns before older replacement',async t=>{
  const f=await setup(t),s=f.app.store,empty=await f.save();
  const customer=await s.saveCustomer({name:'Buyer',contact:'contact',note:'private'});
  const first=await s.openCurrencyDraft();
  const value=currencyOrderInput({...first.input,buyer:'Snapshot',items:[{id:'a',name:'Item',price:'2',quantity:'1'}]},'HKD');
  const id=await s.createCurrencyOrder(first.requestId,value,{customerId:customer.id});
  const second=await s.openCurrencyDraft();
  await s.saveCurrencyDraft(second.requestId,1,{...value,customerId:customer.id},0);
  const zip=await f.save(),preview=await f.preview(empty);
  assert.equal(preview.impact.customers,1);
  await assert.rejects(f.native.backup.restoreBackup(s,preview),/請先確認/);
  const target=await setup(t);
  await target.restore(zip);
  await target.restart();
  const result=await target.app.store.getCustomer(customer.id);
  assert.deepEqual(result.customer,customer);
  assert.equal(result.orders[0].id,id);
  assert.equal(result.orders[0].buyer_identifier,'Snapshot');
  assert.deepEqual((await target.app.store.openCurrencyDraft()).customer,customer);
  await target.app.store.saveCustomer({...customer,name:'Later'},customer);
  const change=await target.preview(zip);
  assert.equal(change.impact.customers,1);
  await target.app.store.saveCustomer({...customer,name:'Newer'},{id:customer.id,revision:2});
  await assert.rejects(target.native.backup.restoreBackup(target.app.store,change,true),/重新選擇備份/);
});

test('[140 A2] native ZIP refuses omissions and divergent prepayment histories even with approval, allows verified extensions',async t=>{
  const f=await setup(t),s=f.app.store,c=await s.saveCustomer({name:'Buyer'});
  const empty=await f.save();
  const input={customerId:c.id,shopId:c.shop_id,customerRevision:1,currency:'CNY',revision:0,
    kind:'deposit',requestId:randomUUID(),amount:'15.01',date:'2026-10-01',note:'initial'};
  await s.recordPrepayment(input);
  const deposit=await f.save();
  const refund={...input,kind:'refund',requestId:randomUUID(),revision:1};
  await s.recordPrepayment(refund);
  const full=await f.save(),before=await read(f.app);
  const target=await setup(t);
  await target.restore(deposit);
  await target.restart();
  assert.equal((await target.app.store.getPrepayments(c.id)).accounts[1].balance,1501);
  await target.restore(full);
  await target.restart();
  assert.deepEqual((await read(target.app)).prepayment_entries,before.prepayment_entries);
  const fork=await setup(t);
  await fork.restore(deposit);
  await fork.restart();
  await fork.app.store.recordPrepayment({...refund,note:'different'});
  for(const zip of [empty,deposit,await fork.save()]){
    const preview=await f.preview(zip);
    await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/缺少本機已確認的預付款交易/);
    assert.deepEqual(await read(f.app),before);
  }
});

test('[140 A3] real ZIP cannot restore spent balance or omit a return, including with explicit approval',async t=>{
  const f=await setup(t),s=f.app.store,c=await s.saveCustomer({name:'Buyer'});
  await s.recordPrepayment({customerId:c.id,shopId:c.shop_id,customerRevision:1,currency:'HKD',revision:0,
    kind:'deposit',requestId:randomUUID(),amount:'100',date:'2026-10-01',note:''});
  const initial=await f.save();
  const d=await s.openCurrencyDraft();
  const input=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'i',name:'Item',quantity:'1',price:'100'}]},'HKD');
  const id=await s.createCurrencyOrder(d.requestId,input,{customerId:c.id,credit:{customerId:c.id,customerRevision:1,currency:'HKD',revision:1,amount:4000}});
  const applied=await f.save();
  await assert.rejects(f.native.backup.restoreBackup(s,await f.preview(initial),true),/缺少本機已確認的預付款交易/);
  await s.changeCurrencyOrderStatus(id,(await s.getCurrencyOrder(id)).order.revision,'cancel','');
  const returned=await f.save();
  await assert.rejects(f.native.backup.restoreBackup(s,await f.preview(applied),true),/缺少本機已確認的預付款交易/);
  const target=await setup(t);
  await target.restore(applied);
  await target.restart();
  assert.equal((await target.app.store.getPrepayments(c.id)).accounts[0].balance,6000);
  await target.restore(returned);
  await target.restart();
  assert.equal((await target.app.store.getPrepayments(c.id)).accounts[0].balance,10000);
  assert.equal((await target.app.store.getCurrencyOrder(id)).order.order_status,'cancelled');
});

test('[A4] ZIP cost restore preserves independent revisions and requires current overwrite approval',async t=>{
  const f=await setup(t),s=f.app.store,id=await order(f.app);
  await s.changeStatus(id,1,'mark_paid','');
  const empty=await f.save();
  const first=await s.getOrderCosts(id);
  const saved=await s.saveOrderCosts({...first,freight:0,items:first.items.map(i=>({...i,unit:1234}))});
  const recorded=await f.save();
  const preview=await f.preview(empty);
  assert.equal(preview.impact.costs,1);
  await assert.rejects(f.native.backup.restoreBackup(s,preview,false));
  assert.deepEqual(await s.getOrderCosts(id),saved);
  await s.saveOrderCosts({...saved,freight:50});
  await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/重新選擇備份/);
  const current=await f.preview(recorded);
  assert.equal(current.impact.costs,1);
  await f.native.backup.restoreBackup(s,current,true);
  await f.restart();
  assert.deepEqual(await f.app.store.getOrderCosts(id),saved);
  const target=await setup(t);
  await target.restore(recorded);
  await target.restart();
  assert.deepEqual(await target.app.store.getOrderCosts(id),saved);
});

async function businessCustomer(s) {
  return s.saveCustomer({name:'Original buyer',contact:'Private contact',note:'Private profile'});
}

async function fund(s,c,currency) {
  const input={customerId:c.id,shopId:c.shop_id,customerRevision:c.revision,currency,amount:'200',date:'2026-10-01',note:'Private deposit'};
  const originalId=randomUUID();
  await s.recordPrepayment({...input,kind:'deposit',requestId:originalId,revision:0});
  await s.recordPrepayment({...input,kind:'reversal',requestId:randomUUID(),revision:1,originalId,amount:'20'});
  await s.recordPrepayment({...input,kind:'refund',requestId:randomUUID(),revision:2,amount:'10'});
}

async function appliedOrder(s,c,currency,amount,link=false) {
  const settings=await s.getShopCurrency();
  if(settings.currency!==currency) await s.saveShopCurrency(settings.shopId,settings.revision,currency);
  const draft=await s.openCurrencyDraft();
  const input=currencyOrderInput({...draft.input,buyer:c.name,items:[{id:'line',name:'Product',quantity:'2',price:'50'}]},currency);
  const unit=10**input.minorUnitDigits;
  const credit={customerId:c.id,customerRevision:c.revision,currency,amount:amount*unit,revision:3};
  const options={customerId:c.id,credit};
  if(link) {
    const method=await s.savePaymentLinkMethod({serviceName:'Checkout',accountName:'Payee',confirmed:true},null);
    input.input.payment={...paymentLinkSnapshotOfMethod(method),paymentUrl:rawUrl};
    const review=await s.prepareCurrencyPaymentLinkReview({requestId:draft.requestId},input,credit.amount);
    options.paymentLinkConfirmationToken=(await s.confirmPaymentLinkReview(review.reviewId)).confirmationToken;
  }
  const id=await s.createCurrencyOrder(draft.requestId,input,options);
  return {id,unit};
}

test('[A5] full ZIP and restart preserve five ledgers, cost reports, settlement sources, draft, private notes, arrival, PNG and quota',async t=>{
  const f=await setup(t),target=await setup(t),s=f.app.store,c=await businessCustomer(s);
  await s.saveShopArrivalSettings(c.shop_id,0,true);
  const expected=new Map();
  let pngFile,linkId;
  for(const currency of ['HKD','CNY','TWD','JPY','KRW']) {
    await fund(s,c,currency);
    const full=currency==='CNY'||currency==='JPY';
    const {id,unit}=await appliedOrder(s,c,currency,full?100:40,currency==='HKD');
    const cost=await s.getOrderCosts(id);
    await s.saveOrderCosts({...cost,items:cost.items.map(i=>({...i,unit:20*unit})),freight:10*unit});
    if(currency==='HKD') {
      linkId=id;
      await s.saveOrderInternalNote(id,1,0,'Private order note');
      await s.saveOrderLogistics(id,1,0,{carrier:'SF',tracking:'Private tracking',address:'Private address',phone:'',recipient:''});
      const item=(await s.getOrderArrivals(id)).items[0];
      await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},item.id,1,'arrived');
      pngFile=await savePng(f,id);
      await s.changeStatus(id,1,'mark_paid','');
      await s.changeStatus(id,2,'correct_payment','mistake');
    }
    if(currency==='TWD') await s.changeCurrencyOrderStatus(id,1,'cancel','');
    if(currency==='JPY') await s.changeCurrencyOrderStatus(id,2,'refund','returned');
    if(currency==='KRW') {
      await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
      await s.changeCurrencyOrderStatus(id,2,'refund','returned');
    }
    expected.set(currency,await s.getBusinessOverview(currency,'2026-10'));
  }
  const customer=await s.saveCustomer({...c,name:'New name'},c);
  const draft=await s.openCurrencyDraft();
  await s.saveCurrencyDraft(draft.requestId,1,{...currencyOrderInput({...draft.input,buyer:'Draft'},draft.currency),customerId:c.id},0);
  const zip=await f.save(),before=await read(f.app);
  const preview=await target.preview(zip);
  assert.equal(preview.blockedReason,undefined);
  assert.deepEqual({...preview.business},{customers:1,applications:5,entries:23,costs:5,logistics:1,batches:0});
  assert.doesNotMatch(JSON.stringify(preview),/Private|Original buyer|New name|test-token/);
  const manifest=JSON.parse(Buffer.from(unzipSync(readFileSync(zip))['manifest.json']).toString());
  assert.equal(manifest.version,1);
  assert.equal(manifest.schemaVersion,25);
  assert.doesNotMatch(JSON.stringify(manifest),/Private|Original buyer|New name|test-token/);
  await target.native.backup.restoreBackup(target.app.store,preview);
  await target.restart();
  const restored=target.app.store,after=await read(target.app);
  for(const table of ['orders','order_items','order_item_arrivals','order_internal_notes','order_logistics','shop_arrival_settings','customers','order_customers',
    'prepayment_accounts','prepayment_entries','order_credit_events','order_costs','order_item_costs','order_payment_snapshots',
    'notice_files','financial_locks','financial_lock_events','quota_events','status_history','drafts']) {
    assert.deepEqual(after[table],before[table],table);
  }
  assert.deepEqual((await restored.openCurrencyDraft()).customer,customer);
  assert.equal((await restored.getCustomer(c.id)).orders.every(o=>o.buyer_identifier==='Original buyer'),true);
  const accounts=(await restored.getPrepayments(c.id)).accounts;
  for(const [code,report] of expected) {
    assert.deepEqual(await restored.getBusinessOverview(code,'2026-10'),report);
    const unit=['JPY','KRW'].includes(code)?1:100;
    assert.equal(accounts.find(a=>a.currency===code).balance,({HKD:130,CNY:70,TWD:170,JPY:170,KRW:170})[code]*unit);
  }
  const doc=await restored.getPaymentRequest(linkId);
  assert.equal(doc.payment.confirmation.totalMinor,6000);
  assert.doesNotMatch(noticeSourceKey(doc),/Private|unit_cost|freight|balance_after/);
  assert.equal(hash(noticeSourceKey({...doc,orderRevision:1})),pngFile.row.dataHash);
  const media=join(target.native.documents,'ordermori','restored',after.backup_state[0].media_generation,pngFile.row.relativePath);
  assert.deepEqual(readFileSync(media),png);
  await assert.rejects(restored.handoffNoticeFile(pngFile.row,()=>assert.fail('stale PNG'),()=>true));
  await restored.changeStatus(linkId,3,'cancel','');
  assert.equal((await restored.getPrepayments(c.id)).accounts[0].balance,17000);
  await assert.rejects(restored.changeStatus(linkId,4,'cancel',''));
  const blocked=await target.preview(zip);
  assert.match(blocked.blockedReason,/缺少本機已確認的預付款交易/);
  await assert.rejects(target.native.backup.restoreBackup(restored,blocked,true),/缺少本機已確認的預付款交易/);
  assert.equal((await restored.getPrepayments(c.id)).accounts[0].balance,17000);
});

for(const version of [17,18,19,20]) test('[A5] v'+version+' ZIP upgrades only staging, preserves applicable data and cannot rewind later deposits',async t=>{
  const f=await setup(t,version),s=f.app.store,target=await setup(t);
  const c=version>=18?await businessCustomer(s):null;
  if(version>=19) await fund(s,c,'HKD');
  if(version===20) await appliedOrder(s,c,'HKD',100);
  else await order(f.app);
  const snapshot=join(f.app.dir,'before.sqlite');
  f.app.db.prepare('VACUUM INTO ?').run(snapshot);
  const before=await read(f.app);
  const zip=await makeZip(f.app.dir,snapshot,{...await validateDataAsync(before,sha256),schemaVersion:version});
  const original=hash(readFileSync(zip));
  await target.restore(zip);
  await target.restart();
  const after=await read(target.app);
  for(const table of ['customers','orders','order_customers','prepayment_accounts','prepayment_entries','order_credit_events','financial_locks','order_costs'])
    assert.deepEqual(after[table],before[table],table);
  assert.equal(after.order_costs.length,0);
  const store=target.app.store;
  await fund(store,c??await businessCustomer(store),'CNY');
  const local=await read(target.app),preview=await target.preview(zip);
  assert.match(preview.blockedReason,/缺少本機已確認的預付款交易/);
  await assert.rejects(target.native.backup.restoreBackup(store,preview,true),/缺少本機已確認的預付款交易/);
  assert.deepEqual(await read(target.app),local);
  assert.equal(hash(readFileSync(zip)),original);
});

test('[A5] ZIP with valid digest but missing settlement creation evidence or cancellation event fails inspection',async t=>{
  const f=await setup(t),s=f.app.store,c=await businessCustomer(s),target=await setup(t);
  await fund(s,c,'HKD');
  const {id}=await appliedOrder(s,c,'HKD',40);
  await s.changeStatus(id,1,'cancel','');
  const summary=await validateDataAsync(await read(f.app),sha256);
  const before=await read(target.app);
  for(const sql of ["DELETE FROM status_history WHERE to_value='cancelled'","UPDATE status_history SET recorded_at='2026-10-05T00:00:00Z' WHERE from_value='draft'"]) {
    const snapshot=join(f.app.dir,randomUUID()+'.sqlite');
    f.app.db.prepare('VACUUM INTO ?').run(snapshot);
    const raw=new DatabaseSync(snapshot);
    try {raw.exec(sql);} finally {raw.close();}
    const archive=await makeZip(f.app.dir,snapshot,summary);
    await assert.rejects(target.preview(archive),/預付款帳戶或交易歸屬無效/);
    assert.deepEqual(await read(target.app),before);
  }
});

test('[A5] restore interrupt after inserting returned credit and costs rolls back balances, locks, quota and guards',async t=>{
  const f=await setup(t),s=f.app.store,c=await businessCustomer(s);
  await fund(s,c,'HKD');
  const {id}=await appliedOrder(s,c,'HKD',100);
  const first=await s.getOrderCosts(id);
  const saved=await s.saveOrderCosts({...first,freight:0,items:first.items.map(i=>({...i,unit:1200}))});
  const target=await setup(t);
  await target.restore(await f.save());
  await target.restart();
  await s.changeStatus(id,2,'refund','full return');
  await s.saveOrderCosts({...saved,orderRevision:3,freight:300});
  const zip=await f.save(),preview=await target.preview(zip);
  assert.equal(preview.blockedReason,undefined);
  assert.equal(preview.impact.costs,1);
  const before=await read(target.app),adapter=target.app.adapter;
  let hit=false;
  const interrupted=newStore({...adapter,async run(sql,params){
    const result=await adapter.run(sql,params);
    if(sql.startsWith('INSERT INTO order_item_costs')) {hit=true;throw Error('cost write interrupted');}
    return result;
  }});
  await assert.rejects(target.native.backup.restoreBackup(interrupted,preview,true),{code:'backup'});
  assert.equal(hit,true);
  assert.deepEqual(await read(target.app),before);
  assert.throws(()=>target.app.db.exec('DELETE FROM order_credit_events'),/immutable credit/);
  assert.throws(()=>target.app.db.exec('DELETE FROM prepayment_entries'),/immutable prepayment/);
  assert.throws(()=>target.app.db.exec('DELETE FROM financial_locks'),/permanent/);
  await target.native.backup.restoreBackup(target.app.store,preview,true);
  await target.restart();
  const after=await read(target.app);
  assert.equal(after.prepayment_accounts[0].balance,17000);
  assert.equal(after.order_costs[0].freight,300);
  assert.equal(after.order_credit_events.length,2);
  assert.equal(after.financial_lock_events.length,2);
  assert.equal(after.quota_events.length,1);
});

test('[A5] valid preview cannot restore after a new local posting even with overwrite approval',async t=>{
  const f=await setup(t),s=f.app.store,c=await businessCustomer(s);
  await fund(s,c,'JPY');
  const preview=await f.preview(await f.save());
  assert.equal(preview.blockedReason,undefined);
  await appliedOrder(s,c,'JPY',40);
  const before=await read(f.app);
  await assert.rejects(f.native.backup.restoreBackup(s,preview,true),/缺少本機已確認的預付款交易/);
  assert.deepEqual(await read(f.app),before);
});

test('[A5] omitted paid order retains identity and cannot acquire a retroactive prepayment on a later restore',async t=>{
  const f=await setup(t),s=f.app.store,c=await businessCustomer(s);
  await fund(s,c,'HKD');
  const d=await s.openCurrencyDraft();
  const original=await f.save(),fork=await setup(t);
  await fork.restore(original);
  await fork.restart();
  // Restoring retains the real current quota month. Advance the synthetic
  // clock for this branch as well rather than backdating another creation.
  const now=new Date(Math.max(Date.now(),Date.parse(DATE))).toISOString();
  fork.app.store=new OrderStore(fork.app.adapter,randomUUID,()=>now);
  const {id}=await appliedOrder(fork.app.store,c,'HKD',40);
  const input=currencyOrderInput({...d.input,buyer:c.name,items:[{id:'line',name:'Product',quantity:'2',price:'50'}]},'HKD');
  const ordinary=await s.createCurrencyOrder(d.requestId,input,{customerId:c.id});
  assert.notEqual(ordinary,id);
  await s.changeStatus(ordinary,1,'mark_paid','');
  const earlier=await f.preview(original);
  assert.equal(earlier.impact.customers,1);
  await f.native.backup.restoreBackup(s,earlier,true);
  await f.restart();
  const before=await read(f.app);
  assert.equal(before.orders.length,0);
  assert.equal(before.financial_locks.length,1);
  const preview=await f.preview(await fork.save());
  assert.match(preview.blockedReason,/付款或退款資料存在衝突/);
  await assert.rejects(f.native.backup.restoreBackup(f.app.store,preview,true),rejected);
  assert.deepEqual(await read(f.app),before);
});
