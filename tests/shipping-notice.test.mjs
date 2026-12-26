import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, order } from './helpers/notice-bilingual.mjs';
import { readBackupData } from '../src/backup/data.ts';
import { shippingMessage, canNotifyShipment } from '../src/domain/shippingNotice.ts';
import { emptyLogistics } from '../src/data/logistics.ts';

const info={carrier:'SF Express',tracking:'001-ABC',recipient:'Private recipient',address:'Private address',phone:'5550000'};
async function setup(t,shipping='sf_collect') {
  const f=await fixture();
  t.after(()=>f.db.close());
  const id=await order(f,{shipping,note:'Private note'});
  return {...f,id};
}

test('[150 A5] bilingual shipping output includes only public fields, uses HK dispatch day and leaves all rows unchanged',async t=>{
  const {id,store:s,adapter}=await setup(t);
  await s.saveOrderInternalNote(id,1,0,'Private memo');
  await s.saveOrderLogistics(id,1,0,info);
  await s.saveNoticePreferences(id,1,0,{template:'soft',locale:'en',includeNote:false});
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  const before=await readBackupData(adapter);
  const notice=await s.getShippingNotice(id,3,1);
  const number=before.orders[0].order_number;
  assert.deepEqual(notice,{shop:'小滿手作',number,day:'2026-10-30',carrier:'SF Express',tracking:'001-ABC',preferredLocale:'en'});
  assert.equal(shippingMessage(notice,'zh-HK'),`小滿手作\n你的訂單已發貨！\n\n訂單編號：${number}\n發貨日期：2026-10-30\n物流公司：SF Express\n運單號碼：001-ABC\n\n多謝惠顧！`);
  assert.equal(shippingMessage(notice,'en'),`小滿手作\nYour order has shipped!\n\nOrder no. ${number}\nShipped on: 2026-10-30\nCarrier: SF Express\nTracking number: 001-ABC\n\nThank you for your order!`);
  assert.deepEqual(await readBackupData(adapter),before);
});

test('[150 A5] only real shipments can be previewed and missing tracking is never invented',async t=>{
  const {id,store:s}=await setup(t);
  await assert.rejects(s.getShippingNotice(id,1,0),{code:'state'});
  await s.changeStatus(id,1,'mark_paid','');
  await assert.rejects(s.getShippingNotice(id,2,0),{code:'state'});
  await s.changeStatus(id,2,'fulfill','');
  const notice=await s.getShippingNotice(id,3,0);
  assert.equal(notice.preferredLocale,null);
  assert.doesNotMatch(shippingMessage(notice,'en'),/Carrier|Tracking|undefined/);
  await s.saveOrderLogistics(id,3,0,{...emptyLogistics,tracking:'00001'});
  await assert.rejects(s.getShippingNotice(id,3,0),{code:'conflict'});
  assert.match(shippingMessage(await s.getShippingNotice(id,3,1),'en'),/Tracking number: 00001/);
  await s.changeStatus(id,3,'refund','returned');
  await assert.rejects(s.getShippingNotice(id,3,1),{code:'conflict'});
  await assert.rejects(s.getShippingNotice(id,4,1),{code:'state'});
  assert.equal(canNotifyShipment((await s.getOrder(id)).order),false);
});

test('[150 A5] pickup, cancelled, removed and missing orders cannot generate a shipping message',async t=>{
  const f=await setup(t,'pickup'),s=f.store;
  await s.changeStatus(f.id,1,'mark_paid','');
  await s.changeStatus(f.id,2,'fulfill','');
  await assert.rejects(s.getShippingNotice(f.id,3,0),{code:'state'});
  const id=await order(f);
  await s.changeStatus(id,1,'cancel','');
  await assert.rejects(s.getShippingNotice(id,2,0),{code:'locked'});
  await s.manageCancelledOrder(id,2,'remove');
  await assert.rejects(s.getShippingNotice(id,3,0),{code:'missing'});
  await assert.rejects(s.getShippingNotice('unknown',3,0),{code:'missing'});
});

test('[150 A5] invalid dispatch history or permanent financial evidence blocks preview',async t=>{
  const {id,store:s,db}=await setup(t);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  db.exec('SAVEPOINT bad_dispatch');
  db.prepare("DELETE FROM status_history WHERE order_id=? AND axis='fulfillment'").run(id);
  await assert.rejects(s.getShippingNotice(id,3,0));
  db.exec('ROLLBACK TO bad_dispatch; RELEASE bad_dispatch');
  db.exec('DROP TRIGGER financial_evidence_lock_update');
  db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('b'.repeat(64),id);
  await assert.rejects(s.getShippingNotice(id,3,0),{code:'locked'});
});
