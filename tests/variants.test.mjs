import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput, evaluateCurrencyOrder } from '../src/domain/currencyOrder.ts';
import { appendCurrencyCatalogProduct } from '../src/domain/catalog.ts';
import { toInput } from '../src/domain/model.ts';
import { buildNotice, noticeSourceKey, noticeTextBlocks } from '../src/domain/notice.ts';
import { trackedEdits } from '../src/ui/arrivalPresentation.ts';
import { webFinancialDigest as digest } from '../src/data/financialLockLedger.ts';
import { readBackupData, replaceData, validateDataAsync } from '../src/backup/data.ts';
import { reviewRestore } from '../src/backup/restoreReview.ts';

async function setup(t,version=24) {
  const f=await fixture(version);
  t.after(()=>f.db.close());
  return f;
}

for(const currency of ['HKD','CNY','TWD','JPY','KRW']) test('[160] '+currency+' distinct variants, draft persistence, catalog isolation and order duplication',async t=>{
  const {store:s}=await setup(t),shop=await s.getShopCurrency();
  if(currency!=='HKD') await s.saveShopCurrency(shop.shopId,shop.revision,currency);
  const d=await s.openCurrencyDraft();
  const product={version:1,currency,minorUnitDigits:d.minorUnitDigits,name:'Tee',price:'25'};
  const black=await s.saveCurrencyProduct({...product,variant:' Black / M '});
  const blue=await s.saveCurrencyProduct({...product,variant:'Blue / L'});
  await assert.rejects(s.saveCurrencyProduct({...product,variant:'black / m'}),{code:'product_duplicate'});
  assert.deepEqual((await s.listCurrencyProducts(currency,'BLACK')).map(p=>p.id),[black]);
  let input={...d.input,buyer:'Buyer'};
  for(const id of [black,blue]) input=appendCurrencyCatalogProduct(input,await s.getCurrencyProduct(id),randomUUID(),currency);
  await s.saveCurrencyDraft(d.requestId,1,currencyOrderInput(input,currency),d.editSeq);
  const saved=await s.openCurrencyDraft(d.requestId);
  assert.deepEqual(saved.input.items.map(i=>i.variant),['Black / M','Blue / L']);
  const id=await s.createCurrencyOrder(saved.requestId,currencyOrderInput(saved.input,currency));
  await s.saveCurrencyProduct({...product,variant:'Red'},{id:black,revision:1});
  const detail=await s.getCurrencyOrder(id);
  assert.deepEqual(detail.items.map(i=>i.variant_snapshot),['Black / M','Blue / L']);
  assert.equal(detail.order.total_cents,50*10**d.minorUnitDigits);
  const copy=await s.openCurrencyDraft(await s.copyOrderToDraft(id,1));
  assert.deepEqual(copy.input.items.map(i=>i.variant),['Black / M','Blue / L']);
});

test('[160] tracked variant change requires exact confirmation and resets cost without changing identity',async t=>{
  const {store:s}=await setup(t),settings=await s.getShopArrivalSettings();
  await s.saveShopArrivalSettings(settings.shopId,settings.revision,true);
  const id=await order({store:s}),detail=await s.getOrder(id),input=toInput(detail);
  const row=input.items[0];
  await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},row.id,1,'arrived');
  const base=await s.getOrderCosts(id);
  await s.saveOrderCosts({...base,freight:20,items:base.items.map(i=>({...i,unit:100}))});
  const original=buildNotice(await s.getNoticeContext(id));
  row.variant='M';
  const confirmation=trackedEdits(detail.items,(await s.getOrderArrivals(id)).items,1,input.items);
  row.variant='L';
  await assert.rejects(s.updateOrder(id,1,input,{arrivalConfirmation:confirmation}),{code:'arrival_reset'});
  assert.equal((await s.getOrderCosts(id)).goods,100);
  assert.equal((await s.getOrderArrivals(id)).arrived,1);
  row.variant='M';
  await s.updateOrder(id,1,input,{arrivalConfirmation:confirmation});
  assert.equal((await s.getOrder(id)).items[0].id,row.id);
  assert.equal((await s.getOrderCosts(id)).items[0].unit,null);
  assert.equal((await s.getOrderArrivals(id)).pending,1);
  const updated=buildNotice(await s.getNoticeContext(id));
  assert.notEqual(noticeSourceKey(updated),noticeSourceKey(original));
  assert.equal(noticeTextBlocks(updated)['item-0-name'],row.name+' · M');
});

test('[160] old paid item keeps its evidence and notice through v23 upgrade',async t=>{
  const f=await setup(t,23),id=await order(f),s=f.store;
  const unpaid=await order(f);
  const key=noticeSourceKey(buildNotice(await s.getNoticeContext(unpaid)));
  await s.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter,digest);
  await s.initialize();
  assert.deepEqual(await readBackupData(f.adapter,digest),before);
  assert.equal((await s.getOrder(id)).items[0].variant_snapshot,'');
  assert.equal(noticeSourceKey(buildNotice(await s.getNoticeContext(unpaid))),key);
  const paid=await s.getNoticeContext(id);
  assert.throws(()=>buildNotice(paid),{code:'notice'});
});

test('[160] paid variants survive replacement and reject snapshot tampering',async t=>{
  const f=await setup(t),s=f.store,target=await setup(t);
  const id=await order(f),input=toInput(await s.getOrder(id));
  input.items[0].variant='01';
  await s.updateOrder(id,1,input);
  await s.changeStatus(id,2,'mark_paid','');
  assert.throws(()=>f.db.exec("UPDATE order_items SET variant_snapshot='02'"));
  const data=await readBackupData(f.adapter,digest);
  const review=await reviewRestore(await readBackupData(target.adapter,digest),data,digest);
  await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,digest,{review,confirmed:true});
  assert.equal((await target.store.getOrder(id)).items[0].variant_snapshot,'01');
  data.order_items[0].variant_snapshot='02';
  await assert.rejects(validateDataAsync(data,digest),{code:'backup'});
});

test('[160] empty, malformed and excessive variants',async t=>{
  const {store:s}=await setup(t),d=await s.openCurrencyDraft();
  const form=variant=>currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'Tee',price:'1',quantity:'1',variant}]},'HKD');
  assert.equal(evaluateCurrencyOrder(form('   ')).items[0].variant,undefined);
  for(const bad of ['A\nB','x'.repeat(61),1]) assert.throws(()=>evaluateCurrencyOrder(form(bad)));
});
