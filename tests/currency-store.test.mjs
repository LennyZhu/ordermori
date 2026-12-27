import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { OrderStore } from '../src/data/store.ts';
import { blankInput, toInput } from '../src/domain/model.ts';
import { buildNotice } from '../src/domain/notice.ts';
import { paymentLinkSnapshotOfMethod, buildPaymentLinkConfirmation } from '../src/domain/paymentLink.ts';
import { linkDraftSelection } from '../src/data/paymentLinkData.ts';
import { emptyPayment, snapshotOf } from '../src/domain/payment.ts';
import { getMinorUnitDigits } from '../src/domain/staged/currency.ts';
import { port, DATE } from './helpers/notice-bilingual.mjs';

const codes=['HKD','CNY','TWD','JPY','KRW'];
const sha256=async s=>createHash('sha256').update(s).digest('hex');
async function setup(currency='HKD') {
  const db=new DatabaseSync(':memory:'),adapter=port(db),runtime={nonce:randomUUID,nowMs:()=>0,sha256};
  const store=new OrderStore(adapter,randomUUID,()=>DATE,undefined,undefined,runtime);await store.initialize();
  const shop=await store.getShopCurrency();if(currency!=='HKD') await store.saveShopCurrency(shop.shopId,shop.revision,currency);
  return {db,adapter,store,runtime};
}
const value=(currency,patch={})=>({version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...blankInput('a'),buyer:'Synthetic',
  items:[{id:'a',name:'Synthetic item',price:getMinorUnitDigits(currency)===2?'12.34':'1234',quantity:'2'}],...patch}});
