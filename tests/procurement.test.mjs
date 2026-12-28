import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, DATE } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { planBatchArrival, procurement, procurementText } from '../src/domain/procurement.ts';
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

async function tracked(t){
  const f=await setup(t);
  await f.s.saveShopArrivalSettings(f.shopId,0,true);
  return f;
}
const target=orderId=>({orderId,orderRevision:1,settingsRevision:1});
const readData=f=>readBackupData(f.adapter,webFinancialDigest);

test('closed batch marks one exact variant across orders, skipping other statuses and historical lines',async t=>{
  const f=await setup(t),{s,shopId,batch,create,read,add}=f;
  const tea=['Tea','M',3];
  await create([tea]);
  await s.saveShopArrivalSettings(shopId,0,true);
  const first=await create([tea,tea,tea,tea,['Tea','L',1],['Tea · M','',2]]);
  const second=await create([tea],batch,'JPY');
  const outside=await create([tea],await add());
  const {items}=await s.getOrder(first);
  await s.setItemArrivalStatus(target(first),items[0].id,1,'arrived');
  await s.setItemArrivalStatus(target(first),items[1].id,1,'out_of_stock');
  await s.changeStatus(first,1,'mark_paid','');
  await s.changeBatch(batch.id,1,'close');
  const source=await read();
  const group=procurement(source,all).products.find(p=>p.variant==='M');
  const plan=planBatchArrival(source,all,group.key);
  assert.equal(plan.orderCount,2);
  assert.equal(plan.lines.length,3);
  assert.equal(plan.quantity,9);
  const before=await readData(f);
  await s.markBatchArrival(plan,'arrived');
  const after=await readData(f);
  const changed=new Set(plan.lines.map(line=>line.itemId));
  assert.deepEqual({...after,order_item_arrivals:before.order_item_arrivals},before);
  assert.deepEqual(after.order_item_arrivals.map(a=>({...a})),before.order_item_arrivals.map(a=>changed.has(a.item_id)
    ? {...a,status:'arrived',revision:a.revision+1}:{...a}));
  assert.equal((await s.getOrderArrivals(second)).items[0].status,'arrived');
  assert.equal((await s.getOrderArrivals(outside)).items[0].status,'pending');
  assert.deepEqual(procurement(await read(),all).progress,{arrived:4,out_of_stock:1,untracked:1,pending:2});
  await assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'conflict'});
});

test('out of stock is limited to one variant, paid scope and pending lines, without a refund',async t=>{
  const f=await tracked(t),{s,create,read}=f;
  const items=[['Mask','Blue',2],['Mask','Red',1]];
  const id=await create(items);
  await create(items);
  await s.changeStatus(id,1,'mark_paid','');
  const source=await read(),filter={paidOnly:true,pendingOnly:true,search:'blue'};
  const product=procurement(source,filter).products[0];
  const plan=planBatchArrival(source,filter,product.key);
  await assert.rejects(s.markBatchArrival(planBatchArrival(source,filter,null),'out_of_stock'));
  await assert.rejects(s.markBatchArrival(plan,'pending'));
  const before=await readData(f);
  await s.markBatchArrival(plan,'out_of_stock');
  const after=await readData(f);
  assert.deepEqual({...after,order_item_arrivals:before.order_item_arrivals},before);
  assert.deepEqual((await read()).lines.map(line=>line.status),['out_of_stock','pending','pending','pending']);
  assert.equal(procurement(await read(),filter).quantity,0);
  await s.markBatchArrival(planBatchArrival(await read(),{...all,search:'RED'},null),'arrived');
  assert.deepEqual((await read()).lines.map(line=>line.status),['out_of_stock','pending','arrived','arrived']);
});

test('batch arrival rejects stale scopes, identity changes, forged snapshots and toggled tracking',async t=>{
  const {s,create,read,batch,shopId,add}=await tracked(t);
  const id=await create([['A','',1]]),other=await add();
  const preview=async()=>planBatchArrival(await read(),all,null);
  const stale=plan=>assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'conflict'});
  const original=await preview();
  for(const key of ['itemId','orderRevision','arrivalRevision','linkRevision','variant','quantity']){
    const forged=structuredClone(original);
    forged.lines[0][key]='invalid';
    await stale(forged);
  }
  await stale({...original,shopId:'another'});
  await stale({...original,batchId:other.id});
  await s.assignBatch(id,1,1,batch,other);
  await s.assignBatch(id,1,2,other,batch);
  await stale(original);
  const prior=await preview();
  await create([['A','',1]]);
  await stale(prior);
  const plan=await preview();
  await s.saveShopArrivalSettings(shopId,1,false);
  await assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'locked'});
  await s.saveShopArrivalSettings(shopId,2,true);
  await stale(plan);
  const current=await preview();
  await s.changeBatch(batch.id,1,'archive');
  await assert.rejects(s.markBatchArrival(current,'arrived'),{code:'locked'});
  await s.changeBatch(batch.id,2,'restore');
  await stale(current);
  assert.ok((await read()).lines.every(line=>line.status==='pending'));
});

test('confirmation cannot include newly cancelled, refunded or fulfilled orders or override an arrival correction',async t=>{
  const {s,create,read}=await tracked(t);
  const createOne=()=>create([['A','',1]]);
  const kept=await createOne();
  for(const action of ['cancel','refund','fulfill']){
    const id=await createOne();
    if(action!=='cancel')await s.changeStatus(id,1,'mark_paid','');
    const plan=planBatchArrival(await read(),all,null);
    await s.changeStatus(id,action==='cancel'?1:2,action,'Reason');
    await assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'conflict'});
  }
  const plan=planBatchArrival(await read(),all,null);
  assert.equal(plan.lines.length,1);
  const item=plan.lines[0].itemId;
  await s.setItemArrivalStatus(target(kept),item,1,'arrived');
  await s.setItemArrivalStatus(target(kept),item,2,'pending');
  await assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'conflict'});
});

test('batch update rolls back earlier rows on late failure and rejects damaged payment evidence',async t=>{
  const f=await tracked(t),{s,create,read,db}=f;
  await create([['A','',2]]);
  const id=await create([['B','',3]]);
  await s.changeStatus(id,1,'mark_paid','');
  const plan=planBatchArrival(await read(),all,null),before=await readData(f);
  db.exec(`CREATE TRIGGER fail_second BEFORE UPDATE ON order_item_arrivals
    WHEN EXISTS(SELECT 1 FROM order_item_arrivals WHERE status='arrived')
    BEGIN SELECT RAISE(ABORT,'injected failure'); END`);
  await assert.rejects(s.markBatchArrival(plan,'arrived'),/injected failure/);
  assert.deepEqual(await readData(f),before);
  db.exec('DROP TRIGGER fail_second; DROP TRIGGER financial_evidence_lock_update');
  db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('a'.repeat(64),id);
  await assert.rejects(s.markBatchArrival(plan,'arrived'),{code:'locked'});
  assert.ok((await read()).lines.every(line=>line.status==='pending'));
});
