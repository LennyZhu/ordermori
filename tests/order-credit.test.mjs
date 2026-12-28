import { arrivalMessage } from '../src/domain/arrivalNotice.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture,DATE } from './helpers/notice-bilingual.mjs';
import { OrderStore } from '../src/data/store.ts';
import { webFinancialDigest as sha256 } from '../src/data/financialLockLedger.ts';
import { reversible } from '../src/data/prepayments.ts';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { editable, availableActions } from '../src/domain/model.ts';
import { noticeTextBlocks, noticeSourceKey } from '../src/domain/notice.ts';
import { buildPaymentMessage } from '../src/domain/paymentMessage.ts';
import { readBackupData, validateDataAsync } from '../src/backup/data.ts';

async function setup(t,currency='HKD',version=20) {
  const {db,adapter,newId}=await fixture(version);
  t.after(()=>db.close());
  const s=new OrderStore(adapter,newId,()=>DATE,undefined,undefined,{nonce:randomUUID,nowMs:()=>0,sha256});
  const shop=await s.getShopCurrency();
  if(currency!=='HKD') await s.saveShopCurrency(shop.shopId,shop.revision,currency);
  const c=await s.saveCustomer({name:'Buyer',note:'PRIVATE'});
  const deposit=revision=>s.recordPrepayment({customerId:c.id,shopId:c.shop_id,customerRevision:1,currency,
    revision,kind:'deposit',amount:'150',date:'2026-10-28',requestId:randomUUID(),note:'SECRET'});
  await deposit(0);
  if(version<20) await s.initialize();
  const d=await s.openCurrencyDraft();
  const value=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'Test',quantity:'1',price:'100'}]},currency);
  const unit=value.minorUnitDigits===0?1:100;
  const account=async()=> (await s.getPrepayments(c.id)).accounts.find(a=>a.currency===currency);
  const create=(amount=40*unit,extra={},token)=>s.createCurrencyOrder(d.requestId,value,{customerId:c.id,
    credit:{customerId:c.id,currency,customerRevision:1,revision:1,amount,...extra},paymentLinkConfirmationToken:token});
  const change=async(id,action)=>s.changeCurrencyOrderStatus(id,(await s.getCurrencyOrder(id)).order.revision,action,'Reason');
  return {db,adapter,s,c,account,create,unit,value,d,change,deposit};
}

for(const code of ['HKD','CNY','TWD','JPY','KRW']) test('[A3] '+code+' full credit settles once and only full refund restores it',async t=>{
  const {s,create,account,unit,change,adapter}=await setup(t,code);
  const id=await create(100*unit);
  assert.equal(await create(100*unit),id);
  const {order,payment}=await s.getCurrencyOrder(id);
  assert.equal(order.payment_status,'paid');
  assert.equal(order.prepaid_minor,100*unit);
  assert.equal(order.total_cents,100*unit);
  assert.ok(order.financial_locked_at);
  assert.equal(payment,null);
  assert.ok(!availableActions(order).includes('correct_payment'));
  await assert.rejects(change(id,'correct_payment'));
  await assert.rejects(s.getPaymentRequest(id));
  assert.equal((await account()).balance,50*unit);
  await change(id,'refund');
  await assert.rejects(change(id,'refund'));
  await change(id,'cancel');
  const a=await account();
  assert.equal(a.balance,150*unit);
  assert.deepEqual(a.entries.map(e=>e.kind),['return','apply','deposit']);
  assert.equal(a.entries[0].original_id,a.entries[1].id);
  assert.equal(reversible(a,a.entries[0]),0);
  await validateDataAsync(await readBackupData(adapter,sha256),sha256);
});

test('[A3] v19 balance, partial lock, external correction and cancellation',async t=>{
  const {db,s,create,account,change,value,adapter}=await setup(t,'HKD',19);
  const id=await create();
  const {order}=await s.getCurrencyOrder(id);
  assert.equal(order.payment_status,'unpaid');
  assert.equal(editable(order),false);
  await assert.rejects(s.updateCurrencyOrder(id,order.revision,value));
  for(const sql of ['DELETE FROM order_items','DELETE FROM order_customers','UPDATE orders SET total_cents=2',
    'DELETE FROM order_credit_events','UPDATE order_credit_events SET delta=-5']) assert.throws(()=>db.exec(sql));
  await change(id,'mark_paid');
  await change(id,'correct_payment');
  assert.equal((await account()).balance,11000);
  await change(id,'cancel');
  assert.equal((await account()).balance,15000);
  await assert.rejects(s.manageCancelledOrder(id,(await s.getCurrencyOrder(id)).order.revision,'restore'));
  await validateDataAsync(await readBackupData(adapter,sha256),sha256);
});

