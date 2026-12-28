import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { webFinancialDigest as digest } from '../src/data/financialLockLedger.ts';
import { readBackupData, replaceData, validateDataAsync } from '../src/backup/data.ts';
import { reviewRestore } from '../src/backup/restoreReview.ts';
import { batchStatus } from '../src/data/batches.ts';
import { hongKongDay } from '../src/domain/businessDates.ts';

const shop='synthetic-shop', input={name:' 日本團 ',cutoff:null,expected_arrival:null};
async function open(t,version){
  const f=await fixture(version);
  t.after(()=>f.db.close());
  return f;
}
test('v24 paid orders and quota survive repeat initialization and batch writes',async t=>{
  const f=await open(t,24),id=await order(f);
  await f.store.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter,digest);
  await f.store.initialize();
  await f.store.initialize();
  assert.deepEqual(await f.store.listBatches(),{shopId:shop,rows:[]});
  await f.store.saveBatch(shop,input);
  const after=await readBackupData(f.adapter,digest);
  assert.deepEqual({...after,purchase_batches:[]},before);
});
test('cutoff is inclusive through Hong Kong midnight at year change',()=>{
  const row={cutoff:'2026-12-31',closed:0,archived:0};
  assert.equal(batchStatus(row,hongKongDay(new Date('2026-12-31T15:59:59Z'))),'open');
  assert.equal(batchStatus(row,hongKongDay(new Date('2026-12-31T16:00:00Z'))),'closed');
});
test('batch dates and name validated before writing, leap day and same-day arrival accepted',async t=>{
  const {store}=await open(t);
  for(const invalid of [{name:' '},{name:'a'.repeat(81)},{cutoff:'2027-02-29'},{expected_arrival:'2026-13-01'},
    {cutoff:'2027-01-01',expected_arrival:'2026-12-31'}])
    await assert.rejects(store.saveBatch(shop,{...input,...invalid}),{code:'validation'});
  await store.saveBatch(shop,{...input,cutoff:'2028-02-29',expected_arrival:'2028-02-29'});
  assert.equal((await store.listBatches()).rows.length,1);
});
test('same-name batches keep independent revisions, archival preserves manual closure',async t=>{
  const {store}=await open(t);
  const id=await store.saveBatch(shop,input),second=await store.saveBatch(shop,input);
  assert.notEqual(id,second);
  await store.changeBatch(id,1,'close');
  await assert.rejects(store.saveBatch(shop,input,{id,revision:1}),{code:'conflict'});
  await store.changeBatch(id,2,'archive');
  await assert.rejects(store.saveBatch(shop,input,{id,revision:3}),{code:'conflict'});
  await assert.rejects(store.changeBatch(id,3,'reopen'),{code:'conflict'});
  await store.changeBatch(id,3,'restore');
  const rows=(await store.listBatches()).rows;
  assert.equal(batchStatus(rows.find(r=>r.id===id),'2026-10-30'),'closed');
  assert.equal(rows.find(r=>r.id===second).revision,1);
  await store.changeBatch(id,4,'reopen');
  await store.saveBatch(shop,{...input,cutoff:'2026-10-29'},{id,revision:5});
  await assert.rejects(store.changeBatch(id,6,'reopen'),{code:'validation'});
});
test('shop switch isolates the list and rejects stale writes',async t=>{
  const {store,db}=await open(t),id=await store.saveBatch(shop,input);
  db.prepare("INSERT INTO shops(id,name,description,updated_at) VALUES('other','Other','',?)").run(DATE);
  db.exec("UPDATE app_state SET active_shop_id='other'");
  assert.deepEqual(await store.listBatches(),{shopId:'other',rows:[]});
  await assert.rejects(store.saveBatch(shop,input),{code:'conflict'});
  await assert.rejects(store.saveBatch('other',input,{id,revision:1}),{code:'conflict'});
  await assert.rejects(store.changeBatch(id,1,'archive'),{code:'conflict'});
});
test('v24 replacement requires fresh consent to remove batches and rejects invalid rows',async t=>{
  const {store,adapter}=await open(t,24),read=()=>readBackupData(adapter,digest);
  const incoming=await read();
  await store.initialize();
  const id=await store.saveBatch(shop,input),local=await read();
  for(const invalid of [{shop_id:'other'},{revision:0},{archived:2},{expected_arrival:'2026-02-30'}]){
    const bad=structuredClone(local);
    Object.assign(bad.purchase_batches[0],invalid);
    await assert.rejects(validateDataAsync(bad,digest));
  }
  const review=await reviewRestore(local,incoming,digest);
  assert.equal(review.impact.batches,1);
  const restore=(review,confirmed)=>replaceData(adapter,incoming,randomUUID(),randomUUID(),DATE,undefined,digest,{review,confirmed});
  await assert.rejects(restore(review,false));
  assert.deepEqual(await read(),local);
  await store.changeBatch(id,1,'archive');
  await assert.rejects(restore(review,true));
  assert.equal((await read()).purchase_batches[0].archived,1);
  await restore(await reviewRestore(await read(),incoming,digest),true);
  assert.deepEqual((await store.listBatches()).rows,[]);
});

