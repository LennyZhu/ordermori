import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { OrderStore } from '../src/data/store.ts';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { toInput } from '../src/domain/model.ts';
import { noticeSourceKey,noticeTextBlocks } from '../src/domain/notice.ts';
import { webFinancialDigest as sha256 } from '../src/data/financialLockLedger.ts';
import { readBackupData,validateDataAsync } from '../src/backup/data.ts';
import { managementImpact } from '../src/backup/restoreReview.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { buildPaymentMessage } from '../src/domain/paymentMessage.ts';

async function setup(t,version=21) {
  const f=await fixture(version);
  t.after(()=>f.db.close());
  let now=DATE;
  const s=new OrderStore(f.adapter,f.newId,()=>now,undefined,undefined,{sha256,nonce:f.newId,nowMs:()=>0});
  return {...f,store:s,setTime:value=>{now=value;},
    month:(period='2026-10',code='HKD')=>s.getBusinessOverview(code,period),
    costs:async(id,unit,freight=0)=>{
      const base=await s.getOrderCosts(id);
      return s.saveOrderCosts({...base,freight,items:base.items.map((item,i)=>({...item,unit:Array.isArray(unit)?unit[i]:unit}))});
    }};
}

for(const code of ['HKD','CNY','TWD','JPY','KRW']) test('[A4] '+code+' quantity, discount, billed shipping, actual freight and currency isolation',async t=>{
  const f=await setup(t),s=f.store,shop=await s.getShopCurrency();
  if(code!=='HKD') await s.saveShopCurrency(shop.shopId,shop.revision,code);
  const d=await s.openCurrencyDraft(),unit=d.minorUnitDigits===0?1:100;
  const value=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'A',price:'50',quantity:'3'}],
    shipping:'custom',shippingFee:'15',discount:'5'},code);
  const id=await s.createCurrencyOrder(d.requestId,value);
  const row=await f.costs(id,20*unit,10*unit);
  assert.equal(row.goods,60*unit);
  assert.equal(row.sales,160*unit);
  assert.equal(row.earnings,90*unit);
  assert.equal(row.margin,56.25);
  assert.equal((await f.month('2026-10',code)).settled,0);
  await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
  const month=await f.month('2026-10',code);
  assert.equal(month.earnings,row.earnings);
  assert.equal(month.settled,1);
  assert.equal((await f.month('2026-10',code==='HKD'?'CNY':'HKD')).sales,0);
  assert.equal((await f.costs(id,60*unit,10*unit)).earnings,-30*unit);
  assert.equal((await f.month('2026-10',code)).earnings,-30*unit);
});

test('[A4] missing and explicit zero costs, partial completeness and stale edits',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{count:2}),other=await order(f);
  await f.costs(other,100);
  for(const oid of [id,other]) await s.changeStatus(oid,1,'mark_paid','');
  const base=await s.getOrderCosts(id);
  assert.equal(base.goods,null);
  assert.equal(base.freight,null);
  const first=await f.costs(id,[null,0],0);
  assert.equal(first.earnings,null);
  await assert.rejects(s.saveOrderCosts(base),{code:'conflict'});
  const incomplete=await f.month();
  assert.equal(incomplete.settled,2);
  assert.equal(incomplete.incomplete,1);
  assert.equal(incomplete.earnings,null);
  assert.equal(incomplete.margin,null);
  assert.equal((await f.costs(id,0,null)).earnings,null);
  const zero=await f.costs(id,0);
  assert.equal(zero.margin,100);
  assert.equal((await f.month()).incomplete,0);
});

test('[A4] effective payment, re-payment and later refund follow Hong Kong months, preserving costs',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{price:'100'});
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','error');
  assert.equal((await f.month()).settled,0);
  f.setTime('2026-10-31T16:00:00Z');
  await s.changeStatus(id,3,'mark_paid','');
  f.setTime('2026-12-02T01:00:00Z');
  await s.changeStatus(id,4,'refund','returned');
  await s.changeStatus(id,5,'cancel','');
  const result=await f.costs(id,2500,500);
  assert.equal(result.earnings,-3000);
  assert.equal(result.margin,null);
  assert.equal((await f.month()).sales,0);
  assert.equal((await f.month('2026-11')).earnings,7000);
  const refund=await f.month('2026-12');
  assert.equal(refund.settled,0);
  assert.equal(refund.refund,10000);
  assert.equal(refund.goods,0);
  assert.equal(refund.earnings,-10000);
  assert.equal(refund.rows[0].id,id);
});

