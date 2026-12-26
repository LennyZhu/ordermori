import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, order } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { SUPPORTED_CURRENCIES } from '../src/domain/staged/currency.ts';
import { readBackupData, validateDataAsync } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';

async function setup(t) {
  const f=await fixture();
  t.after(()=>f.db.close());
  return f;
}

for(const currency of SUPPORTED_CURRENCIES) test('[150 A2] '+currency+' duplicate preserves snapshot, currency, line order and amounts with fresh IDs',async t=>{
  const f=await setup(t),s=f.store;
  const shop=await s.getShopCurrency();
  if(currency!==shop.currency) await s.saveShopCurrency(shop.shopId,shop.revision,currency);
  const customer=await s.saveCustomer({name:'Buyer'});
  const draft=await s.openCurrencyDraft();
  const original=currencyOrderInput({...draft.input,buyer:'Buyer',note:'Private',shipping:'custom',shippingFee:'10',discount:'5',
    items:[{id:'a',name:'Same',quantity:'2',price:draft.minorUnitDigits?'21.43':'21'},
      {id:'b',name:'Same',quantity:'1',price:'60'}]},currency);
  const id=await s.createCurrencyOrder(draft.requestId,original,{customerId:customer.id});
  await s.saveCustomer({name:'Renamed'},customer);
  if(currency!=='HKD') await s.saveShopCurrency(shop.shopId,(await s.getShopCurrency()).revision,'HKD');
  const before=await s.getCurrencyOrder(id);
  assert.equal(typeof await s.copyOrderToDraft(id,1),'string');
  const copy=await s.openCurrencyDraft();
  assert.notEqual(copy.requestId,draft.requestId);
  assert.equal(copy.customer.id,customer.id);
  assert.equal(copy.customer.name,'Renamed');
  assert.equal(copy.input.buyer,'Buyer');
  assert.equal(copy.input.note,'');
  assert.equal(copy.currency,currency);
  assert.equal(copy.input.payment,null);
  assert.equal(copy.input.shipping,'custom');
  assert.equal((await s.getCurrencyHome()).quota.used,1);
  assert.ok(copy.input.items.every(row=>!before.items.some(item=>item.id===row.id)));
  await validateDataAsync(await readBackupData(f.adapter,webFinancialDigest),webFinancialDigest);
  const value=currencyOrderInput(copy.input,copy.currency);
  const newId=await s.createCurrencyOrder(copy.requestId,value);
  assert.equal(await s.createCurrencyOrder(copy.requestId,value),newId);
  const after=await s.getCurrencyOrder(newId);
  assert.notEqual(after.order.order_number,before.order.order_number);
  for(const field of ['total_cents','discount_cents','shipping_cents','currency']) assert.equal(after.order[field],before.order[field]);
  const lines=detail=>detail.items.map(i=>[i.name_snapshot,i.quantity,i.unit_price_cents]);
  assert.deepEqual(lines(after),lines(before));
  assert.deepEqual(await s.getCurrencyOrder(id),before);
  assert.equal((await s.getCustomer(customer.id)).orders.length,2);
  assert.equal((await s.getCurrencyHome()).quota.used,2);
});

test('[150 A2] paid order remains locked, copy starts without notes, costs, arrival or payment history',async t=>{
  const f=await setup(t),s=f.store;
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  const id=await order(f);
  await s.markPendingArrived({orderId:id,orderRevision:1,settingsRevision:1},(await s.getOrderArrivals(id)).items);
  await s.saveOrderInternalNote(id,1,0,'Secret');
  const costs=await s.getOrderCosts(id);
  await s.saveOrderCosts({...costs,items:costs.items.map(i=>({...i,unit:100})),freight:10});
  await s.changeStatus(id,1,'mark_paid','');
  const before=await s.getCurrencyOrder(id);
  assert.equal(typeof await s.copyOrderToDraft(id,2),'string');
  const d=await s.openCurrencyDraft();
  assert.equal(d.customerId,undefined);
  const next=await s.createCurrencyOrder(d.requestId,currencyOrderInput(d.input,d.currency));
  const detail=await s.getCurrencyOrder(next);
  assert.equal(detail.payment,null);
  assert.equal(detail.order.payment_status,'unpaid');
  assert.equal(detail.order.financial_locked_at,null);
  assert.equal((await s.getOrderInternalNote(next)).content,'');
  assert.equal((await s.getOrderCosts(next)).earnings,null);
  assert.equal((await s.getOrderArrivals(next)).pending,1);
  assert.deepEqual(await s.getCurrencyOrder(id),before);
  await assert.rejects(s.updateCurrencyOrder(id,2,currencyOrderInput(d.input,d.currency)),{code:'locked'});
});

test('[150 A2] draft conflicts, concurrent copies and stale saves cannot overwrite work',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  const draft=await s.openCurrencyDraft();
  const edited=currencyOrderInput({...draft.input,buyer:'Other'},draft.currency);
  await s.saveCurrencyDraft(draft.requestId,1,edited,0);
  const copies=await Promise.all([s.copyOrderToDraft(id,1),s.copyOrderToDraft(id,1)]);
  assert.equal(new Set([...copies,draft.requestId]).size,3);
  assert.equal((await s.openCurrencyDraft(draft.requestId)).input.buyer,'Other');
  await s.discardDraft(draft.requestId);
  assert.equal(await s.saveCurrencyDraft(draft.requestId,2,edited,1),false);
  for(const key of copies) assert.equal((await s.openCurrencyDraft(key)).input.buyer,'合成買家 Buyer');
});

test('[150 A2] stale, removed and financially inconsistent orders cannot start drafts',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  await s.changeStatus(id,1,'cancel','');
  await assert.rejects(s.copyOrderToDraft(id,1),{code:'conflict'});
  await s.manageCancelledOrder(id,2,'remove');
  await assert.rejects(s.copyOrderToDraft(id,2),{code:'missing'});
  const paid=await order(f);
  await s.changeStatus(paid,1,'mark_paid','');
  // Simulate pre-existing corruption in this isolated in-memory fixture only.
  f.db.exec('DROP TRIGGER financial_evidence_lock_update');
  f.db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('a'.repeat(64),paid);
  await assert.rejects(s.copyOrderToDraft(paid,2),{code:'locked'});
  assert.equal(await s.getCurrencyDraftInput(),null);
});

test('[150 A2] failed draft write rolls back with original request intact',async t=>{
  const f=await setup(t),s=f.store,id=await order(f),blank=await s.openCurrencyDraft();
  f.db.exec("CREATE TEMP TRIGGER stop_copy AFTER INSERT ON drafts BEGIN SELECT RAISE(ABORT,'injected'); END");
  await assert.rejects(s.copyOrderToDraft(id,1),/injected/);
  assert.equal((await s.openCurrencyDraft()).requestId,blank.requestId);
  assert.equal((await s.getCurrencyHome()).quota.used,1);
});
