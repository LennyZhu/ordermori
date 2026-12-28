import test from 'node:test';
import assert from 'node:assert/strict';
import { planBatchArrival } from '../src/domain/procurement.ts';
import { fixture, order } from './helpers/notice-bilingual.mjs';
import { readBackupData } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';

async function setup(t){
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  const {shopId}=await s.getShopArrivalSettings();
  const enable=()=>s.saveShopArrivalSettings(shopId,0,true);
  const ready=async()=>new Set([...(await s.getArrivalSummaries(true)).values()].filter(row=>row.ready).map(row=>row.order_id));
  const arrive=async id=>{
    const state=await s.getOrderArrivals(id);
    await s.markPendingArrived({orderId:id,orderRevision:state.orderRevision,settingsRevision:state.settings.revision},state.items);
  };
  const change=async(id,action)=>s.changeStatus(id,(await s.getOrder(id)).order.revision,action,'Reason');
  return {...f,s,shopId,enable,ready,arrive,change};
}

test('ready filter requires every line tracked and arrived, including all variants and no shortages',async t=>{
  const f=await setup(t),{s,enable,ready,arrive,change}=f;
  const historical=await order(f);
  await change(historical,'mark_paid');
  assert.equal(await s.getArrivalSummaries(true),null);
  await enable();
  const mixed=await order(f,{count:3}),unpaid=await order(f);
  await change(mixed,'mark_paid');
  await arrive(unpaid);
  const target={orderId:mixed,orderRevision:2,settingsRevision:1};
  const [a,b,c]=(await s.getOrderArrivals(mixed)).items;
  await s.setItemArrivalStatus(target,a.id,1,'arrived');
  await s.setItemArrivalStatus(target,b.id,1,'out_of_stock');
  assert.deepEqual(await ready(),new Set());
  await s.setItemArrivalStatus(target,c.id,1,'arrived');
  assert.deepEqual(await ready(),new Set());
  await s.setItemArrivalStatus(target,b.id,2,'arrived');
  assert.deepEqual(await ready(),new Set([mixed]));
  await s.startOrderArrivalTracking({...target,orderId:historical});
  await arrive(historical);
  assert.deepEqual(await ready(),new Set([mixed,historical]));
  assert.equal((await s.getCurrencyHome()).fulfillment,2);
});

test('pickup and shipping follow payment correction, re-payment, fulfillment, refund and removal',async t=>{
  const f=await setup(t),{s,enable,ready,arrive,change}=f;
  await enable();
  const ship=await order(f),pickup=await order(f,{shipping:'pickup'}),refund=await order(f),cancel=await order(f);
  for(const id of [ship,pickup,refund,cancel])await arrive(id);
  for(const id of [ship,pickup,refund])await change(id,'mark_paid');
  await change(cancel,'cancel');
  assert.deepEqual(await ready(),new Set([ship,pickup,refund]));
  await s.manageCancelledOrder(cancel,2,'remove');
  await change(ship,'correct_payment');
  await change(refund,'refund');
  assert.deepEqual(await ready(),new Set([pickup]));
  await change(ship,'mark_paid');
  assert.deepEqual(await ready(),new Set([pickup,ship]));
  await change(pickup,'fulfill');
  await change(ship,'fulfill');
  assert.deepEqual(await ready(),new Set());
});

test('ready filter verifies payment snapshots and events in bounded queries without writing business data',async t=>{
  const f=await setup(t),{db,adapter,enable,ready,arrive,change}=f;
  await enable();
  const add=async()=>{const id=await order(f);await arrive(id);await change(id,'mark_paid');return id;};
  const valid=await add();
  const original=adapter.all;
  let calls=0;
  adapter.all=(...args)=>{calls++;return original(...args);};
  assert.deepEqual(await ready(),new Set([valid]));
  const first=calls;
  const badLock=await add(),badEvent=await add();
  const before=await readBackupData(adapter,webFinancialDigest);
  calls=0;
  assert.deepEqual(await ready(),new Set([valid,badLock,badEvent]));
  assert.equal(calls,first);
  assert.deepEqual(await readBackupData(adapter,webFinancialDigest),before);
  db.exec('DROP TRIGGER financial_evidence_lock_update; DROP TRIGGER financial_evidence_event_update');
  db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('a'.repeat(64),badLock);
  db.prepare('UPDATE financial_lock_events SET event_hash=? WHERE request_id=(SELECT creation_request_id FROM orders WHERE id=?)').run('b'.repeat(64),badEvent);
  assert.deepEqual(await ready(),new Set([valid]));
});

test('batch arrival makes only settled orders ready and tracking off clears eligibility',async t=>{
  const f=await setup(t),{s,shopId,enable,ready,change}=f;
  await enable();
  const batch=await s.saveBatch(shopId,{name:'Winter',cutoff:null,expected_arrival:null});
  const paid=await order(f),unpaid=await order(f);
  for(const id of [paid,unpaid])await s.assignBatch(id,1,0,null,{id:batch,revision:1});
  await change(paid,'mark_paid');
  const plan=planBatchArrival(await s.batchProcurement(batch),{paidOnly:false,search:''},null);
  await s.markBatchArrival(plan,'arrived');
  assert.deepEqual(await ready(),new Set([paid]));
  await s.saveShopArrivalSettings(shopId,1,false);
  assert.equal(await s.getArrivalSummaries(true),null);
  await s.saveShopArrivalSettings(shopId,2,true);
  assert.deepEqual(await ready(),new Set([paid]));
});