for(const amount of [4000,10000]) test('[A4] credit '+amount+' is a payment source, one refund, no cost leakage',async t=>{
  const f=await setup(t),s=f.store,c=await s.saveCustomer({name:'Buyer'});
  const info={customerId:c.id,customerRevision:1,currency:'HKD'};
  await s.recordPrepayment({...info,shopId:c.shop_id,revision:0,kind:'deposit',amount:'150',date:'2026-10-01',note:'',requestId:f.newId()});
  assert.equal((await f.month()).sales,0);
  const d=await s.openCurrencyDraft(),method=await s.savePaymentLinkMethod({serviceName:'Checkout',accountName:'',confirmed:true},null);
  const value=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'A',price:'100',quantity:'1'}],
    payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/pay'}},'HKD');
  const options={customerId:c.id,credit:{...info,amount,revision:1}};
  if(amount<10000) {
    const review=await s.prepareCurrencyPaymentLinkReview({requestId:d.requestId},value,amount);
    options.paymentLinkConfirmationToken=(await s.confirmPaymentLinkReview(review.reviewId)).confirmationToken;
  }
  const id=await s.createCurrencyOrder(d.requestId,value,options);
  if(amount<10000) {
    assert.equal((await f.month()).settled,0);
    const doc=await s.getPaymentRequest(id);
    await f.costs(id,3145,567);
    const after=await s.getPaymentRequest(id);
    assert.equal(noticeSourceKey(after),noticeSourceKey(doc));
    assert.equal(buildPaymentMessage(after),buildPaymentMessage(doc));
    assert.deepEqual(noticeTextBlocks(after),noticeTextBlocks(doc));
    await s.changeStatus(id,1,'mark_paid','');
  }
  await f.costs(id,3000,500);
  assert.equal((await f.month()).earnings,6500);
  await s.changeStatus(id,2,'refund','returned');
  const month=await f.month();
  assert.equal(month.refund,10000);
  assert.equal(month.earnings,-3500);
  assert.equal(month.margin,null);
  assert.equal((await s.getPrepayments(c.id)).accounts[0].balance,15000);
});

test('[A4] item identity on reorder, deletion, quantity, rename and cancelled recovery',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{count:3});
  await f.costs(id,[100,200,300],50);
  const input=toInput(await s.getOrder(id)),[a,,c]=input.items;
  input.items=[{...c,quantity:'3'},a];
  await s.updateOrder(id,1,input);
  assert.equal((await s.getOrderCosts(id)).goods,1000);
  input.items[1]={...a,name:'Different'};
  await s.updateOrder(id,2,input);
  await s.changeStatus(id,3,'cancel','');
  await assert.rejects(f.costs(id,10),{code:'locked'});
  await s.manageCancelledOrder(id,4,'restore');
  const result=await s.getOrderCosts(id);
  assert.deepEqual(result.items.map(i=>i.unit),[300,null]);
  assert.equal(result.freight,50);
  await s.changeStatus(id,5,'cancel','');
  await s.manageCancelledOrder(id,6,'remove');
  assert.equal((await f.month()).rows.length,0);
  await assert.rejects(s.getOrderCosts(id));
});

test('[A4] atomic invalid write rollback, tampered cost rows and evidence protection',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{count:2});
  await s.changeStatus(id,1,'mark_paid','');
  const original=await readBackupData(f.adapter);
  const costs=await f.costs(id,500,350);
  for(const bad of [-1,1.25,Number.MAX_SAFE_INTEGER]) await assert.rejects(f.costs(id,[50,bad],3));
  await assert.rejects(s.saveOrderCosts({...costs,currency:'JPY'}));
  await assert.rejects(s.saveOrderCosts({...costs,items:costs.items.slice().reverse()}));
  assert.deepEqual(await s.getOrderCosts(id),costs);
  const data=await readBackupData(f.adapter);
  assert.equal(managementImpact(data,original).costs,1);
  for(const key of Object.keys(original)) if(!['order_costs','order_item_costs'].includes(key)) assert.deepEqual(data[key],original[key]);
  for(const patch of [{order_id:'wrong'},{item_id:'other'},{unit_cost:-1},{shop_id:'other'}]) {
    const altered=structuredClone(data);
    Object.assign(altered.order_item_costs[0],patch);
    await assert.rejects(validateDataAsync(altered));
  }
  f.db.exec("UPDATE status_history SET recorded_at='unknown' WHERE axis='payment'");
  await assert.rejects(f.costs(id,0));
  assert.equal((await f.month()).excluded,1);
  assert.equal((await f.month()).settled,0);
});

