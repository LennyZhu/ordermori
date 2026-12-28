import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, order } from './helpers/notice-bilingual.mjs';
import { arrivalMessage } from '../src/domain/arrivalNotice.ts';
import { readBackupData } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';

async function setup(t,options={}){
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  const {shopId}=await s.getShopArrivalSettings();
  await s.saveShopArrivalSettings(shopId,0,true);
  const id=await order(f,{note:'Private note',...options});
  async function snapshot(){
    const {items,settings,orderRevision}=await s.getOrderArrivals(id);
    return [{orderId:id,orderRevision,settingsRevision:settings.revision},items];
  }
  async function mark(index,status){
    const [target,items]=await snapshot(),item=items[index];
    await s.setItemArrivalStatus(target,item.id,item.revision,status);
  }
  const read=async()=>s.getArrivalNotice(...await snapshot());
  return {...f,id,s,shopId,snapshot,mark,read};
}

test('[160 A8] mixed updates include variants and quantities, never private fields, and are read-only',async t=>{
  const {s,id,db,adapter,mark,read}=await setup(t,{count:4});
  await assert.rejects(read(),{code:'state'});
  await mark(0,'arrived');
  await mark(1,'out_of_stock');
  const {items}=await s.getOrderArrivals(id);
  db.prepare('UPDATE order_items SET variant_snapshot=? WHERE id=?').run('Blue',items[0].id);
  db.prepare('DELETE FROM order_item_arrivals WHERE item_id=?').run(items[3].id);
  await s.saveOrderInternalNote(id,1,0,'Private memo');
  await s.saveOrderLogistics(id,1,0,{carrier:'Private carrier',tracking:'Private tracking',recipient:'Secret',phone:'',address:'Private flat'});
  await s.saveNoticePreferences(id,1,0,{template:'soft',locale:'en',includeNote:true,confirmedNote:'Private note'});
  const before=await readBackupData(adapter,webFinancialDigest);
  const notice=await read(),zh=arrivalMessage(notice,'zh-HK'),en=arrivalMessage(notice,'en');
  assert.equal(notice.preferredLocale,'en');
  assert.match(zh,/部分到貨/);
  assert.match(zh,/已到貨\n• 第 1 件 合成商品 Product · Blue × 1/);
  assert.match(zh,/斷貨\n• 第 2 件/);
  assert.match(zh,/未到貨\n• 第 3 件/);
  assert.match(zh,/整單尚需支付：HKD · HK\$468.00/);
  assert.match(en,/Some of your items have arrived/);
  assert.match(en,/Out of stock/);
  assert.doesNotMatch(zh+en,/第 4 件|Private|Secret|Buyer|SYNTHETIC|安排寄送/);
  assert.deepEqual(await readBackupData(adapter,webFinancialDigest),before);
});

test('[160 A8] shortage only, paid pickup, completion and refund eligibility',async t=>{
  const {id,s,mark,read}=await setup(t,{shipping:'pickup'});
  await mark(0,'out_of_stock');
  const shortage=arrivalMessage(await read(),'zh-HK');
  assert.match(shortage,/商品供應情況更新/);
  assert.doesNotMatch(shortage,/已到貨|安排面交/);
  await mark(0,'arrived');
  await s.changeStatus(id,1,'mark_paid','');
  const paid=arrivalMessage(await read(),'en');
  assert.match(paid,/All your items have arrived/);
  assert.match(paid,/Paid in full/);
  assert.match(paid,/arrange pickup/);
  assert.doesNotMatch(paid,/balance|HKD/);
  await s.changeStatus(id,2,'fulfill','');
  await assert.rejects(read(),{code:'state'});
  await s.changeStatus(id,3,'refund','returned');
  await assert.rejects(read());
});

test('[160 A8] stale arrival revisions, disabled tracking and cancelled orders cannot export',async t=>{
  const {s,id,mark,read,snapshot,shopId}=await setup(t);
  await mark(0,'arrived');
  const old=await snapshot();
  await mark(0,'pending');
  await mark(0,'arrived');
  await assert.rejects(s.getArrivalNotice(...old),{code:'conflict'});
  const fresh=await snapshot();
  await s.saveShopArrivalSettings(shopId,1,false);
  await assert.rejects(read(),{code:'state'});
  await s.saveShopArrivalSettings(shopId,2,true);
  await assert.rejects(s.getArrivalNotice(...fresh),{code:'conflict'});
  await s.changeStatus(id,1,'cancel','');
  await assert.rejects(read(),{code:'locked'});
});

test('[160 A8] rejects inconsistent permanent payment evidence',async t=>{
  const {s,id,db,mark,read}=await setup(t);
  await mark(0,'arrived');
  await s.changeStatus(id,1,'mark_paid','');
  db.exec("DROP TRIGGER financial_evidence_lock_update;UPDATE financial_locks SET snapshot_hash=printf('%064d',0)");
  await assert.rejects(read(),{code:'locked'});
});