async function create(f,currency,patch={}) {const draft=await f.store.openCurrencyDraft(),input=value(currency,patch);const id=await f.store.createCurrencyOrder(draft.requestId,input);return {draft,input,id};}
for(const currency of codes) {
  test(`[B1B Store] ${currency} actual default/draft context, create/update/read, immutable identity and full refund`,async()=>{
    const f=await setup(currency);try{
      const {id,input,draft}=await create(f,currency),first=await f.store.getCurrencyOrder(id);
      assert.equal(first.order.currency,currency);assert.equal(first.order.minor_unit_digits,getMinorUnitDigits(currency));assert.equal(first.order.total_cents,2468);
      assert.equal(await f.store.createCurrencyOrder(draft.requestId,input),id);assert.equal((await f.store.getQuota()).used,1);
      await f.store.updateCurrencyOrder(id,1,{...input,input:{...input.input,shipping:'custom',shippingFee:'5',discount:'1'}});
      let d=await f.store.getCurrencyOrder(id);assert.equal(d.order.total_cents,2468+(getMinorUnitDigits(currency)===2?400:4));
      const other=currency==='HKD'?'TWD':'HKD';
      await assert.rejects(f.store.updateCurrencyOrder(id,d.order.revision,value(other)));
      await f.store.changeCurrencyOrderStatus(id,d.order.revision,'mark_paid','');d=await f.store.getCurrencyOrder(id);
      const lock=d.order.financial_locked_at;
      await f.store.changeCurrencyOrderStatus(id,d.order.revision,'correct_payment','Synthetic correction');d=await f.store.getCurrencyOrder(id);
      assert.equal(d.financialState,'locked');assert.equal(d.order.financial_locked_at,lock);
      await assert.rejects(f.store.updateCurrencyOrder(id,d.order.revision,input),{code:'locked'});
      await f.store.changeCurrencyOrderStatus(id,d.order.revision,'mark_paid','');d=await f.store.getCurrencyOrder(id);
      await f.store.changeCurrencyOrderStatus(id,d.order.revision,'refund','Synthetic external refund');d=await f.store.getCurrencyOrder(id);
      assert.equal(d.order.refunded_amount_cents,d.order.total_cents);assert.equal(d.order.currency,currency);
    }finally{f.db.close();}
  });
  test(`[B1B Store] ${currency} draft persistence, raw temporary text, amount protection and new default affects only later drafts`,async()=>{
    const f=await setup(currency);try{
      const draft=await f.store.openCurrencyDraft();
      const saved={version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...draft.input,buyer:'Synthetic',items:[{id:'a',name:'A',price:'12.',quantity:''}]}};
      assert.equal(await f.store.saveCurrencyDraft(draft.requestId,1,saved),true);
      const shop=await f.store.getShopCurrency(),other=currency==='HKD'?'JPY':'HKD';await f.store.saveShopCurrency(shop.shopId,shop.revision,other);
      const reopened=await f.store.openCurrencyDraft();assert.equal(reopened.currency,currency);assert.equal(reopened.input.items[0].price,'12.');
      await assert.rejects(f.store.saveCurrencyDraft(draft.requestId,2,{...saved,currency:other,minorUnitDigits:getMinorUnitDigits(other)}));
      assert.equal(await f.store.saveCurrencyDraft(draft.requestId,0,saved),false);
      await f.store.discardDraft(draft.requestId);assert.equal((await f.store.openCurrencyDraft()).currency,other);
      await assert.rejects(f.store.saveShopCurrency('other-shop',1,'HKD'));
      await assert.rejects(f.store.saveShopCurrency(shop.shopId,shop.revision,'HKD'));
    }finally{f.db.close();}
  });
  test(`[B1B Store] ${currency} catalog filters and transactional add verify real product currency/revision`,async()=>{
    const f=await setup(currency);try{
      const ids={};for(const code of codes) ids[code]=await f.store.saveCurrencyProduct({version:1,currency:code,minorUnitDigits:getMinorUnitDigits(code),name:'Synthetic',price:'100'});
      assert.equal((await f.store.listCurrencyProducts(currency)).length,1);
      assert.equal((await f.store.getCurrencyProduct(ids[currency],1)).currency,currency);
      await assert.rejects(f.store.getCurrencyProduct(ids[currency],2));
      const draft=await f.store.openCurrencyDraft(),other=codes.find(c=>c!==currency);
      await assert.rejects(f.store.addCurrencyProduct(draft.requestId,0,ids[other],1,'row-other'));
      await assert.rejects(f.store.addCurrencyProduct(draft.requestId,0,ids[currency],2,'row-stale'));
      const added=await f.store.addCurrencyProduct(draft.requestId,0,ids[currency],1,'row-good');
      assert.equal(added.input.items.length,1);assert.equal(added.input.items[0].price,getMinorUnitDigits(currency)===2?'100.00':'100');
      const id=await f.store.createCurrencyOrder(draft.requestId,{version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...added.input,buyer:'Synthetic'}});
      assert.equal((await f.store.getCurrencyOrder(id)).order.total_cents,getMinorUnitDigits(currency)===2?10000:100);
    }finally{f.db.close();}
  });
  test(`[B1B Store] ${currency} link two-step confirmation preserves raw URL and currency, amount changes revoke consent`,async()=>{
    const f=await setup(currency);try{
      const method=await f.store.savePaymentLinkMethod({serviceName:'Synthetic checkout',accountName:'',confirmed:true},null),draft=await f.store.openCurrencyDraft();
      const url='HTTPS://Checkout.Example.invalid:443/pay?sig=synthetic+%2B&n=1&n=2#token';
      const input=value(currency,{payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:url}});
      const review=await f.store.prepareCurrencyPaymentLinkReview({requestId:draft.requestId},input);
      assert.equal(review.currency,currency);assert.equal(review.minorUnitDigits,getMinorUnitDigits(currency));assert.equal(review.paymentUrl,url);
      const confirmed=await f.store.confirmPaymentLinkReview(review.reviewId),options={paymentLinkConfirmationToken:confirmed.confirmationToken};
      const id=await f.store.createCurrencyOrder(draft.requestId,input,options),stored=await f.store.getCurrencyOrder(id);
      assert.equal(stored.payment.confirmed,true);assert.equal(stored.payment.paymentUrl,url);assert.equal(stored.payment.confirmation.currency,currency);
      if(currency==='HKD') assert.deepEqual(stored.payment.confirmation,await buildPaymentLinkConfirmation({...input.input.payment,shopId:stored.order.shop_id,requestId:draft.requestId,totalMinor:2468,currency:'HKD',minorUnitDigits:2},sha256));
      await f.store.updateCurrencyOrder(id,1,{...input,input:{...input.input,payment:undefined,items:[{...input.input.items[0],quantity:'3'}]}});
      const updated=await f.store.getCurrencyOrder(id);assert.equal(updated.payment.confirmed,false);assert.equal(updated.payment.confirmation,null);assert.equal(updated.payment.paymentUrl,url);
      await assert.rejects(f.store.updateCurrencyOrder(id,2,input,options));
    }finally{f.db.close();}
  });
}
test('[B1B isolation] legacy metadata no longer silently becomes HKD and each failed transaction preserves draft/quota',async()=>{
  const f=await setup();try{
    const draft=await f.store.openDraft(),input=value('HKD').input,before=f.db.prepare('SELECT * FROM drafts').get();
    for(const patch of [{currency:'JPY'},{currency:'USD'},{currency:null},{minorUnitDigits:0},{minor_unit_digits:0}]) {
      await assert.rejects(f.store.createOrder(draft.requestId,{...input,...patch}),{code:'currency_data'});
      await assert.rejects(f.store.saveDraft(draft.requestId,1,{...input,...patch}),{code:'currency_data'});
    }
    assert.deepEqual(f.db.prepare('SELECT * FROM drafts').get(),before);assert.equal((await f.store.getQuota()).used,0);
    const next=await f.store.openCurrencyDraft();
    for(const patch of [{currency:'JPY',minorUnitDigits:0},{minorUnitDigits:0},{totalMinor:1}]) await assert.rejects(f.store.createCurrencyOrder(next.requestId,{...value('HKD'),...patch}));
    await assert.rejects(f.store.createCurrencyOrder(next.requestId,value('HKD',{items:[{id:'a',name:'A',price:'90071992547409.91',quantity:'2'}]})));
    assert.equal((await f.store.getQuota()).used,0);assert.deepEqual(f.db.prepare('SELECT * FROM drafts').get(),before);
  }finally{f.db.close();}
});
test('[B1B draft] only an empty draft can switch currency, with explicit raw texts and no confirmation capability persisted',async()=>{
  const f=await setup();try{
    const d=await f.store.openCurrencyDraft();await f.store.saveCurrencyDraft(d.requestId,1,{version:3,currency:'JPY',minorUnitDigits:0,input:d.input});
    assert.equal((await f.store.openCurrencyDraft()).currency,'JPY');
    await assert.rejects(f.store.openDraft(),{code:'currency_unavailable'});
    const m=await f.store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:false},null);
    const pending={version:3,currency:'JPY',minorUnitDigits:0,input:{...d.input,payment:linkDraftSelection(m,'https://')}};
    await f.store.saveCurrencyDraft(d.requestId,2,pending);const saved=await f.store.openCurrencyDraft();assert.equal(saved.input.payment.paymentUrl,'https://');
    await assert.rejects(f.store.saveCurrencyDraft(d.requestId,3,{...pending,input:{...pending.input,payment:{...pending.input.payment,confirmationToken:'synthetic'}}}));
  }finally{f.db.close();}
});
for(const currency of ['CNY','TWD','JPY','KRW']) test(`[B1B/B3 isolation] ${currency} legacy editing rejects, and formal outputs require a payment snapshot`,async()=>{
  const f=await setup(currency);try{
    const {id,input}=await create(f,currency),d=await f.store.getCurrencyOrder(id);
    for(const run of [()=>f.store.getHome(),()=>f.store.getOrder(id),()=>f.store.getStoredOrder(id),()=>f.store.getPaymentRequest(id),
      ()=>f.store.updateOrder(id,1,input.input),()=>f.store.preparePaymentLinkReview({orderId:id,revision:1},input.input)]) await assert.rejects(run());
    assert.throws(()=>toInput(d));
    assert.equal((await f.store.getNoticeContext(id)).detail.order.currency,currency);
    assert.throws(()=>buildNotice({detail:d,payment:null,preferences:{}}));
    let writes=0;for(const kind of ['message','link']) await assert.rejects(f.store.copyPaymentRequest(id,kind,async()=>{writes++;return true;}));assert.equal(writes,0);
    if(currency==='JPY'||currency==='KRW') await assert.rejects(f.store.updateCurrencyOrder(id,1,value(currency,{items:[{id:'a',name:'A',price:'100.00',quantity:'1'}]})));
  }finally{f.db.close();}
});
for(const code of ['JPY','CNY']) test(`[B3D payment] ${code} rejects all four Hong Kong payment kinds and accepts a bank snapshot`,async()=>{
  const f=await setup();try{
    await f.store.savePaymentMethod('fps',{...emptyPayment(),fpsValue:'1234567',confirmed:true});
    const method=(await f.store.getPaymentSettings()).methods.find(m=>m.kind==='fps');await f.store.setDefaultPaymentMethod(method.methodId);
    const shop=await f.store.getShopCurrency();await f.store.saveShopCurrency(shop.shopId,shop.revision,code);
    const d=await f.store.openCurrencyDraft();assert.equal(d.input.payment,null);assert.equal((await f.store.getPaymentSettings()).defaultMethodId,method.methodId);
    for(const kind of ['fps','payme','alipayhk','wechat_pay_hk']) await assert.rejects(f.store.createCurrencyOrder(d.requestId,value(code,{payment:{...snapshotOf(method),kind}})));
    assert.equal((await f.store.getQuota()).used,0);
    await f.store.savePaymentMethod('bank',{...emptyPayment(),bankName:'Synthetic bank',accountName:'Synthetic',accountNumber:'Synthetic',confirmed:true});
    const bank=(await f.store.getPaymentSettings()).methods.find(m=>m.kind==='bank');
    const id=await f.store.createCurrencyOrder(d.requestId,value(code,{payment:snapshotOf(bank)}));assert.equal((await f.store.getCurrencyOrder(id)).payment.version,1);
  }finally{f.db.close();}
});
test('[B1B SQL] safe individual amounts cannot overflow a line or aggregate, and non-HKD snapshots reject HK channels',async()=>{
  const f=await setup('JPY');try{
    const {id}=await create(f,'JPY'),o=(await f.store.getCurrencyOrder(id)).order;
    assert.throws(()=>f.db.prepare('INSERT INTO order_items(id,order_id,shop_id,position,name_snapshot,quantity,unit_price_cents,line_total_cents) VALUES(?,?,?,?,?,?,?,?)').run('overflow',id,o.shop_id,1,'A',1,9007199254740991,9007199254740991),/safe range/);
    assert.throws(()=>f.db.prepare('INSERT INTO order_items(id,order_id,shop_id,position,name_snapshot,quantity,unit_price_cents,line_total_cents) VALUES(?,?,?,?,?,?,?,?)').run('overflow',id,o.shop_id,1,'A',2,9007199254740991,18014398509481982),/safe range|CHECK/);
    assert.throws(()=>f.db.prepare("INSERT INTO order_payment_snapshots VALUES(?,?,'fps','{}',NULL)").run(id,o.shop_id),/currency mismatch/);
    assert.equal((await f.store.getCurrencyOrder(id)).items.length,1);
  }finally{f.db.close();}
});
test('[B1B settings] default currency revision changes no prior draft, order, product, payment proof or notice record',async()=>{
  const f=await setup();try{
    await create(f,'HKD');await f.store.openCurrencyDraft();await f.store.saveCurrencyProduct({version:1,currency:'HKD',minorUnitDigits:2,name:'A',price:'1'});
    const tables=['orders','order_items','drafts','catalog_products','order_payment_snapshots','notice_files','quota_events'];
    const rows=()=>tables.map(t=>f.db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()),before=rows();
    const shop=await f.store.getShopCurrency();await f.store.saveShopCurrency(shop.shopId,shop.revision,'KRW');assert.deepEqual(rows(),before);
  }finally{f.db.close();}
});
test('[B1B confirmation] equal integer obligations in different currencies, forged metadata and stale sessions cannot reuse a token',async()=>{
  const f=await setup('JPY');try{
    let clock=0;f.runtime.nowMs=()=>clock;
    const m=await f.store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null),d=await f.store.openCurrencyDraft();
    const input=value('JPY',{payment:{...paymentLinkSnapshotOfMethod(m),paymentUrl:'https://checkout.example.invalid/pay?token=synthetic'}});
    const review=await f.store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},input),confirmed=await f.store.confirmPaymentLinkReview(review.reviewId);
    const options={paymentLinkConfirmationToken:confirmed.confirmationToken};
    await assert.rejects(f.store.createCurrencyOrder(d.requestId,{...input,currency:'KRW'},options));
    await assert.rejects(f.store.createCurrencyOrder(d.requestId,{...input,minorUnitDigits:2},options));
    clock=600001;await assert.rejects(f.store.createCurrencyOrder(d.requestId,input,options));assert.equal((await f.store.getQuota()).used,0);
    const next=await f.store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},input),ok=await f.store.confirmPaymentLinkReview(next.reviewId);
    const id=await f.store.createCurrencyOrder(d.requestId,input,{paymentLinkConfirmationToken:ok.confirmationToken});assert.equal((await f.store.getCurrencyOrder(id)).payment.confirmed,true);
    await assert.rejects(f.store.confirmPaymentLinkReview(next.reviewId));
  }finally{f.db.close();}
});
test('[B1B transaction] a failed JPY creation preserves rows, quota, draft and an unconsumed confirmation for legal retry',async()=>{
  const f=await setup('JPY');try{
    const m=await f.store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null),d=await f.store.openCurrencyDraft();
    const input=value('JPY',{payment:{...paymentLinkSnapshotOfMethod(m),paymentUrl:'https://checkout.example.invalid/pay'}});
    const r=await f.store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},input),c=await f.store.confirmPaymentLinkReview(r.reviewId),options={paymentLinkConfirmationToken:c.confirmationToken};
    const before=f.db.prepare('SELECT * FROM drafts').get();f.db.exec("CREATE TRIGGER synthetic_quota_failure BEFORE INSERT ON quota_events BEGIN SELECT RAISE(ABORT,'Synthetic quota failure'); END;");
    await assert.rejects(f.store.createCurrencyOrder(d.requestId,input,options));
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,0);assert.equal(f.db.prepare('SELECT count(*) n FROM creation_ledger').get().n,0);
    assert.equal((await f.store.getQuota()).used,0);assert.deepEqual(f.db.prepare('SELECT * FROM drafts').get(),before);
    f.db.exec('DROP TRIGGER synthetic_quota_failure');const id=await f.store.createCurrencyOrder(d.requestId,input,options);assert.equal((await f.store.getCurrencyOrder(id)).payment.confirmed,true);
  }finally{f.db.close();}
});
test('[B1B async] KRW review hashing serializes a queued payment event and rejects confirmation against the new revision',async()=>{
  const f=await setup('KRW');try{
    const {id,input}=await create(f,'KRW'),m=await f.store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null);
    let entered,release;const started=new Promise(resolve=>{entered=resolve;}),blocked=new Promise(resolve=>{release=resolve;});
    f.runtime.sha256=async text=>{entered();await blocked;return sha256(text);};
    const pending=f.store.prepareCurrencyPaymentLinkReview({orderId:id,revision:1},{...input,input:{...input.input,payment:{...paymentLinkSnapshotOfMethod(m),paymentUrl:'https://checkout.example.invalid/pay'}}});
    await started;let changed=false;const paid=f.store.changeCurrencyOrderStatus(id,1,'mark_paid','').then(()=>{changed=true;});
    await Promise.resolve();assert.equal(changed,false);release();const review=await pending;await paid;
    await assert.rejects(f.store.confirmPaymentLinkReview(review.reviewId));assert.equal((await f.store.getCurrencyOrder(id)).financialState,'locked');
  }finally{f.db.close();}
});
test('[B1B quota] mixed currencies share one Hong Kong monthly allowance; concurrent retries create once and failure retains draft',async()=>{
  const f=await setup();try{
    for(let n=0;n<15;n++) {
      const currency=codes[n%codes.length],shop=await f.store.getShopCurrency();
      if(shop.currency!==currency) await f.store.saveShopCurrency(shop.shopId,shop.revision,currency);
      const d=await f.store.openCurrencyDraft(),input=value(currency);
      const [a,b]=await Promise.all([f.store.createCurrencyOrder(d.requestId,input),f.store.createCurrencyOrder(d.requestId,input)]);
      assert.equal(a,b);
    }
    assert.equal((await f.store.getQuota()).used,15);
    const d=await f.store.openCurrencyDraft(),before=f.db.prepare('SELECT * FROM drafts').get();
    await assert.rejects(f.store.createCurrencyOrder(d.requestId,value(d.currency)),{code:'quota'});
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,15);assert.deepEqual(f.db.prepare('SELECT * FROM drafts').get(),before);
  }finally{f.db.close();}
});
