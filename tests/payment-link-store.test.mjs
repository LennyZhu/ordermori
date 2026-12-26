import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { draftFromEditor, editorFromDraft } from '../src/ui/paymentLinkEditor.ts';
import { buildPaymentMessage } from '../src/domain/paymentMessage.ts';
import { assertLegacyValues } from './helpers/v13-legacy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { OrderStore } from '../src/data/store.ts';
import { blankInput, financialProtectionMessage } from '../src/domain/model.ts';
import { paypalSelection, validatePaypalUrl, paymentLinkSnapshotOfMethod, buildPaymentLinkConfirmation } from '../src/domain/paymentLink.ts';
import { linkDraftSelection } from '../src/data/paymentLinkData.ts';
import { PAYMENT_LINK_MIGRATION } from '../src/data/paymentLinkMigration.ts';
import { PAYMENT_KINDS } from '../src/domain/payment.ts';
import { BASE_TABLES as TABLES, checkSchema, migrateInspected, readBackupData, validateData, validateDataAsync, replaceData } from '../src/backup/data.ts';
import { writeArchive, inspectArchive, copyEntry } from '../src/backup/archive.ts';
import { parseManifest, verifySummary } from '../src/backup/manifest.ts';
import { fixture as legacyFixture, order as legacyOrder, port, DATE } from './helpers/notice-bilingual.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const sha256 = async value => hash(value);
const reference = async () => { const db = new DatabaseSync(':memory:'); return { db: port(db), close: async () => db.close() }; };
const source = bytes => ({ size: bytes.length, read: async (offset, size) => new Uint8Array(bytes.subarray(offset, offset + size)) });
const input = payment => ({ ...blankInput('synthetic-item'), buyer: 'Synthetic buyer', items: [{ id: 'synthetic-item', name: 'Synthetic item', price: '12.34', quantity: '2' }], payment });
const url = 'https://checkout.example.invalid:8443/pay?sig=synthetic+%2B%25&n=1&n=2#synthetic-token';
const dataRows = db => Object.fromEntries(TABLES.map(table => [table, db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
const schema = db => db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY name').all();
async function fixture(version = 13, disk = false) {
  const dir = disk ? mkdtempSync(join(tmpdir(), 'ordermori-a2-')) : null;
  const f = await legacyFixture(version, false, dir ? join(dir, 'live.sqlite') : ':memory:');
  f.clock = 0; f.digestHook = null;
  f.runtime = { nonce: randomUUID, nowMs: () => f.clock, sha256: async text => { await f.digestHook?.(text); return sha256(text); } };
  f.store = new OrderStore(f.adapter, f.newId, () => DATE, async () => 'available', undefined, f.runtime);
  f.dir = dir; f.close = () => { f.db.close(); if (dir) rmSync(dir, { recursive: true, force: true }); };
  return f;
}
async function service(f) { return f.store.savePaymentLinkMethod({ serviceName: 'Synthetic checkout 合成', accountName: '', confirmed: true }, null); }
async function draftSelection(f) {
  const method = await service(f), draft = await f.store.openDataDraft();
  return { method, draft, payment: { ...paymentLinkSnapshotOfMethod(method), paymentUrl: url } };
}
async function authorize(f, target, value) {
  const review = await f.store.preparePaymentLinkReview(target, value);
  assert.equal(review.totalMinor, 2468); assert.equal(review.displayHost, 'checkout.example.invalid:8443');
  const confirmed = await f.store.confirmPaymentLinkReview(review.reviewId);
  return { paymentLinkConfirmationToken: confirmed.confirmationToken };
}
async function create(f, confirmed = true) {
  const selection = await draftSelection(f), value = input(selection.payment);
  const options = confirmed ? await authorize(f, { requestId: selection.draft.requestId }, value) : {};
  const id = await f.store.createOrder(selection.draft.requestId, value, options);
  return { ...selection, value, options, id };
}

test('[SQLite] empty initialization installs v12, all constraints, indexes and default guards', async () => {
  const f = await fixture();
  try {
    await f.store.initialize();
    assert.equal(await checkSchema(f.adapter, reference), 22);
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(f.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    const names = schema(f.db).filter(row => row.type === 'trigger').map(row => row.name);
    for (const name of ['locked_payment_insert','locked_payment_update','locked_payment_delete','payment_asset_immutable',
      'payment_link_default_insert','payment_link_default_update','payment_link_default_method','financial_lock_permanent']) assert.ok(names.includes(name));
    assert.equal(schema(f.db).filter(row => row.type === 'index' && ['payment_assets','payment_methods','shop_payment_defaults','order_payment_snapshots'].includes(row.tbl_name)).length, 8);
  } finally { f.close(); }
});
for (const version of [10, 11]) {
  test(`[SQLite] real v${version} -> v12 preserves every historical row, V1 bytes, defaults and event order`, async () => {
    const f = await fixture(version);
    try {
      const id = await legacyOrder(f); await f.store.setDefaultPaymentMethod((await f.store.getPaymentSettings()).methods[0].methodId);
      await f.store.changeStatus(id, 1, 'mark_paid', 'Synthetic paid');
      await f.store.changeStatus(id, 2, 'correct_payment', 'Synthetic correction');
      const before = dataRows(f.db), assetSchema = schema(f.db).filter(row => row.tbl_name === 'payment_assets');
      await f.store.initialize(); await f.store.initialize();
      assert.equal(await checkSchema(f.adapter, reference), 22);
      assertLegacyValues(dataRows(f.db), before);
      if (version === 11) assert.deepEqual(schema(f.db).filter(row => row.tbl_name === 'payment_assets'), assetSchema);
      const detail = await f.store.getOrder(id);
      assert.equal(detail.financialState, 'locked'); assert.equal(detail.order.payment_status, 'unpaid');
      f.db.exec('PRAGMA query_only=OFF');
      await assert.rejects(f.store.updateOrder(id, detail.order.revision, input()), { code: 'locked' });
    } finally { f.close(); }
  });
  test(`[SQLite] v${version} migration failure after rebuild rolls back rows, schema, version and temp objects`, async () => {
    const f = await fixture(version);
    try {
      await legacyOrder(f);
      const before = dataRows(f.db), beforeSchema = schema(f.db);
      const broken = { ...f.adapter, exec: async sql => { await f.adapter.exec(sql); if (sql.includes('CREATE TEMP TABLE v12_payment_methods')) throw Error('synthetic migration failure'); } };
      await assert.rejects(new OrderStore(broken, f.newId, () => DATE).initialize(), /synthetic migration failure/);
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version, version);
      assertLegacyValues(dataRows(f.db), before); assert.deepEqual(schema(f.db), beforeSchema);
      assert.deepEqual(f.db.prepare('SELECT name FROM sqlite_temp_schema').all(), []);
    } finally { f.close(); }
  });
}
test('[SQLite] anomalous missing-lock history stays readable after upgrade and every guarded Store operation rejects it', async () => {
  const f = await fixture(11);
  try {
    const id = await legacyOrder(f), row = (await f.store.getOrder(id)).order;
    for (const [from, to] of [['unpaid','paid'],['paid','unpaid']]) f.db.prepare("INSERT INTO status_history VALUES(?,?,?,'payment',?,?,?,?)")
      .run(randomUUID(), id, row.shop_id, from, to, 'Synthetic legacy evidence', DATE);
    const before = dataRows(f.db); await f.store.initialize();
    assertLegacyValues(dataRows(f.db), before);
    const detail = await f.store.getOrder(id); assert.equal(detail.financialState, 'inconsistent');
    await assert.rejects(f.store.updateOrder(id, 1, input()), { code: 'locked', message: financialProtectionMessage });
    await assert.rejects(f.store.changeStatus(id, 1, 'mark_paid', ''), { code: 'locked' });
  } finally { f.close(); }
});
for (const marker of ['DROP TABLE main.payment_methods;', 'INSERT INTO payment_methods SELECT * FROM temp.v12_payment_methods;', 'INSERT INTO order_payment_snapshots SELECT * FROM temp.v12_order_payment_snapshots;']) {
  test(`[SQLite] partial v12 failure at ${marker} restores schema and historical values`, async () => {
    const f=await fixture(11);try{
      await legacyOrder(f);const before=dataRows(f.db),beforeSchema=schema(f.db);
      const broken={...f.adapter,exec:async sql=>{
        if(sql.includes('CREATE TEMP TABLE v12_payment_methods')){
          const end=sql.indexOf(marker)+marker.length;await f.adapter.exec(sql.slice(0,end));throw Error('synthetic partial migration');
        }
        await f.adapter.exec(sql);
      }};
      await assert.rejects(new OrderStore(broken,f.newId,()=>DATE).initialize(),/synthetic partial migration/);
      assert.deepEqual(dataRows(f.db),before);assert.deepEqual(schema(f.db),beforeSchema);
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,11);
      assert.deepEqual(f.db.prepare('SELECT name FROM sqlite_temp_schema').all(),[]);
    }finally{f.close();}
  });
}
test('[SQLite] locked order without a snapshot rejects direct SQL insertion of a link snapshot',async()=>{
  const f=await fixture();try{
    const method=await service(f),draft=await f.store.openDraft(),id=await f.store.createOrder(draft.requestId,input());
    await f.store.changeStatus(id,1,'mark_paid','');
    assert.throws(()=>f.db.prepare('INSERT INTO order_payment_snapshots VALUES(?,?,?,?,NULL)').run(id,method.shopId,'payment_link',JSON.stringify(paymentLinkSnapshotOfMethod(method))),/snapshot is locked/);
    assert.equal(f.db.prepare('SELECT count(*) n FROM order_payment_snapshots').get().n,0);
  }finally{f.close();}
});
test('[SQLite] review ignores client totals and only an explicit fresh review can confirm a replacement URL',async()=>{
  const f=await fixture();try{
    const saved=await create(f),value=input({...saved.payment,paymentUrl:url+'&replaced=1'});
    await assert.rejects(f.store.preparePaymentLinkReview({orderId:saved.id,revision:1},{...value,totalMinor:1,currency:'JPY',minorUnitDigits:0}),{code:'currency_data'});
    const opts=await authorize(f,{orderId:saved.id,revision:1},{...value,totalMinor:1});
    await f.store.updateOrder(saved.id,1,value,opts);
    const after=await f.store.getStoredOrder(saved.id);
    assert.equal(after.payment.confirmation.totalMinor,2468);assert.equal(after.payment.confirmation.currency,'HKD');
    assert.equal(after.payment.paymentUrl,value.payment.paymentUrl);
    await f.store.updateOrder(saved.id,2,{...value,payment:{...value.payment,paymentUrl:url+'&pending=2'}});
    assert.equal((await f.store.getStoredOrder(saved.id)).payment.confirmed,false);
  }finally{f.close();}
});
test('[SQLite] repository is unique, scoped, revisioned, exact and invisible to legacy settings', async () => {
  const f = await fixture();
  try {
    const method = await service(f);
    assert.deepEqual(await f.store.getPaymentLinkMethod(), method);
    assert.deepEqual((await f.store.getPaymentSettings()).methods, []);
    await assert.rejects(f.store.savePaymentLinkMethod({ serviceName: 'Other', accountName: '', confirmed: true }, null));
    await assert.rejects(f.store.savePaymentLinkMethod({ serviceName: 'Other', accountName: '', confirmed: true, paymentUrl: url }, 1));
    await assert.rejects(f.store.savePaymentLinkMethod({ serviceName: 'Other', accountName: '', confirmed: 'true' }, 1));
    const changed = await f.store.savePaymentLinkMethod({ serviceName: 'Other', accountName: 'Payee', confirmed: true }, 1);
    assert.equal(changed.confirmed, false); assert.equal(changed.confirmedAt, null); assert.equal(changed.revision, 2);
    assert.equal(f.db.prepare("SELECT count(*) n FROM payment_methods WHERE kind='payment_link'").get().n, 1);
    f.db.prepare('INSERT INTO shops(id,name,description,updated_at) VALUES(?,?,?,?)').run('other-shop','Synthetic other','',DATE);
    f.db.prepare('UPDATE app_state SET active_shop_id=?').run('other-shop');
    assert.equal(await f.store.getPaymentLinkMethod(), null);
    await assert.rejects(f.store.preparePaymentLinkReview({ requestId: 'wrong' }, input(paymentLinkSnapshotOfMethod(method))));
    const other = await service(f); assert.notEqual(other.methodId, method.methodId); assert.equal(other.shopId, 'other-shop');
  } finally { f.close(); }
});
test('[SQLite] default insert/update, method type changes, cross-shop defaults and image associations are blocked', async () => {
  const f = await fixture();
  try {
    const method = await service(f);
    await assert.rejects(f.store.setDefaultPaymentMethod(method.methodId));
    assert.throws(() => f.db.prepare('INSERT INTO shop_payment_defaults VALUES(?,?)').run(method.shopId, method.methodId), /cannot be default/);
    await f.store.savePaymentMethod('bank', { fpsType:'id',fpsValue:'',bankName:'Synthetic bank',accountName:'Synthetic',accountNumber:'001',qrAssetId:null,confirmed:true });
    const bank = (await f.store.getPaymentSettings()).methods[0]; await f.store.setDefaultPaymentMethod(bank.methodId);
    assert.throws(() => f.db.prepare('UPDATE shop_payment_defaults SET method_id=?').run(method.methodId), /cannot be default/);
    assert.throws(() => f.db.prepare("UPDATE payment_methods SET kind='payment_link',payload=? WHERE id=?").run(JSON.stringify(method), bank.methodId), /cannot be default/);
    f.db.prepare('INSERT INTO shops(id,name,description,updated_at) VALUES(?,?,?,?)').run('other-shop','Synthetic other','',DATE);
    assert.throws(() => f.db.prepare('INSERT INTO shop_payment_defaults VALUES(?,?)').run('other-shop',bank.methodId), /FOREIGN KEY/);
    assert.throws(() => f.db.prepare('UPDATE payment_methods SET qr_asset_id=? WHERE id=?').run('image',method.methodId), /CHECK/);
    assert.throws(() => f.db.prepare('UPDATE payment_methods SET payload=? WHERE id=?').run(JSON.stringify({ ...method, paymentUrl: url }),method.methodId), /CHECK/);
  } finally { f.close(); }
});
test('[SQLite] pending and confirmed links save through existing order transactions; forged consent never does', async () => {
  const f = await fixture();
  try {
    const { draft, payment } = await draftSelection(f), value = input(payment);
    const proof = await buildPaymentLinkConfirmation({ ...payment, requestId:draft.requestId,totalMinor:2468,currency:'HKD',minorUnitDigits:2 }, sha256);
    await assert.rejects(f.store.createOrder(draft.requestId, { ...value, payment:{ ...payment, confirmed:true, confirmedAt:DATE,confirmation:proof } }));
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n, 0);
    const id = await f.store.createOrder(draft.requestId, value);
    assert.equal((await f.store.getStoredOrder(id)).payment.confirmed, false);
    const opts = await authorize(f, { orderId:id, revision:1 }, value);
    await f.store.updateOrder(id, 1, value, opts);
    const saved = await f.store.getStoredOrder(id); assert.equal(saved.payment.confirmed,true); assert.equal(saved.payment.paymentUrl,url);
    await assert.rejects(f.store.updateOrder(id, 2, value, opts)); // consumed
    assert.equal((await f.store.getStoredOrder(id)).order.revision, 2);
  } finally { f.close(); }
});
for (const field of ['amount','url','request','shop','methodRevision','expired','reopen','unconfirmedReview']) {
  test(`[SQLite] confirmation session rejects ${field} mismatch without creating orders or consuming quota`, async () => {
    const f = await fixture();
    try {
      const { draft, payment, method } = await draftSelection(f); let value = input(payment);
      const review = await f.store.preparePaymentLinkReview({ requestId:draft.requestId }, value);
      const opts = field === 'unconfirmedReview' ? { paymentLinkConfirmationToken:review.reviewId }
        : { paymentLinkConfirmationToken:(await f.store.confirmPaymentLinkReview(review.reviewId)).confirmationToken };
      if(field==='amount') value.items[0].price='12.35';
      if(field==='url') value.payment.paymentUrl+='changed';
      if(field==='request') { await f.store.discardDraft(draft.requestId); await f.store.openDataDraft(); }
      if(field==='shop') value.payment.shopId='other-shop';
      if(field==='methodRevision') await f.store.savePaymentLinkMethod({serviceName:'Changed',accountName:'',confirmed:false},method.revision);
      if(field==='expired') f.clock=600001;
      if(field==='reopen') await f.store.openDataDraft();
      await assert.rejects(f.store.createOrder(draft.requestId,value,opts));
      assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,0);
      assert.equal(f.db.prepare('SELECT count(*) n FROM quota_events').get().n,0);
    } finally { f.close(); }
  });
}
test('[SQLite] stale order revisions, cross-order token reuse and duplicate confirmation actions are rejected', async () => {
  const f=await fixture();
  try {
    const first=await create(f,false), secondDraft=await f.store.openDataDraft();
    const opts=await authorize(f,{orderId:first.id,revision:1},first.value);
    await assert.rejects(f.store.createOrder(secondDraft.requestId,first.value,opts));
    await f.store.updateOrder(first.id,1,{...first.value,note:'Changed ordinary note'});
    await assert.rejects(f.store.updateOrder(first.id,1,first.value,opts));
    await assert.rejects(f.store.updateOrder(first.id,2,first.value,opts));
    const review=await f.store.preparePaymentLinkReview({requestId:secondDraft.requestId},first.value);
    await f.store.confirmPaymentLinkReview(review.reviewId);
    await assert.rejects(f.store.confirmPaymentLinkReview(review.reviewId));
  } finally { f.close(); }
});
test('[SQLite] failed save leaves token retryable; success is consumed and repeated creation remains idempotent', async () => {
  const f=await fixture();
  try {
    const {draft,payment}=await draftSelection(f), value=input(payment), opts=await authorize(f,{requestId:draft.requestId},value);
    f.db.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON creation_ledger BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
    await assert.rejects(f.store.createOrder(draft.requestId,value,opts),{code:'payment_link_data'});
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,0);
    f.db.exec('DROP TRIGGER synthetic_failure');
    const id=await f.store.createOrder(draft.requestId,value,opts);
    assert.equal(await f.store.createOrder(draft.requestId,{...value,note:'Cannot replace'},opts),id);
    assert.equal(f.db.prepare('SELECT count(*) n FROM quota_events').get().n,1);
    const next=await f.store.openDataDraft(); await assert.rejects(f.store.createOrder(next.requestId,value,opts));
    assert.equal((await f.store.getStoredOrder(id)).order.note,'');
  } finally { f.close(); }
});
test('[SQLite] retrying an old creation request cannot consume a different draft confirmation token',async()=>{
  const f=await fixture();try{
    const first=await create(f),next=await f.store.openDataDraft(),opts=await authorize(f,{requestId:next.requestId},first.value);
    assert.equal(await f.store.createOrder(first.draft.requestId,first.value,opts),first.id);
    const id=await f.store.createOrder(next.requestId,first.value,opts);
    assert.notEqual(id,first.id);assert.equal(f.db.prepare('SELECT count(*) n FROM quota_events').get().n,2);
  }finally{f.close();}
});
test('[SQLite] input mutation during async digest cannot mix reviewed source or final committed data', async () => {
  const f=await fixture();
  try {
    const {draft,payment}=await draftSelection(f), value=input(payment);
    f.digestHook=async()=>{value.payment.paymentUrl='https://example.invalid/changed';value.items[0].price='99';};
    const opts=await authorize(f,{requestId:draft.requestId},value); f.digestHook=null;
    await assert.rejects(f.store.createOrder(draft.requestId,value,opts));
    const original=input({...payment,paymentUrl:url});
    f.digestHook=async()=>{original.payment.paymentUrl='https://example.invalid/changed-again';original.items[0].price='88';};
    const id=await f.store.createOrder(draft.requestId,original,opts);f.digestHook=null;
    const saved=await f.store.getStoredOrder(id);assert.equal(saved.payment.paymentUrl,url);assert.equal(saved.order.total_cents,2468);
  } finally { f.close(); }
});
test('[SQLite] native write errors are sanitized even when the underlying driver echoes the bound URL',async()=>{
  const f=await fixture();try{
    const {draft,payment}=await draftSelection(f);
    const broken={...f.adapter,run:async(sql,params)=>{if(sql.includes("VALUES(?,?,'payment_link'"))throw Error(url);return f.adapter.run(sql,params);}};
    const store=new OrderStore(broken,f.newId,()=>DATE,undefined,undefined,f.runtime),value=input(payment);
    const review=await store.preparePaymentLinkReview({requestId:draft.requestId},value),consent=await store.confirmPaymentLinkReview(review.reviewId);
    await assert.rejects(store.createOrder(draft.requestId,value,{paymentLinkConfirmationToken:consent.confirmationToken}),error=>error.code==='payment_link_data'&&!error.message.includes(url));
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,0);
  }finally{f.close();}
});
test('[adapter mock] production crypto adapter delegates the exact UTF-8 source to expo SHA-256',async()=>{
  const code=readFileSync(new URL('../src/data/paymentLinkCrypto.ts',import.meta.url),'utf8');
  const compiled=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const calls=[],sandbox={exports:{},performance,require:name=>{
    assert.equal(name,'expo-crypto');
    return {CryptoDigestAlgorithm:{SHA256:'SHA-256'},randomUUID,digestStringAsync:async(algorithm,text)=>{
      calls.push({algorithm,text});return createHash('sha256').update(text,'utf8').digest('hex');
    }};
  }};
  runInNewContext(compiled,sandbox);
  const text=JSON.stringify([1,'Synthetic 合成 😀',url]);
  assert.equal(await sandbox.exports.paymentLinkRuntime.sha256(text),hash(Buffer.from(text,'utf8')));
  assert.deepEqual(calls,[{algorithm:'SHA-256',text}]);
});
test('[SQLite] omitted payment plus changed total clears consent; normal updates and shop changes preserve history', async () => {
  const f=await fixture();
  try {
    const saved=await create(f), before=await f.store.getStoredOrder(saved.id);
    await f.store.savePaymentLinkMethod({serviceName:'New service',accountName:'New payee',confirmed:true},saved.method.revision);
    assert.deepEqual((await f.store.getStoredOrder(saved.id)).payment,before.payment);
    await f.store.updateOrder(saved.id,1,{...input(),note:'Only note'});
    assert.deepEqual((await f.store.getStoredOrder(saved.id)).payment,before.payment);
    const changed=input();changed.items[0].price='13';
    await f.store.updateOrder(saved.id,2,changed);
    const after=await f.store.getStoredOrder(saved.id);
    assert.equal(after.payment.confirmed,false);assert.equal(after.payment.confirmedAt,null);assert.equal(after.payment.confirmation,null);assert.equal(after.payment.paymentUrl,url);
  } finally { f.close(); }
});
for(const raw of ['', 'https://', 'http://example.invalid/pending', 'https://example.invalid/?sig=%2']) {
  test(`[SQLite] versioned draft preserves raw input ${JSON.stringify(raw)} and never serializes confirmation capability`,async()=>{
    const f=await fixture();
    try {
      const {method,draft,payment}=await draftSelection(f), value={...input(),payment:linkDraftSelection(method,raw)};
      assert.equal(await f.store.savePaymentLinkDraft(draft.requestId,1,value),true);
      const restored=await f.store.openDataDraft();assert.equal(restored.requestId,draft.requestId);assert.deepEqual(restored.input,value);
      const payload=JSON.parse(f.db.prepare('SELECT payload FROM drafts').get().payload);assert.equal(payload.version,2);
      assert.equal(Object.hasOwn(payload.input.payment,'confirmed'),false);
      if(raw) await assert.rejects(f.store.createOrder(draft.requestId,input({...payment,paymentUrl:raw})));
      else {const id=await f.store.createOrder(draft.requestId,input({...payment,paymentUrl:''}));assert.equal((await f.store.getStoredOrder(id)).payment.confirmed,false);}
    } finally {f.close();}
  });
}
test('[SQLite] draft updates invalidate old sessions, legacy drafts remain V1, and explicit discard never revives a draft',async()=>{
  const f=await fixture();try{
    const {method,draft,payment}=await draftSelection(f),opts=await authorize(f,{requestId:draft.requestId},input(payment));
    await f.store.savePaymentLinkDraft(draft.requestId,1,{...input(),payment:linkDraftSelection(method,url)});
    await assert.rejects(f.store.createOrder(draft.requestId,input(payment),opts));
    await f.store.discardDraft(draft.requestId);assert.equal(await f.store.savePaymentLinkDraft(draft.requestId,2,{...input(),payment:linkDraftSelection(method,url)}),false);
    const next=await f.store.openDraft();assert.notEqual(next.requestId,draft.requestId);assert.equal(next.input.payment,null);
    assert.equal(JSON.parse(f.db.prepare('SELECT payload FROM drafts').get().payload).version,1);
  }finally{f.close();}
});
for(const action of ['paid','corrected','refunded','cancelled','inconsistent']){
  test(`[SQLite] ${action} orders reject link replacement and direct SQL obeys permanent snapshot locks`,async()=>{
    const f=await fixture();try{
      const saved=await create(f);
      if(action==='cancelled')await f.store.changeStatus(saved.id,1,'cancel','');
      else if(action==='inconsistent')f.db.prepare("INSERT INTO status_history VALUES(?,?,?,'payment','unpaid','paid','Synthetic anomaly',?)").run(randomUUID(),saved.id,saved.method.shopId,DATE);
      else{
        await f.store.changeStatus(saved.id,1,'mark_paid','');
        if(action==='corrected')await f.store.changeStatus(saved.id,2,'correct_payment','Synthetic correction');
        if(action==='refunded')await f.store.changeStatus(saved.id,2,'refund','Synthetic refund');
      }
      const before=await f.store.getStoredOrder(saved.id);
      await assert.rejects(f.store.updateOrder(saved.id,before.order.revision,{...saved.value,payment:{...saved.payment,paymentUrl:'https://example.invalid/new'}}),{code:'locked'});
      await assert.rejects(f.store.updateOrder(saved.id,before.order.revision,{}),{code:'locked'});
      if(action!=='inconsistent'){
        assert.throws(()=>f.db.prepare('UPDATE order_payment_snapshots SET payload=payload WHERE order_id=?').run(saved.id),/snapshot is locked/);
        assert.throws(()=>f.db.prepare('DELETE FROM order_payment_snapshots WHERE order_id=?').run(saved.id),/snapshot is locked/);
        assert.throws(()=>f.db.prepare('INSERT OR REPLACE INTO order_payment_snapshots VALUES(?,?,?,?,NULL)').run(saved.id,saved.method.shopId,'payment_link',JSON.stringify(before.payment)),/snapshot is locked/);
      }
      assert.deepEqual(await f.store.getStoredOrder(saved.id),before);
    }finally{f.close();}
  });
}
test('[SQLite] reopen preserves formal confirmation and enables V2 notice reads without accepting malformed file records',async()=>{
  const f=await fixture(12,true);try{
    const saved=await create(f),before=await f.store.getStoredOrder(saved.id);
    const reopenedDb=new DatabaseSync(join(f.dir,'live.sqlite'));
    try{
      const store=new OrderStore(port(reopenedDb),randomUUID,()=>DATE,undefined,undefined,f.runtime);await store.initialize();
      assert.deepEqual((await store.getStoredOrder(saved.id)).payment,before.payment);
      assert.deepEqual((await store.getOrder(saved.id)).payment,before.payment);
      assert.deepEqual((await store.getNoticeContext(saved.id)).detail.payment,before.payment);
      assert.equal((await store.getPaymentRequest(saved.id)).version,2);
      await assert.rejects(store.recordNoticeFile({orderId:saved.id},''),{code:'conflict'});
      assert.deepEqual((await store.getPaymentSettings()).methods,[]);
      assert.deepEqual(PAYMENT_KINDS,['fps','payme','alipayhk','wechat_pay_hk','bank']);
    }finally{reopenedDb.close();}
  }finally{f.close();}
});