test('[A3] insufficient balance, overpayment, invalid customer, stale revision and wrong currency fail closed',async t=>{
  const {s,account,create,db,deposit,value}=await setup(t);
  for(const amount of [0,-5,0.5,Number.NaN,10001]) await assert.rejects(create(amount));
  for(const extra of [{customerId:'other'},{currency:'JPY'},{customerRevision:2},{revision:0}]) await assert.rejects(create(10,extra));
  value.input.items[0].price='200';
  await assert.rejects(create(16000));
  await deposit(1);
  await assert.rejects(create());
  assert.equal((await account()).balance,30000);
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM quota_events').get().n,0);
  assert.ok(await s.openCurrencyDraft());
});

test('[A3] rollback on late creation and refund failure, then external correction, repayment and exact return',async t=>{
  const {db,create,account,change,s}=await setup(t);
  db.exec("CREATE TRIGGER fail BEFORE UPDATE ON app_state BEGIN SELECT RAISE(ABORT,'fail'); END");
  await assert.rejects(create());
  assert.equal((await account()).revision,1);
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n,0);
  db.exec('DROP TRIGGER fail');
  const id=await create();
  for(const action of ['mark_paid','correct_payment','mark_paid']) await change(id,action);
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON status_history BEGIN SELECT RAISE(ABORT,'fail'); END");
  await assert.rejects(change(id,'refund'));
  assert.equal((await account()).balance,11000);
  assert.equal((await s.getCurrencyOrder(id)).order.payment_status,'paid');
  db.exec('DROP TRIGGER fail');
  await change(id,'refund');
  assert.equal((await account()).balance,15000);
  assert.equal((await s.getCurrencyOrder(id)).order.refunded_amount_cents,10000);
});