test('[A4] upgrading v20 does not invent costs or rewrite orders',async t=>{
  const f=await setup(t,20),id=await order(f);
  await f.store.changeStatus(id,1,'mark_paid','');
  const old=await readBackupData(f.adapter);
  await f.store.initialize();
  await f.store.initialize();
  assert.deepEqual(await readBackupData(f.adapter),old);
  assert.equal((await f.month()).incomplete,1);
});

test('[A4] matching altered dates cannot move a sale across months against permanent payment evidence',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','error');
  f.setTime('2026-11-03T00:00:00Z');
  await s.changeStatus(id,3,'mark_paid','');
  assert.equal((await f.month('2026-11')).settled,1);
  f.db.exec(`UPDATE orders SET paid_at='2026-12-03T00:00:00Z';
    UPDATE status_history SET recorded_at='2026-12-03T00:00:00Z' WHERE recorded_at='2026-11-03T00:00:00Z'`);
  const report=await f.month('2026-12');
  assert.equal(report.excluded,1);
  assert.equal(report.sales,0);
  await assert.rejects(f.costs(id,10),{code:'locked'});
});

test('[A4] backup rejects a valid item ID from a different order with no cost header',async t=>{
  const f=await setup(t),id=await order(f),other=await order(f);
  await f.costs(id,1500);
  const data=await readBackupData(f.adapter);
  data.order_item_costs[0].item_id=data.order_items.find(i=>i.order_id===other).id;
  await assert.rejects(validateDataAsync(data),{code:'cost'});
});

test('[UI 140] inclusive HK date ranges separate cross-year settlements, costs and refunds',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{price:'100'});
  await f.costs(id,2500,500);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','error');
  f.setTime('2026-12-31T15:59:59.999Z');
  await s.changeStatus(id,3,'mark_paid','');
  f.setTime('2026-12-31T16:00:00.000Z');
  await s.changeStatus(id,4,'refund','returned');
  const range=(start,end=start,code='HKD')=>s.getBusinessOverview(code,{start,end});
  assert.equal((await range('2026-10-30')).settled,0);
  const sale=await range('2026-12-31');
  assert.deepEqual([sale.sales,sale.refund,sale.goods,sale.freight,sale.earnings],[10000,0,2500,500,7000]);
  const refund=await range('2027-01-01');
  assert.deepEqual([refund.settled,refund.refund,refund.goods,refund.freight,refund.earnings],[0,10000,0,0,-10000]);
  const both=await range('2026-12-31','2027-01-01');
  assert.equal(both.rows.length,1);
  assert.equal(both.earnings,-3000);
  assert.equal((await range('2026-12-31','2027-01-01','JPY')).rows.length,0);
  await assert.rejects(range('2027-01-01','2026-12-31'));
  await assert.rejects(range('2027-01-01','2027-01-02'));
  await assert.rejects(range('2026-02-29'));
});

test('[UI 140] presets use Hong Kong today, leap days and year boundaries',async()=>{
  const {businessRange,hongKongDay}=await import('../src/domain/businessDates.ts');
  const today=hongKongDay(new Date('2024-02-29T16:00:00Z'));
  assert.equal(today,'2024-03-01');
  assert.deepEqual(businessRange('previous',today),{start:'2024-02-01',end:'2024-02-29'});
  assert.deepEqual(businessRange('previous','2027-01-04'),{start:'2026-12-01',end:'2026-12-31'});
  assert.deepEqual(businessRange('today','2027-01-04'),{start:'2027-01-04',end:'2027-01-04'});
  assert.deepEqual(businessRange('month','2027-01-04'),{start:'2027-01-01',end:'2027-01-04'});
});