const batch=async(store,fields={})=>({id:await store.saveBatch(shop,{...input,...fields}),revision:1});
const value=d=>({version:3,currency:d.currency,minorUnitDigits:d.minorUnitDigits,input:{...d.input,buyer:'Shopper',
  items:[{id:'one',name:'Shirt',variant:'M',quantity:'1',price:'10'}]}});

test('v25 upgrade preserves batches and leaves historical paid orders unassigned',async t=>{
  const f=await open(t,25),s=f.store,id=await order(f),ref=await batch(s);
  await s.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter,digest);
  await s.initialize();
  assert.deepEqual(await s.orderBatch(id),{batch:null,revision:0});
  assert.deepEqual(await s.batchOrders(ref.id),[]);
  await s.assignBatch(id,2,0,null,ref);
  const local=await readBackupData(f.adapter,digest);
  assert.deepEqual({...local,order_batches:[]},before);
  const review=await reviewRestore(local,before,digest);
  assert.equal(review.impact.batchLinks,1);
  const replace=confirmed=>replaceData(f.adapter,before,randomUUID(),randomUUID(),DATE,undefined,digest,{review,confirmed});
  await assert.rejects(replace(false));
  await s.assignBatch(id,2,1,ref,null);
  await assert.rejects(replace(true));
  await assert.rejects(s.assignBatch(id,2,0,null,ref));
  assert.equal((await s.orderBatch(id)).revision,2);
});

test('same-name batches remain separate on move, closure, archive and removal',async t=>{
  const f=await open(t),s=f.store,id=await order(f),a=await batch(s),b=await batch(s);
  await s.assignBatch(id,1,0,null,a);
  await s.assignBatch(id,1,1,a,b);
  await assert.rejects(s.assignBatch(id,1,1,a,null));
  assert.deepEqual(await s.batchOrders(a.id),[]);
  assert.equal((await s.batchOrders(b.id))[0].id,id);
  await s.changeBatch(b.id,1,'close');
  await assert.rejects(s.assignBatch(id,1,2,{...b,revision:2},a));
  await s.changeBatch(b.id,2,'archive');
  await assert.rejects(s.assignBatch(id,1,2,{...b,revision:3},null));
  await s.changeStatus(id,1,'cancel','');
  await assert.rejects(s.assignBatch(id,2,2,b,null),{code:'locked'});
  await s.manageCancelledOrder(id,2,'restore');
  assert.equal((await s.orderBatch(id)).batch.id,b.id);
  await s.changeStatus(id,3,'cancel','');
  await s.manageCancelledOrder(id,4,'remove');
  assert.deepEqual(await s.batchOrders(b.id),[]);
  await assert.rejects(s.orderBatch(id));
});

