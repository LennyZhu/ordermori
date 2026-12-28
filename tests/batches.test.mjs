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
