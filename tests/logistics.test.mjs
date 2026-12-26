import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { emptyLogistics, logisticsLimits } from '../src/data/logistics.ts';
import { readBackupData, replaceData, validateDataAsync } from '../src/backup/data.ts';
import { reviewRestore } from '../src/backup/restoreReview.ts';
import { webFinancialDigest as digest } from '../src/data/financialLockLedger.ts';
import { toInput } from '../src/domain/model.ts';

const info={tracking:'SF00_123%ABC',carrier:'SF',recipient:'Private buyer',phone:'+852 00000000',address:'Private flat\nBuilding 1'};
async function setup(t,version) {
  const f=await fixture(version);
  t.after(()=>f.db.close());
  return f;
}

test('[150 A4] v22 upgrade, literal tracking search, privacy and copy isolation',async t=>{
  const f=await setup(t,22),s=f.store,id=await order(f);
  const before=await readBackupData(f.adapter,digest);
  await s.initialize();await s.initialize();
  assert.deepEqual(await readBackupData(f.adapter,digest),before);
  const notice=await s.getNoticeContext(id);
  await s.saveOrderLogistics(id,1,0,info);
  assert.deepEqual(await s.getNoticeContext(id),notice);
  assert.deepEqual(await readBackupData(f.adapter,digest),{...before,order_logistics:[{__proto__:null,...info,order_id:id,shop_id:'synthetic-shop',revision:1,updated_at:DATE}]});
  assert.equal((await s.getCurrencyHome('123%abc','unpaid')).orders[0].id,id);
  for(const term of ['SF00X123','Private flat',info.phone]) assert.equal((await s.getCurrencyHome(term)).orders.length,0);
  assert.equal((await s.getCurrencyHome(info.tracking,'completed')).orders.length,0);
  const copy=await s.openCurrencyDraft(await s.copyOrderToDraft(id,1));
  assert.doesNotMatch(JSON.stringify(copy),/Private flat|Private buyer|SF00/);
});

test('[150 A4] paid and shipped edits preserve permanent evidence and refund makes shipping read-only',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  await s.changeStatus(id,1,'mark_paid','');
  await s.saveOrderLogistics(id,2,0,info);
  assert.equal((await s.getOrder(id)).order.fulfillment_status,'pending');
  await s.changeStatus(id,2,'fulfill','');
  const before=await readBackupData(f.adapter,digest);
  await assert.rejects(s.saveOrderLogistics(id,2,1,info),{code:'conflict'});
  await s.saveOrderLogistics(id,3,1,{...info,tracking:'001'});
  const after=await readBackupData(f.adapter,digest);
  assert.deepEqual({...after,order_logistics:[]},{...before,order_logistics:[]});
  await s.changeStatus(id,3,'refund','refund');
  await assert.rejects(s.saveOrderLogistics(id,4,2,emptyLogistics),{code:'locked'});
  assert.equal((await s.getOrderLogistics(id)).tracking,'001');
});

test('[150 A4] pickup, cancellation, removal and inconsistent evidence cannot accept shipments',async t=>{
  const f=await setup(t),s=f.store;
  const pickup=await order(f,{shipping:'pickup'});
  await assert.rejects(s.saveOrderLogistics(pickup,1,0,info),{code:'locked'});
  const id=await order(f);
  await s.saveOrderLogistics(id,1,0,info);
  await s.changeStatus(id,1,'cancel','');
  await assert.rejects(s.saveOrderLogistics(id,2,1,info),{code:'locked'});
  await s.manageCancelledOrder(id,2,'remove');
  assert.equal((await s.getCurrencyHome(info.tracking)).orders.length,0);
  await assert.rejects(s.getOrderLogistics(id),{code:'missing'});
  const other=await order(f);
  await s.changeStatus(other,1,'mark_paid','');
  f.db.exec('DROP TRIGGER financial_evidence_lock_update');
  f.db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('b'.repeat(64),other);
  await assert.rejects(s.saveOrderLogistics(other,2,0,info),{code:'locked'});
});

test('[150 A4] shipping to pickup preserves records and permits deliberate clearing only',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  await s.saveOrderLogistics(id,1,0,info);
  const value=toInput(await s.getOrder(id));
  await s.updateOrder(id,1,{...value,shipping:'pickup'});
  assert.equal((await s.getOrderLogistics(id)).tracking,info.tracking);
  await assert.rejects(s.saveOrderLogistics(id,2,1,info),{code:'locked'});
  await s.saveOrderLogistics(id,2,1,emptyLogistics);
  assert.equal((await s.getOrderLogistics(id)).recipient,'');
});

test('[150 A4] validation, concurrent writers and clearing retain revision protection',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  for(const [key,max] of Object.entries(logisticsLimits)) {
    await assert.rejects(s.saveOrderLogistics(id,1,0,{...info,[key]:'界'.repeat(max+1)}),{code:'validation'});
  }
  for(const tracking of ['a\nb','ab\0cd','ab\u202ecd']) await assert.rejects(s.saveOrderLogistics(id,1,0,{...info,tracking}),{code:'validation'});
  const actions=await Promise.allSettled([s.saveOrderLogistics(id,1,0,info),s.saveOrderLogistics(id,1,0,info)]);
  assert.deepEqual(actions.map(a=>a.status),['fulfilled','rejected']);
  await s.saveOrderLogistics(id,1,1,emptyLogistics);
  await assert.rejects(s.saveOrderLogistics(id,1,0,info),{code:'conflict'});
  assert.deepEqual(await s.getOrderLogistics(id),{...emptyLogistics,orderRevision:1,revision:2});
});

test('[150 A4] restore validates ownership and rejects unconfirmed or stale shipment replacement',async t=>{
  const f=await setup(t,22),s=f.store,id=await order(f);
  const read=()=>readBackupData(f.adapter,digest);
  const backup=await read();
  await s.initialize();
  await s.saveOrderLogistics(id,1,0,info);
  const local=await read();
  for(const patch of [{shop_id:'other'},{order_id:'other'},{revision:0},{tracking:'abc\nxyz'},{extra:1}]) {
    const bad=structuredClone(local);
    Object.assign(bad.order_logistics[0],patch);
    await assert.rejects(validateDataAsync(bad,digest),{code:'backup'});
  }
  const review=await reviewRestore(local,backup,digest);
  assert.equal(review.impact.logistics,1);
  assert.doesNotMatch(JSON.stringify(review),/Private flat|SF00/);
  const restore=(review,confirmed)=>s.maintenance(db=>replaceData(db,backup,randomUUID(),randomUUID(),DATE,undefined,digest,{review,confirmed}));
  await assert.rejects(restore(review,false),{code:'backup'});
  assert.deepEqual(await read(),local);
  await s.saveOrderLogistics(id,1,1,{...info,phone:'123'});
  await assert.rejects(restore(review,true),{code:'backup'});
  const current=await read();
  assert.equal((await reviewRestore(current,local,digest)).impact.logistics,1);
  await s.saveOrderLogistics(id,1,2,emptyLogistics);
  const cleared=await read();
  assert.equal((await reviewRestore(cleared,local,digest)).impact.logistics,1);
  await restore(await reviewRestore(cleared,backup,digest),true);
  assert.equal((await s.getOrderLogistics(id)).revision,0);
});