test('draft choice survives currency change and catalog insert, copy starts unassigned',async t=>{
  const {store:s}=await open(t),ref=await batch(s),d=await s.openCurrencyDraft(null,ref);
  assert.equal((await s.listDrafts()).length,1);
  const next=await s.changeDraftCurrency(d.requestId,0,value(d),'JPY');
  assert.deepEqual(next.batch,ref);
  const product=await s.saveCurrencyProduct({version:1,currency:'JPY',minorUnitDigits:0,name:'Tea',price:'500'});
  const added=await s.addCurrencyProduct(d.requestId,1,product,1,'row');
  assert.deepEqual(added.batch,ref);
  const data=value(added);
  await s.saveCurrencyDraft(d.requestId,3,{...data,batch:ref},2);
  assert.deepEqual((await s.openCurrencyDraft(d.requestId)).batch,ref);
  const id=await s.createCurrencyOrder(d.requestId,data);
  assert.equal(await s.createCurrencyOrder(d.requestId,data,{batch:ref}),id);
  await assert.rejects(s.createCurrencyOrder(d.requestId,data,{batch:null}));
  assert.equal((await s.batchOrders(ref.id)).length,1);
  assert.equal((await s.getCurrencyHome()).orders[0].batch_name,'日本團');
  const copy=await s.copyOrderToDraft(id,1);
  assert.equal((await s.openCurrencyDraft(copy)).batch,undefined);
});

test('changed or expired batches cannot consume a draft, quota or order number',async t=>{
  const f=await open(t),s=f.store,ref=await batch(s),d=await s.openCurrencyDraft(null,ref);
  const expired=await batch(s,{cutoff:'2026-10-29'}),today=await batch(s,{cutoff:'2026-10-30'});
  await s.changeBatch(ref.id,1,'close');
  const before=await readBackupData(f.adapter,digest);
  for(const selected of [undefined,expired,{...ref,revision:2},{id:'missing',revision:1}]){
    await assert.rejects(s.createCurrencyOrder(d.requestId,value(d),{batch:selected}),{code:'conflict'});
  }
  assert.deepEqual(await readBackupData(f.adapter,digest),before);
  const id=await s.createCurrencyOrder(d.requestId,value(d),{batch:today});
  assert.equal((await s.orderBatch(id)).batch.id,today.id);
});

test('orders with damaged evidence, fulfilled or refunded cannot change batch',async t=>{
  const f=await open(t),s=f.store,id=await order(f),other=await order(f),ref=await batch(s);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  await assert.rejects(s.assignBatch(id,3,0,null,ref));
  await s.changeStatus(other,1,'mark_paid','');
  await s.changeStatus(other,2,'refund','full');
  await assert.rejects(s.assignBatch(other,3,0,null,ref));
  const broken=await order(f);
  await s.changeStatus(broken,1,'mark_paid','');
  f.db.exec("DROP TRIGGER financial_evidence_lock_update;UPDATE financial_locks SET snapshot_hash='"+'a'.repeat(64)+"'");
  await assert.rejects(s.assignBatch(broken,2,0,null,ref),{code:'locked'});
  assert.deepEqual(await s.batchOrders(ref.id),[]);
});

test('invalid order batch ownership, identities and draft references fail recovery validation',async t=>{
  const f=await open(t),s=f.store,id=await order(f),ref=await batch(s);
  await s.assignBatch(id,1,0,null,ref);
  await s.openCurrencyDraft(null,ref);
  const data=await readBackupData(f.adapter,digest);
  for(const bad of [{order_id:'missing'},{batch_id:'missing'},{shop_id:'another'},{revision:0}]){
    const copy=structuredClone(data);
    Object.assign(copy.order_batches[0],bad);
    await assert.rejects(validateDataAsync(copy,digest));
  }
  const draft=data.drafts.find(r=>r.is_active);
  draft.payload=JSON.stringify({...JSON.parse(draft.payload),batch:{id:'absent',revision:1}});
  await assert.rejects(validateDataAsync(data,digest));
});
