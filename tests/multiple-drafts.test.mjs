import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, DATE } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { readBackupData, replaceData, validateDataAsync } from '../src/backup/data.ts';
import { reviewRestore } from '../src/backup/restoreReview.ts';
import { webFinancialDigest as digest } from '../src/data/financialLockLedger.ts';

async function setup(t,version) {
  const f=await fixture(version);
  t.after(()=>f.db.close());
  return f;
}
async function start(store,buyer,customerId) {
  const draft=await store.openCurrencyDraft(null);
  const input={...draft.input,buyer,items:[{...draft.input.items[0],name:'Tea',price:'30'}]};
  const value=currencyOrderInput(input,draft.currency);
  assert.equal(await store.saveCurrencyDraft(draft.requestId,1,{...value,customerId},0),true);
  return {key:draft.requestId,value};
}

test('[150 A3] v21 upgrade preserves the exact draft and keeps the credit guard',async t=>{
  const {store,db}=await setup(t,21);
  const a=await start(store,'A');
  const before=db.prepare('SELECT * FROM drafts').get();
  const trigger=()=>db.prepare("SELECT sql FROM sqlite_schema WHERE name='credit_apply'").get();
  const guard=trigger();
  await store.initialize();
  await store.initialize();
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,22);
  assert.deepEqual(trigger(),guard);
  assert.deepEqual(db.prepare('SELECT * FROM drafts').get(),before);
  const b=await start(store,'B');
  assert.deepEqual((await store.listDrafts()).map(d=>d.requestId),[b.key,a.key]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('[150 A3] same buyer, different currencies, stale writes and targeted discard',async t=>{
  const {store}=await setup(t);
  const a=await start(store,'A');
  const blank=await store.openCurrencyDraft(null);
  assert.equal((await store.listDrafts()).length,1);
  const b=await store.changeDraftCurrency(blank.requestId,0,currencyOrderInput(blank.input,'HKD'),'JPY');
  const next=currencyOrderInput({...b.input,buyer:'A',note:'private'},'JPY');
  assert.ok(await store.saveCurrencyDraft(b.requestId,2,next,1));
  await assert.rejects(store.discardDraft(b.requestId,1),{code:'conflict'});
  assert.equal(await store.saveCurrencyDraft(b.requestId,3,next,1),false);
  assert.equal((await store.openCurrencyDraft(a.key)).currency,'HKD');
  assert.equal((await store.openCurrencyDraft(b.requestId)).input.note,'private');
  assert.ok(!JSON.stringify(await store.listDrafts()).includes('private'));
  await store.discardDraft(a.key,1);
  await assert.rejects(store.openCurrencyDraft(a.key),{code:'draft'});
  assert.equal(await store.saveCurrencyDraft(a.key,2,a.value,1),false);
  assert.equal((await store.listDrafts())[0].currency,'JPY');
  assert.equal((await store.getQuota()).used,0);
});

test('[150 A3] secondary draft protects its customer and bills only once on conversion',async t=>{
  const {store}=await setup(t);
  const a=await start(store,'A');
  const c=await store.saveCustomer({name:'B'});
  const b=await start(store,'B',c.id);
  await assert.rejects(store.deleteCustomer(c.id,c.revision),{code:'locked'});
  const options={customerId:c.id,expectedDraftEditSeq:1};
  const id=await store.createCurrencyOrder(b.key,b.value,options);
  assert.equal(await store.createCurrencyOrder(b.key,b.value,options),id);
  assert.equal((await store.getQuota()).used,1);
  assert.deepEqual((await store.listDrafts()).map(row=>row.requestId),[a.key]);
  await assert.rejects(store.openCurrencyDraft(b.key),{code:'draft'});
});

test('[150 A3] multi-draft backup validates identity, requires approval and rejects stale review',async t=>{
  const {store,adapter}=await setup(t);
  const a=await start(store,'A');
  await start(store,'B');
  const read=()=>readBackupData(adapter,digest);
  const backup=await read();
  await validateDataAsync(backup,digest);
  const bad=structuredClone(backup);
  bad.drafts[1].request_id=a.key;
  await assert.rejects(validateDataAsync(bad,digest),{code:'backup'});
  await store.discardDraft(a.key,1);
  await start(store,'C');
  const review=await reviewRestore(await read(),backup,digest);
  assert.equal(review.impact.drafts,1);
  const restore=(review,confirmed)=>store.maintenance(db=>replaceData(db,backup,randomUUID(),randomUUID(),DATE,undefined,digest,{review,confirmed}));
  await assert.rejects(restore(review,false),{code:'backup'});
  assert.equal((await store.listDrafts()).length,2);
  await start(store,'D');
  await assert.rejects(restore(review,true),{code:'backup'});
  const latest=await reviewRestore(await read(),backup,digest);
  assert.equal(latest.impact.drafts,2);
  await restore(latest,true);
  assert.deepEqual((await store.listDrafts()).map(d=>d.buyer).sort(),['A','B']);
  assert.equal((await store.openCurrencyDraft(a.key)).input.buyer,'A');
});