async function pack(f, mutate = () => {}) {
  const path=join(f.dir,randomUUID()+'.sqlite');f.db.prepare('VACUUM INTO ?').run(path);
  const rawDb=new DatabaseSync(path);try{mutate(rawDb);}finally{rawDb.close();}
  const bytes=readFileSync(path),version=f.db.prepare('PRAGMA user_version').get().user_version;
  // Manifest describes the actual historical database; migration occurs only after unpack.
  const data=await readBackupData(f.adapter,sha256),summary={...await validateDataAsync(data,sha256),schemaVersion:version};
  const files=[{path:'data.sqlite',size:bytes.length,sha256:hash(bytes)}];
  const manifest=Buffer.from(JSON.stringify({format:'OrderMori',version:1,createdAt:DATE,schemaVersion:version,summary,files}));
  const chunks=[];await writeArchive([{path:'manifest.json',source:source(manifest)},{path:'data.sqlite',source:source(bytes)}],{write:async b=>{chunks.push(Buffer.from(b));}});
  return Buffer.concat(chunks);
}
async function inspectZip(bytes, folder, digest=sha256) {
  const entries=await inspectArchive(source(bytes)),files=new Map();
  for(const entry of entries){const chunks=[];await copyEntry(source(bytes),entry,{write:async b=>{chunks.push(Buffer.from(b));}});files.set(entry.path,Buffer.concat(chunks));}
  const manifest=parseManifest(files.get('manifest.json').toString(),entries);
  for(const file of manifest.files){assert.equal(hash(files.get(file.path)),file.sha256);assert.equal(files.get(file.path).length,file.size);}
  const path=join(folder,randomUUID()+'.sqlite');writeFileSync(path,files.get('data.sqlite'));
  const db=new DatabaseSync(path);try{
    assert.equal(await checkSchema(port(db),reference),manifest.schemaVersion);
    await migrateInspected(port(db));const data=await readBackupData(port(db),digest);
    verifySummary(manifest,await validateDataAsync(data,digest));
    assert.equal(manifest.files.length,1); // These real ZIPs deliberately contain no media.
    assert.equal(data.payment_assets.length,0);assert.equal(data.notice_files.length,0);
    return data;
  }finally{db.close();}
}
for(const version of [10,11,12]){
  test(`[ZIP] actual v${version} archive validates, upgrades and atomically restores to v16`,async()=>{
    const f=await fixture(version,true),target=await fixture(16,true);try{
      const saved=version===12?await create(f):{id:await legacyOrder(f)};
      if(version===12){const draft=await f.store.openDataDraft(),method=await f.store.getPaymentLinkMethod();await f.store.savePaymentLinkDraft(draft.requestId,1,{...input(),payment:linkDraftSelection(method,'https://')});}
      const bytes=await pack(f),data=await inspectZip(bytes,target.dir);
      await target.store.maintenance(db=>replaceData(db,data,randomUUID(),randomUUID(),DATE,undefined,sha256));
      assert.equal(target.db.prepare('PRAGMA user_version').get().user_version,16);
      assert.deepEqual(target.db.prepare('SELECT payload FROM order_payment_snapshots WHERE order_id=?').get(saved.id),f.db.prepare('SELECT payload FROM order_payment_snapshots WHERE order_id=?').get(saved.id));
      if(version===12){assert.equal((await target.store.getStoredOrder(saved.id)).payment.paymentUrl,url);assert.equal((await target.store.openDataDraft()).input.payment.paymentUrl,'https://');}
    }finally{f.close();target.close();}
  });
}
for(const defect of ['url','hash','unknown','method','schema']){
  test(`[ZIP] actual archive with ${defect} defect passes file hashes but is rejected before target replacement`,async()=>{
    const f=await fixture(12,true),target=await fixture(13,true);try{
      await create(f);const before=dataRows(target.db);const sentinel=join(target.dir,'media-sentinel');writeFileSync(sentinel,'unchanged-media');
      const bytes=await pack(f,db=>{
        if(defect==='schema'){db.exec('DROP TRIGGER locked_payment_update');return;}
        if(defect==='method'){const row=db.prepare("SELECT id,payload FROM payment_methods WHERE kind='payment_link'").get(),p=JSON.parse(row.payload);p.extra=true;db.prepare('UPDATE payment_methods SET payload=? WHERE id=?').run(JSON.stringify(p),row.id);return;}
        const row=db.prepare('SELECT order_id,payload FROM order_payment_snapshots').get(),p=JSON.parse(row.payload);
        if(defect==='url')p.paymentUrl='javascript:synthetic-secret';
        if(defect==='hash')p.confirmation.sourceHash='0'.repeat(64);
        if(defect==='unknown')p.extra=true;
        db.prepare('UPDATE order_payment_snapshots SET payload=? WHERE order_id=?').run(JSON.stringify(p),row.order_id);
      });
      await assert.rejects(inspectZip(bytes,target.dir),error=>error.code==='backup'&&!error.message.includes('synthetic-secret'));
      assert.deepEqual(dataRows(target.db),before);assert.equal(readFileSync(sentinel,'utf8'),'unchanged-media');
    }finally{f.close();target.close();}
  });
}
test('[SQLite backup] synchronous validation fails closed; async digest failures and candidate mutation cannot bypass restore checks',async()=>{
  const f=await fixture(),target=await fixture();try{
    await create(f);const data=await readBackupData(f.adapter,sha256),before=dataRows(target.db);
    assert.throws(()=>validateData(data),{code:'backup'});
    await assert.rejects(validateDataAsync(data),{code:'backup'}); // missing trusted digest adapter
    await assert.rejects(replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,async()=>{throw Error(url);}),{code:'backup'});
    assert.deepEqual(dataRows(target.db),before);
    await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,async text=>{
      data.orders[0].total_cents=1;data.order_payment_snapshots[0].payload='{}';return sha256(text);
    });
    assert.equal((await target.store.getStoredOrder(target.db.prepare('SELECT id FROM orders').get().id)).order.total_cents,2468);
  }finally{f.close();target.close();}
});
for(const defect of ['amount','request','shop','version','kind','image','default','currency','draftConsent']){
  test(`[SQLite backup] awaited logical validation rejects ${defect} without changing target rows`,async()=>{
    const f=await fixture(),target=await fixture();try{
      await create(f);const draft=await f.store.openDataDraft(),method=await f.store.getPaymentLinkMethod();await f.store.savePaymentLinkDraft(draft.requestId,1,{...input(),payment:linkDraftSelection(method,url)});
      const data=await readBackupData(f.adapter,sha256),before=dataRows(target.db),p=JSON.parse(data.order_payment_snapshots[0].payload);
      if(defect==='amount')p.confirmation.totalMinor=1;
      if(defect==='request')p.confirmation.requestId='other-request';
      if(defect==='shop')p.shopId='other-shop';
      if(defect==='version')p.version=1;
      if(defect==='kind')p.kind='fps';
      if(defect==='image')data.order_payment_snapshots[0].qr_asset_id='synthetic-image';
      if(defect==='default')data.shop_payment_defaults=[{shop_id:method.shopId,method_id:method.methodId}];
      if(defect==='currency')data.orders[0].currency='JPY';
      if(defect==='draftConsent'){const d=JSON.parse(data.drafts[0].payload);d.input.payment.confirmation=p.confirmation;data.drafts[0].payload=JSON.stringify(d);}
      data.order_payment_snapshots[0].payload=JSON.stringify(p);
      await assert.rejects(replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256),{code:'backup'});
      assert.deepEqual(dataRows(target.db),before);
    }finally{f.close();target.close();}
  });
}
test('[SQLite backup] restore failure rolls back target, quota, media pointer and all triggers; old-session tokens are revoked',async()=>{
  const f=await fixture(),target=await fixture();try{
    await create(f);const data=await readBackupData(f.adapter,sha256),selection=await draftSelection(target);
    const opts=await authorize(target,{requestId:selection.draft.requestId},input(selection.payment)),before=dataRows(target.db),guards=schema(target.db);
    await assert.rejects(target.store.maintenance(db=>replaceData(db,data,randomUUID(),randomUUID(),DATE,async()=>{throw Error('synthetic restore failure');},sha256)));
    assert.deepEqual(dataRows(target.db),before);assert.deepEqual(schema(target.db),guards);
    await assert.rejects(target.store.createOrder(selection.draft.requestId,input(selection.payment),opts));
  }finally{f.close();target.close();}
});
test('[SQLite backup] link orders charge the same Free quota and restoring an earlier link backup cannot refund usage',async()=>{
  const f=await fixture();try{
    const {payment,draft}=await draftSelection(f),value=input(payment);
    let earlier;
    for(let i=0;i<15;i++){
      const active=i===0?draft:await f.store.openDataDraft(),opts=await authorize(f,{requestId:active.requestId},value);
      await f.store.createOrder(active.requestId,value,opts);
      if(i===0)earlier=await readBackupData(f.adapter,sha256);
    }
    const active=await f.store.openDataDraft(),opts=await authorize(f,{requestId:active.requestId},value);
    await assert.rejects(f.store.createOrder(active.requestId,value,opts),{code:'quota'});
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,15);
    await f.store.maintenance(db=>replaceData(db,earlier,randomUUID(),randomUUID(),DATE,undefined,sha256));
    assert.equal((await f.store.getQuota()).used,15);
    const after=await f.store.openDataDraft();await assert.rejects(f.store.createOrder(after.requestId,value),{code:'quota'});
    assert.equal((await f.store.getQuota()).used,15);
  }finally{f.close();}
});
test('[SQLite] unsupported schema is rejected and the previous release has a v11 maximum in its committed source',async()=>{
  const f=await fixture();try{
    f.db.exec('PRAGMA user_version=23');await assert.rejects(checkSchema(f.adapter,reference),{code:'backup'});
    f.db.exec('PRAGMA query_only=OFF');
    await assert.rejects(f.store.initialize(),{code:'version'});
    const released=execFileSync('git',['show','v1.1.0:src/data/migrations.ts'],{encoding:'utf8'});
    assert.match(released,/SCHEMA_VERSION = 11/); // Source boundary, not an old-device test.
    assert.equal(PAYMENT_LINK_MIGRATION.version,12);
    assert.match(readFileSync(new URL('../src/data/paymentLinkCrypto.ts',import.meta.url),'utf8'),/digestStringAsync\(CryptoDigestAlgorithm\.SHA256, source\)/);
  }finally{f.close();}
});

