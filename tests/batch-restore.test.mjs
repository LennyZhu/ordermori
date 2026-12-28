import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fixture, DATE, order, port } from './helpers/notice-bilingual.mjs';
import { checkSchema, migrateInspected, readBackupData, replaceData } from '../src/backup/data.ts';
import { reviewRestore } from '../src/backup/restoreReview.ts';
import { webFinancialDigest as digest } from '../src/data/financialLockLedger.ts';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { planBatchArrival, procurement } from '../src/domain/procurement.ts';
import { arrivalMessage } from '../src/domain/arrivalNotice.ts';

const reference=async()=>{
  const db=new DatabaseSync(':memory:');
  return {db:port(db),close:async()=>db.close()};
};
async function open(t,version=26){
  const f=await fixture(version);
  t.after(()=>f.db.close());
  const s=f.store,{shopId}=await s.getShopArrivalSettings();
  const batch=async()=>({id:await s.saveBatch(shopId,{name:'Tea',cutoff:'2026-11-01',expected_arrival:'2026-11-14'}),revision:1});
  const read=()=>readBackupData(f.adapter,digest);
  const restore=(data,review,confirmed=true,afterRows)=>replaceData(f.adapter,data,randomUUID(),randomUUID(),DATE,afterRows,digest,{review,confirmed});
  return {...f,s,shopId,batch,read,restore};
}

test('[160 A10] imported first assignment on an existing order requires explicit, current consent',async t=>{
  const f=await open(t),{s,batch,read,restore}=f;
  const id=await order(f),a=await batch(),b=await batch();
  const local=await read(),incoming=structuredClone(local);
  incoming.order_batches.push({shop_id:f.shopId,order_id:id,batch_id:a.id,revision:1});
  const review=await reviewRestore(local,incoming,digest);
  assert.equal(review.impact.batchLinks,1);
  assert.equal(review.impact.total,1);
  await assert.rejects(restore(incoming,review,false));
  assert.deepEqual(await read(),local);
  incoming.order_batches[0].batch_id=b.id;
  await assert.rejects(restore(incoming,review),/重新選擇備份/);
  assert.deepEqual(await read(),local);
  const approved=await reviewRestore(local,incoming,digest);
  await assert.rejects(restore(incoming,approved,true,async()=>{throw new Error('media failure');}),/media failure/);
  assert.deepEqual(await read(),local);
  await restore(incoming,approved);
  assert.equal((await s.orderBatch(id)).batch.id,b.id);
});

test('[160 A10] v26 replacement rebuilds procurement, ready, finances and bilingual messages from restored data',async t=>{
  const f=await open(t),{s,shopId}=f,ref=await f.batch();
  await s.saveShopArrivalSettings(shopId,0,true);
  const draft=await s.openCurrencyDraft(null,ref);
  const value=currencyOrderInput({...draft.input,buyer:'Buyer',items:[
    {id:'a',name:'Tea',variant:'Green',quantity:'2',price:'30'},
    {id:'b',name:'Tea',variant:'Black',quantity:'1',price:'40'},
  ]},'HKD');
  const id=await s.createCurrencyOrder(draft.requestId,value);
  const pending=await s.openCurrencyDraft(null,ref);
  await s.saveCurrencyDraft(pending.requestId,1,{...value,batch:ref},0);
  await s.saveCurrencyProduct({version:1,currency:'HKD',minorUnitDigits:2,name:'Tea',variant:'Green',price:'30'});
  await s.saveOrderInternalNote(id,1,0,'Private memo');
  await s.changeStatus(id,1,'mark_paid','');
  const costs=await s.getOrderCosts(id);
  await s.saveOrderCosts({...costs,freight:1000,items:costs.items.map(i=>({...i,unit:1000}))});
  const all={paidOnly:false,pendingOnly:false,search:''};
  await s.markBatchArrival(planBatchArrival(await s.batchProcurement(ref.id),all,null),'arrived');
  async function results(store){
    const {orderRevision,settings,items}=await store.getOrderArrivals(id);
    const notice=await store.getArrivalNotice({orderId:id,orderRevision,settingsRevision:settings.revision},items);
    return {
      ready:(await store.getArrivalSummaries(true)).get(id).ready,
      report:await store.getBatchBusiness(ref.id),
      products:procurement(await store.batchProcurement(ref.id),all).products,
      messages:['zh-HK','en'].map(locale=>arrivalMessage(notice,locale)),
    };
  }
  const before=await results(s);
  assert.equal(before.ready,true);
  assert.equal(before.report.reports[0].earnings,6000);
  assert.equal(before.products.length,2);
  assert.doesNotMatch(before.messages.join(' '),/Private memo/);
  assert.equal(await checkSchema(f.adapter,reference),26);
  await migrateInspected(f.adapter);
  const data=await f.read(),target=await open(t);
  const review=await reviewRestore(await target.read(),data,digest);
  assert.equal(review.impact.total,0);
  await target.restore(data,review,false);
  const restored=await target.read();
  for(const key of ['purchase_batches','order_batches','order_items','order_item_arrivals','order_internal_notes',
    'drafts','catalog_products','order_costs','order_item_costs','financial_locks','financial_lock_events','quota_events']){
    assert.ok(data[key].length,key);
    assert.deepEqual(restored[key],data[key],key);
  }
  assert.deepEqual(await results(target.s),before);
  assert.deepEqual((await target.s.openCurrencyDraft(pending.requestId)).batch,ref);
});

test('[160 A10] inspected v23 backups upgrade without inventing links or overriding later refunds',async t=>{
  const f=await open(t,23),id=await order(f);
  await f.s.changeStatus(id,1,'mark_paid','');
  assert.equal(await checkSchema(f.adapter,reference),23);
  await migrateInspected(f.adapter);
  const incoming=await f.read(),target=await open(t);
  await target.restore(incoming,await reviewRestore(await target.read(),incoming,digest));
  assert.deepEqual(await target.s.orderBatch(id),{batch:null,revision:0});
  const ref=await target.batch();
  await target.s.assignBatch(id,2,0,null,ref);
  await target.s.changeStatus(id,2,'refund','returned');
  const local=await target.read(),review=await reviewRestore(local,incoming,digest);
  assert.equal(review.impact.batchLinks,1);
  await assert.rejects(target.restore(incoming,review,true),/付款或退款資料存在衝突/);
  assert.deepEqual(await target.read(),local);
});