for(const code of ['HKD','CNY','JPY']) test('[A3] '+code+' review binds net, copy and PNG exclude account data',async t=>{
  const {s,value,d,unit,account,create,adapter}=await setup(t,code);
  const method=await s.savePaymentLinkMethod({serviceName:'Example',accountName:'',confirmed:true},null);
  value.input.payment={...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/pay'};
  const review=await s.prepareCurrencyPaymentLinkReview({requestId:d.requestId},value,40*unit);
  assert.equal(review.totalMinor,60*unit);
  const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
  await assert.rejects(create(39*unit,{},confirmationToken));
  assert.equal((await account()).revision,1);
  const id=await create(40*unit,{},confirmationToken);
  const doc=await s.getPaymentRequest(id);
  assert.equal(doc.payment.confirmation.totalMinor,60*unit);
  const blocks=noticeTextBlocks(doc);
  assert.match(blocks.total,/60/);
  assert.match(blocks.credit,/40/);
  assert.match(blocks.gross,/100/);
  const text=buildPaymentMessage(doc);
  assert.match(text,/100.*\n.*40.*\n.*60/);
  assert.doesNotMatch(text+noticeSourceKey(doc),/SECRET|PRIVATE|balance_after|customer_id/);
  await validateDataAsync(await readBackupData(adapter,sha256),sha256);
});

test('[A3] duplicate requests cannot misreport a new allocation or pay a historical order retroactively',async t=>{
  const {s,d,value,account,create,c}=await setup(t);
  const id=await s.createCurrencyOrder(d.requestId,value,{customerId:c.id});
  await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
  await assert.rejects(create(),{code:'conflict'});
  assert.equal((await account()).revision,1);
  assert.equal((await s.getCurrencyOrder(id)).order.prepaid_minor,undefined);
  const second=await setup(t);
  const results=await Promise.allSettled([second.create(2000),second.create(3000)]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected']);
  assert.equal((await second.account()).balance,13000);
  assert.equal((await second.account()).revision,2);
});

async function previewDatabase(t) {
  const f=await fixture(19);
  t.after(()=>f.db.close());
  const {CREDIT_MIGRATION}=await import('../src/data/orderCredit.ts');
  const sql=CREDIT_MIGRATION.sql
    .replace('snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), ','')
    .replace(/CREATE TRIGGER credit_(apply|return|identity) [\s\S]*? END;/g,'');
  f.db.exec(sql+' PRAGMA user_version=20');
  return f;
}

test('[A3] early v20 fails at confirmation, then startup repairs only empty credit storage and preserves the draft',async t=>{
  const {db,store:s,adapter}=await previewDatabase(t);
  const c=await s.saveCustomer({name:'Buyer'});
  const customerId=c.id;
  await s.recordPrepayment({customerId,shopId:c.shop_id,customerRevision:1,currency:'HKD',revision:0,
    kind:'deposit',amount:'300',date:'2026-10-01',requestId:'deposit',note:''});
  const d=await s.openCurrencyDraft();
  const value=currencyOrderInput({...d.input,buyer:'Buyer',items:[{id:'a',name:'Test',quantity:'1',price:'100'}]},'HKD');
  await s.saveCurrencyDraft(d.requestId,1,{...value,customerId});
  const create=()=>s.createCurrencyOrder(d.requestId,value,{customerId,credit:{customerId,currency:'HKD',customerRevision:1,revision:1,amount:10000}});
  await assert.rejects(create(),/no column named snapshot_hash/);
  assert.equal(db.prepare('SELECT count(*) n FROM orders').get().n,0);
  await s.initialize();
  await s.initialize();
  assert.equal((await s.openCurrencyDraft()).requestId,d.requestId);
  assert.equal((await s.getPrepayments(customerId)).accounts[0].balance,30000);
  const id=await create();
  assert.equal((await s.getCurrencyOrder(id)).order.payment_status,'paid');
  assert.equal((await s.getPrepayments(customerId)).accounts[0].balance,20000);
  const data=await readBackupData(adapter,sha256);
  assert.equal(data.order_credit_events.length,1);
  assert.equal(data.quota_events.length,1);
  const reference=await fixture();
  try {
    const schema=db=>db.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all();
    assert.deepEqual(schema(db),schema(reference.db));
  } finally {reference.db.close();}
});

test('[A3] preview repair refuses unknown guards and rolls back interrupted DDL',async t=>{
  const {db,adapter,store}=await previewDatabase(t);
  const schema=()=>db.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all();
  const original=schema();
  const exec=adapter.exec;
  adapter.exec=async sql=>{
    if(sql.includes('CREATE TABLE order_credit_events')) throw Error('interrupted');
    await exec(sql);
  };
  await assert.rejects(store.initialize(),/interrupted/);
  assert.deepEqual(schema(),original);
  adapter.exec=exec;
  db.exec('DROP TRIGGER credit_manual');
  const damaged=schema();
  await assert.rejects(store.initialize(),{code:'data'});
  assert.deepEqual(schema(),damaged);
});

test('[150 A2] copying a credited order never reuses its payment link, confirmation or balance debit',async t=>{
  const {s,value,d,account,create}=await setup(t,'HKD',21);
  const method=await s.savePaymentLinkMethod({serviceName:'Example',accountName:'',confirmed:true},null);
  value.input.payment={...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/private'};
  const review=await s.prepareCurrencyPaymentLinkReview({requestId:d.requestId},value,4000);
  const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
  const id=await create(4000,{},confirmationToken);
  const before=await account(),notice=await s.getPaymentRequest(id);
  assert.equal(typeof await s.copyOrderToDraft(id,1),'string');
  const draft=await s.openCurrencyDraft();
  assert.equal(draft.input.payment,null);
  assert.doesNotMatch(JSON.stringify(draft.input),/checkout.example.invalid/);
  const next=await s.createCurrencyOrder(draft.requestId,currencyOrderInput(draft.input,draft.currency));
  const detail=await s.getCurrencyOrder(next);
  assert.equal(detail.order.total_cents,10000);
  assert.equal(detail.order.prepaid_minor??0,0);
  assert.equal(detail.payment,null);
  assert.deepEqual(await account(),before);
  assert.deepEqual(await s.getPaymentRequest(id),notice);
});

for(const code of ['HKD','CNY','TWD','JPY','KRW']) test('[160 A1B] '+code+' confirmation shows applied balance and actual remaining due',async t=>{
  for(const amount of [40,100]){
    const {s,unit,create,change,account}=await setup(t,code,24);
    const id=await create(amount*unit),before=await account();
    const preview=async()=>s.getOrderConfirmation(id,(await s.getCurrencyOrder(id)).order.revision,
      {locale:'en',template:'soft',removeBranding:false});
    const doc=await preview(),blocks=noticeTextBlocks(doc);
    assert.equal(doc.paid,amount===100);
    assert.equal(doc.prepaidCents,amount*unit);
    assert.equal(doc.totalCents,100*unit);
    assert.ok(blocks.gross.includes('100'));
    assert.ok(blocks.credit.includes(String(amount)));
    assert.ok(blocks.total.endsWith((100-amount)+(unit===1?'':'.00')));
    assert.deepEqual(await account(),before);
    if(amount===40){
      await change(id,'mark_paid');
      const paid=noticeTextBlocks(await preview());
      assert.ok(paid.total.endsWith(unit===1?'0':'0.00'));
      assert.ok(paid.title.includes('Paid'));
    }
    await change(id,'refund');
    await assert.rejects(preview());
  }
});

test('batch assignment and full credit commit together, including failures after the debit',async t=>{
  const {s,db,d,create,account,adapter}=await setup(t,'HKD',26);
  const {shopId}=await s.listBatches();
  const id=await s.saveBatch(shopId,{name:'Group',cutoff:null,expected_arrival:null});
  const batch={id,revision:1};
  await s.saveCurrencyDraft(d.requestId,1,{...currencyOrderInput(d.input,'HKD'),batch},0);
  const before=await readBackupData(adapter,sha256);
  db.exec("CREATE TRIGGER stop_commit BEFORE UPDATE OF created_count ON app_state BEGIN SELECT RAISE(ABORT,'stop'); END");
  await assert.rejects(create(10000),/stop/);
  assert.deepEqual(await readBackupData(adapter,sha256),before);
  db.exec('DROP TRIGGER stop_commit');
  await s.changeBatch(id,1,'close');
  await assert.rejects(create(10000),{code:'conflict'});
  assert.equal((await account()).balance,15000);
  await s.changeBatch(id,2,'reopen');
  await s.saveCurrencyDraft(d.requestId,2,{...currencyOrderInput(d.input,'HKD'),batch:{id,revision:3}},1);
  const orderId=await create(10000);
  assert.equal((await s.orderBatch(orderId)).batch.id,id);
  assert.equal((await account()).balance,5000);
  await s.assignBatch(orderId,(await s.getCurrencyOrder(orderId)).order.revision,1,{id,revision:3},null);
  assert.equal((await account()).balance,5000);
});

for(const currency of ['HKD','CNY','TWD','JPY','KRW']) test('ready orders respect full and partial prepayment in '+currency,async t=>{
  for(const full of [true,false]){
    const {s,unit,create,change,account}=await setup(t,currency,26);
    await s.saveShopArrivalSettings('synthetic-shop',0,true);
    const id=await create((full?100:40)*unit);
    const snapshot=await s.getOrderArrivals(id);
    await s.markPendingArrived({orderId:id,orderRevision:snapshot.orderRevision,settingsRevision:1},snapshot.items);
    const ready=async()=> (await s.getArrivalSummaries(true)).get(id).ready;
    assert.equal(await ready(),full);
    if(!full)await change(id,'mark_paid');
    assert.equal(await ready(),true);
    assert.equal((await account()).balance,(full?50:110)*unit);
    await change(id,'refund');
    assert.equal(await ready(),false);
    assert.equal((await account()).balance,150*unit);
  }
});

for(const applied of [40,100]) test('[160 A7] batch credit '+applied+' counts sale and refund exactly once',async t=>{
  const {s,c,unit,create,change,account}=await setup(t,'HKD',26);
  const batch=await s.saveBatch(c.shop_id,{name:'A',cutoff:null,expected_arrival:null});
  const id=await create(applied*unit);
  await s.assignBatch(id,(await s.getCurrencyOrder(id)).order.revision,0,null,{id:batch,revision:1});
  const read=async()=> (await s.getBatchBusiness(batch)).reports[0];
  if(applied<100){
    const partial=await read();
    assert.deepEqual([partial.sales,partial.outstanding,partial.incomplete],[0,60*unit,0]);
    await change(id,'mark_paid');
  }
  const paid=await read();
  assert.deepEqual([paid.sales,paid.outstanding,paid.settled],[100*unit,0,1]);
  await change(id,'refund');
  const balance=await account(),r=await read();
  assert.deepEqual([r.refund,r.net,r.excluded],[100*unit,0,0]);
  assert.deepEqual(await account(),balance);
});

for(const code of ['HKD','CNY','TWD','JPY','KRW']) test('[160 A8] '+code+' arrival shows only remaining order balance',async t=>{
  const {s,c,unit,create,change,account}=await setup(t,code,26);
  await s.saveShopArrivalSettings(c.shop_id,0,true);
  const id=await create(40*unit);
  const target={orderId:id,orderRevision:1,settingsRevision:1};
  await s.startOrderArrivalTracking(target);
  await s.markPendingArrived(target,(await s.getOrderArrivals(id)).items);
  const lines=(await s.getOrderArrivals(id)).items;
  const before=await account();
  const notice=await s.getArrivalNotice(target,lines);
  assert.equal(notice.due,60*unit);
  const text=arrivalMessage(notice,'en');
  assert.ok(text.includes('Order balance: '+code));
  assert.ok(text.includes(unit===1?'60\n':'60.00\n'));
  assert.doesNotMatch(text,/110|SECRET|PRIVATE/);
  assert.deepEqual(await account(),before);
  await change(id,'mark_paid');
  await assert.rejects(s.getArrivalNotice(target,lines),{code:'conflict'});
  assert.equal((await s.getArrivalNotice({...target,orderRevision:2},lines)).due,null);
});