test('[PayPal] exact HTTPS host and path required, original payment URL retained',()=>{
  for(const address of ['https://www.paypal.com/ncp/payment/TEST?x=a%2Bb','https://paypal.me/Example/24.68HKD']){
    assert.equal(validatePaypalUrl(address).original,address);
  }
  for(const address of ['http://paypal.me/test','https://paypal.com.evil.invalid/a','https://evil.invalid/paypal.me/a',
    'https://paypal.com@evil.invalid/a','https://paypal.me:444/test','https://paypal.com/','https://paypal.com/../']){
    assert.throws(()=>validatePaypalUrl(address));
  }
});

test('[PayPal] built-in selection survives drafts, independent checkout, manual payment and ZIP restore',async t=>{
  const f=await fixture(21,true),s=f.store;
  t.after(f.close);
  const {shopId}=await s.getShopCurrency(),d=await s.openCurrencyDraft();
  const payment={...paypalSelection(shopId),paymentUrl:'https://paypal.me/Example/24.68HKD'};
  const value=currencyOrderInput(input(payment),'HKD');
  await s.saveCurrencyDraft(d.requestId,1,currencyOrderInput(draftFromEditor(value.input),'HKD'),0);
  const restored=await s.openCurrencyDraft();
  assert.deepEqual(editorFromDraft(restored.input).payment,payment);
  assert.equal(await s.getPaymentLinkMethod(),null);
  await inspectZip(await pack(f),f.dir);
  const other=await service(f);
  const target={requestId:d.requestId};
  const review=await s.prepareCurrencyPaymentLinkReview(target,value);
  assert.equal(review.totalMinor,2468);
  const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
  const id=await s.createCurrencyOrder(d.requestId,value,{paymentLinkConfirmationToken:confirmationToken});
  assert.deepEqual(await s.getPaymentLinkMethod(),other);
  assert.equal((await s.getCurrencyOrder(id)).order.payment_status,'unpaid');
  const doc=await s.getPaymentRequest(id);
  assert.equal(doc.payment.serviceName,'PayPal');
  assert.ok(buildPaymentMessage(doc).includes(payment.paymentUrl));
  await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
  assert.equal((await s.getCurrencyOrder(id)).order.payment_status,'paid');
  const backup=await inspectZip(await pack(f),f.dir);
  assert.equal(JSON.parse(backup.order_payment_snapshots[0].payload).paymentUrl,payment.paymentUrl);
});

