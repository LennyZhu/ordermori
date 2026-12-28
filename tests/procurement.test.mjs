import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, DATE } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { procurement, procurementText } from '../src/domain/procurement.ts';
import { readBackupData } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';

const all={paidOnly:false,pendingOnly:false,search:''};
async function setup(t){
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  const {shopId}=await s.listBatches();
  const add=async()=>({id:await s.saveBatch(shopId,{name:'Private batch',cutoff:null,expected_arrival:null}),revision:1});
  const batch=await add();
  async function create(items,ref=batch,currency='HKD'){
    let d=await s.openCurrencyDraft(null,ref);
    if(currency!==d.currency)d=await s.changeDraftCurrency(d.requestId,0,currencyOrderInput(d.input,d.currency),currency);
    return s.createCurrencyOrder(d.requestId,currencyOrderInput({...d.input,buyer:'Private buyer',note:'Private note',
      items:items.map(([name,variant,q],i)=>({id:String(i),name,variant,price:String(i+10),quantity:String(q)}))},currency));
  }
  const read=()=>s.batchProcurement(batch.id);
  return {...f,s,shopId,add,batch,create,read};
}

test('physical units combine repeated lines across prices and currencies, but preserve variants and order identities',async t=>{
  const {create,read,s}=await setup(t);
  const first=await create([['Tea','M',2],['Tea','M',3],['Tea','L',1],['Tea · M','',4]]);
  for(const currency of ['JPY','CNY','TWD','KRW'])await create([['Tea','M',1]],undefined,currency);
  await s.changeStatus(first,1,'mark_paid','');
  const source=await read(),summary=procurement(source,all);
  assert.equal(summary.orderCount,5);
  assert.equal(summary.quantity,14);
  assert.equal(summary.products.length,3);
  const m=summary.products.find(p=>p.variant==='M');
  assert.equal(m.quantity,9);
  assert.equal(m.orders.size,5);
  assert.equal(m.orders.get(first).quantity,5);
  const paid=procurement(source,{...all,search:' tea ',paidOnly:true});
  assert.equal(paid.quantity,10);
  assert.equal(paid.orderCount,1);
  assert.equal(procurementText([m]),'Tea 【M】 × 9');
  assert.doesNotMatch(procurementText(summary.products),/Private|OM-|HK\$|JPY/);
});

test('pending scope excludes untracked, arrived and unavailable units and combines with payment and variant search',async t=>{
  const {s,shopId,create,read}=await setup(t);
  await create([['Tea','green',4]]);
  await s.saveShopArrivalSettings(shopId,0,true);
  const id=await create([['Tea','green',3],['Tea','green',5],['Tea','green',2]]);
  await create([['Tea','green',7]]);
  const {items}=await s.getOrder(id);
  const target={orderId:id,orderRevision:1,settingsRevision:1};
  await s.setItemArrivalStatus(target,items[0].id,1,'arrived');
  await s.setItemArrivalStatus(target,items[1].id,1,'out_of_stock');
  await s.changeStatus(id,1,'mark_paid','');
  const source=await read(),group=procurement(source,all).products[0];
  assert.deepEqual(group.counts,{untracked:4,arrived:3,out_of_stock:5,pending:9});
  const filter={paidOnly:true,pendingOnly:true,search:'GREEN'};
  assert.equal(procurement(source,filter).quantity,2);
  assert.equal(procurement(source,{...filter,search:'blue'}).products.length,0);
  await s.saveShopArrivalSettings(shopId,1,false);
  assert.equal(procurement(await read(),filter).quantity,10);
});

test('summary follows reassignment, cancellation, removal, fulfillment and refund without modifying orders',async t=>{
  const {s,adapter,batch,add,create,read}=await setup(t);
  const other=await add(),items=[['Tea','',1]];
  await create(items,other);
  await create(items,null);
  await s.openCurrencyDraft(null,batch);
  const moved=await create(items);
  await s.assignBatch(moved,1,1,batch,other);
  const cancelled=await create(items);
  await s.changeStatus(cancelled,1,'cancel','');
  assert.equal((await read()).lines.length,0);
  await s.manageCancelledOrder(cancelled,2,'restore');
  assert.equal((await read()).lines.length,1);
  await s.changeStatus(cancelled,3,'cancel','');
  await s.manageCancelledOrder(cancelled,4,'remove');
  for(const action of ['fulfill','refund']){
    const id=await create(items);
    await s.changeStatus(id,1,'mark_paid','');
    await s.changeStatus(id,2,action,'Reason');
  }
  const kept=await create(items);
  await s.changeBatch(batch.id,1,'close');
  await s.changeBatch(batch.id,2,'archive');
  const before=await readBackupData(adapter,webFinancialDigest);
  assert.deepEqual((await read()).lines.map(l=>l.orderId),[kept]);
  assert.deepEqual(await readBackupData(adapter,webFinancialDigest),before);
});

test('batch lookup is scoped to active shop and loads all lines with a single list query',async t=>{
  const {db,adapter,create,read}=await setup(t);
  for(let i=0;i<4;i++)await create([['Tea','',2]]);
  let calls=0;
  const original=adapter.all;
  adapter.all=(...args)=>{calls++;return original(...args);};
  assert.equal((await read()).lines.length,4);
  assert.equal(calls,1);
  db.prepare("INSERT INTO shops(id,name,description,updated_at) VALUES('other','Other','',?)").run(DATE);
  db.exec("UPDATE app_state SET active_shop_id='other'");
  await assert.rejects(read(),{code:'conflict'});
});