async function batchRef(s,name='A'){
  const {shopId}=await s.listBatches();
  return {id:await s.saveBatch(shopId,{name,cutoff:null,expected_arrival:null}),revision:1};
}

test('[160 A7] current membership, cancellation, removal and missing costs',async t=>{
  const f=await setup(t,26),s=f.store,a=await batchRef(s),b=await batchRef(s,'B');
  const id=await order(f),other=await order(f);
  await s.assignBatch(id,1,0,null,a);
  await s.assignBatch(id,1,1,a,b);
  assert.deepEqual((await s.getBatchBusiness(a.id)).reports,[]);
  await s.assignBatch(other,1,0,null,b);
  const read=async()=> (await s.getBatchBusiness(b.id)).reports[0];
  await s.changeStatus(id,1,'mark_paid','');
  const r=await read();
  assert.deepEqual([r.sales,r.outstanding,r.pending,r.unpaid,r.incomplete,r.earnings],[11700,11700,1,1,1,null]);
  assert.deepEqual(r.rows.filter(x=>x.missing).map(x=>x.id),[id]);
  await f.costs(id,0,0);
  assert.equal((await read()).margin,100);
  await s.changeStatus(id,2,'fulfill','sent');
  assert.equal((await read()).completed,1);
  await s.changeStatus(other,1,'cancel','');
  assert.equal((await read()).outstanding,0);
  await s.manageCancelledOrder(other,2,'remove');
  assert.deepEqual((await read()).rows.map(x=>x.id),[id]);
  await assert.rejects(s.getBatchBusiness('missing'),{code:'conflict'});
});

test('[160 A7] correction, later refund and archived results preserve costs and original evidence',async t=>{
  const f=await setup(t,26),s=f.store,b=await batchRef(s),id=await order(f);
  await s.assignBatch(id,1,0,null,b);
  await f.costs(id,4000,1000);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','error');
  const read=async()=> (await s.getBatchBusiness(b.id)).reports[0];
  assert.equal((await read()).sales,0);
  await s.changeStatus(id,3,'mark_paid','');
  await s.changeBatch(b.id,1,'close');
  assert.equal((await read()).earnings,6700);
  f.setTime('2027-01-01T01:00:00Z');
  await s.changeStatus(id,4,'refund','returned');
  await s.changeStatus(id,5,'cancel','');
  await s.changeBatch(b.id,2,'archive');
  const before=await readBackupData(f.adapter,sha256);
  const r=await read();
  assert.deepEqual([r.sales,r.refund,r.refunded,r.net,r.earnings,r.margin],[11700,11700,1,0,-5000,null]);
  assert.deepEqual(await readBackupData(f.adapter,sha256),before);
  f.db.exec("DROP TRIGGER financial_evidence_lock_update;UPDATE financial_locks SET snapshot_hash=printf('%064d',0)");
  const invalid=await read();
  assert.deepEqual([invalid.excluded,invalid.sales,invalid.rows.length],[1,0,0]);
});

test('[160 A7] batch sales and direct costs never mix currencies',async t=>{
  const f=await setup(t,26),s=f.store,b=await batchRef(s);
  for(const code of ['HKD','CNY','TWD','JPY','KRW']){
    const shop=await s.getShopCurrency();
    if(code!=='HKD') await s.saveShopCurrency(shop.shopId,shop.revision,code);
    const d=await s.openCurrencyDraft(null,b),unit=d.minorUnitDigits===0?1:100;
    const value=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'A',price:'50',quantity:'3'}],
      shipping:'custom',shippingFee:'15',discount:'5'},code);
    const id=await s.createCurrencyOrder(d.requestId,value);
    await f.costs(id,20*unit,10*unit);
    await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
  }
  const {reports}=await s.getBatchBusiness(b.id);
  assert.equal(reports.length,5);
  for(const r of reports){
    const unit=['HKD','CNY','TWD'].includes(r.currency)?100:1;
    assert.deepEqual([r.settled,r.sales,r.earnings],[1,160*unit,90*unit]);
  }
});