test('[PayPal] store rejects wrong recipient source, shop, host and reused amount confirmation',async t=>{
  const f=await fixture(21),s=f.store;
  t.after(f.close);
  const {shopId}=await s.getShopCurrency(),d=await s.openCurrencyDraft();
  const payment={...paypalSelection(shopId),paymentUrl:'https://www.paypal.com/ncp/payment/TEST'};
  const value=currencyOrderInput(input(payment),'HKD');
  const target={requestId:d.requestId};
  for(const patch of [{serviceName:'Other'},{revision:2},{accountName:'Spoof'},{shopId:'outside'},{paymentUrl:url}]){
    const bad=currencyOrderInput(input({...payment,...patch}),'HKD');
    await assert.rejects(s.prepareCurrencyPaymentLinkReview(target,bad));
    await assert.rejects(s.createCurrencyOrder(d.requestId,bad));
  }
  const review=await s.prepareCurrencyPaymentLinkReview(target,value,500);
  assert.equal(review.totalMinor,1968);
  const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
  await assert.rejects(s.createCurrencyOrder(d.requestId,value,{paymentLinkConfirmationToken:confirmationToken}));
  assert.equal((await s.getCurrencyHome()).quota.used,0);
});

test('[150 A3] identical PayPal drafts cannot share a payment confirmation',async t=>{
  const f=await fixture(22),s=f.store;
  t.after(f.close);
  const a=await s.openCurrencyDraft(null),b=await s.openCurrencyDraft(null);
  const payment={...paypalSelection(a.shopId),paymentUrl:'https://paypal.me/Example/24.68HKD'};
  const value=currencyOrderInput(input(payment),'HKD');
  for(const draft of [a,b]) {
    assert.ok(await s.saveCurrencyDraft(draft.requestId,1,currencyOrderInput(draftFromEditor(value.input),'HKD'),0));
  }
  assert.ok(!JSON.stringify(await s.listDrafts()).includes(payment.paymentUrl));
  const review=await s.prepareCurrencyPaymentLinkReview({requestId:b.requestId},value);
  const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
  await assert.rejects(s.createCurrencyOrder(a.requestId,value,{paymentLinkConfirmationToken:confirmationToken}));
  assert.equal((await s.getQuota()).used,0);
  const fresh=await s.prepareCurrencyPaymentLinkReview({requestId:b.requestId},value);
  const token=await s.confirmPaymentLinkReview(fresh.reviewId);
  await s.createCurrencyOrder(b.requestId,value,{paymentLinkConfirmationToken:token.confirmationToken});
  assert.deepEqual((await s.listDrafts()).map(row=>row.requestId),[a.requestId]);
});
