import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture,order,DATE } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { readBackupData,validateDataAsync } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';

const profile={name:'合成買家 Buyer',contact:'Contact-X',note:'PRIVATE-ALPHA'};
async function setup(t,version){
  const f=await fixture(version);
  t.after(()=>f.db.close());
  return f;
}
async function draft(s){
  const d=await s.openCurrencyDraft();
  return {request:d.requestId,value:currencyOrderInput({...d.input,buyer:profile.name,
    items:[{id:'temp',name:'Item',quantity:'2',price:'100'}]},d.currency)};
}
test('[140] v17 upgrades without matching customers by buyer name',async t=>{
  const f=await setup(t,17),s=f.store,id=await order(f);
  await s.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter);
  await s.initialize(); await s.initialize();
  assert.deepEqual(await readBackupData(f.adapter),before);
  const c=await s.saveCustomer(profile);
  assert.deepEqual((await s.getCustomer(c.id)).orders,[]);
  const {request,value}=await draft(s);
  await s.createCurrencyOrder(request,value);
  assert.deepEqual((await s.getCustomer(c.id)).orders,[]);
});
test('[140] duplicate names, search, validation and stale profile changes',async t=>{
  const {store:s}=await setup(t);
  const a=await s.saveCustomer(profile),b=await s.saveCustomer({...profile,contact:'',note:''});
  assert.notEqual(a.id,b.id);
  assert.equal((await s.listCustomers('買家')).length,2);
  for(const term of ['contact-x','private-alpha']) assert.deepEqual(await s.listCustomers(term),[a]);
  const updated=await s.saveCustomer({...profile,name:'New'},a);
  assert.equal(updated.id,a.id);
  assert.equal(updated.revision,2);
  await assert.rejects(s.saveCustomer(profile,a),{code:'conflict'});
  await assert.rejects(s.deleteCustomer(a.id,1),{code:'conflict'});
  for(const input of [{name:' '},{name:'a'.repeat(121)},{contact:'a'.repeat(201)},{note:'a'.repeat(501)},{note:'a\0b'}])
    await assert.rejects(s.saveCustomer({...profile,...input}),{code:'validation'});
  await s.deleteCustomer(b.id,1);
  assert.deepEqual(await s.listCustomers(),[updated]);
});
test('[140] cross-shop profile access and forged draft/order links fail before consuming quota',async t=>{
  const f=await setup(t),s=f.store;
  f.db.prepare("INSERT INTO shops(id,name,description,updated_at) VALUES('foreign','Other','',?)").run(DATE);
  f.db.prepare("INSERT INTO customers VALUES('outside','foreign','Other','','',1,?,?)").run(DATE,DATE);
  const {request,value}=await draft(s);
  assert.deepEqual(await s.listCustomers(),[]);
  await assert.rejects(s.getCustomer('outside'));
  await assert.rejects(s.saveCustomer(profile,{id:'outside',revision:1}));
  await assert.rejects(s.deleteCustomer('outside',1));
  await assert.rejects(s.saveCurrencyDraft(request,1,{...value,customerId:'outside'},0));
  await assert.rejects(s.createCurrencyOrder(request,value,{customerId:'outside'}));
  assert.equal((await s.getCurrencyHome()).quota.used,0);
  const id=await s.createCurrencyOrder(request,value);
  assert.throws(()=>f.db.prepare("INSERT INTO order_customers VALUES(?,'synthetic-shop','outside')").run(id),/FOREIGN KEY/);
});
test('[140] draft selection survives reopen and currency change, order snapshot stays private and stable',async t=>{
  const f=await setup(t),s=f.store,c=await s.saveCustomer(profile);
  const {request,value}=await draft(s);
  await s.saveCurrencyDraft(request,1,{...value,customerId:c.id},0);
  assert.deepEqual((await s.openCurrencyDraft()).customer,c);
  await assert.rejects(s.deleteCustomer(c.id,1),{code:'locked'});
  const changed=await s.changeDraftCurrency(request,1,value,'JPY');
  assert.equal(changed.customerId,c.id);
  const yen=currencyOrderInput({...changed.input,items:value.input.items},'JPY');
  const id=await s.createCurrencyOrder(request,yen);
  assert.equal(await s.createCurrencyOrder(request,yen),id);
  const info=await s.getCustomer(c.id);
  assert.equal(info.orders.length,1);
  assert.equal(info.orders[0].currency,'JPY');
  assert.equal(info.unpaid,1);
  await s.changeCurrencyOrderStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter);
  await s.saveCustomer({...profile,name:'Renamed'},c);
  const after=await readBackupData(f.adapter);
  assert.deepEqual({...after,customers:before.customers},before);
  const history=await s.getCustomer(c.id);
  assert.equal(history.pending,1);
  assert.equal(history.orders[0].buyer_identifier,profile.name);
  assert.doesNotMatch(JSON.stringify(await s.getNoticeContext(id)),/Contact-X|PRIVATE-ALPHA|Renamed/);
  await assert.rejects(s.deleteCustomer(c.id,2),{code:'locked'});
});
test('[140] failed association rolls back creation, removal keeps customer protection',async t=>{
  const f=await setup(t),s=f.store,c=await s.saveCustomer(profile),{request,value}=await draft(s);
  const before=await readBackupData(f.adapter);
  f.db.exec("CREATE TEMP TRIGGER stop_link BEFORE INSERT ON order_customers BEGIN SELECT RAISE(ABORT,'injected'); END");
  await assert.rejects(s.createCurrencyOrder(request,value,{customerId:c.id}),/injected/);
  assert.deepEqual(await readBackupData(f.adapter),before);
  f.db.exec('DROP TRIGGER stop_link');
  const id=await s.createCurrencyOrder(request,value,{customerId:c.id});
  await s.changeStatus(id,1,'cancel','');
  assert.equal((await s.getCustomer(c.id)).orders.length,1);
  await s.manageCancelledOrder(id,2,'remove');
  const info=await s.getCustomer(c.id);
  assert.equal(info.orders.length,0);
  assert.equal(info.canDelete,false);
  await assert.rejects(s.deleteCustomer(c.id,1),{code:'locked'});
  assert.throws(()=>f.db.prepare('DELETE FROM customers WHERE id=?').run(c.id),/FOREIGN KEY/);
  const data=await readBackupData(f.adapter);
  for(const broken of [{customers:[]},{order_customers:[{...data.order_customers[0],shop_id:'foreign'}]},
    {customers:[{...data.customers[0],revision:0}]},{order_customers:[...data.order_customers,...data.order_customers]}])
    await assert.rejects(validateDataAsync({...data,...broken},webFinancialDigest),{code:'backup'});
});

test('[140] explicit unlink survives app reopening, catalog import keeps selection, draft discard permits deletion',async t=>{
  const f=await setup(t),s=f.store,c=await s.saveCustomer(profile),{request,value}=await draft(s);
  const product=await s.saveCurrencyProduct({name:'Tea',price:'30',version:1,currency:'HKD',minorUnitDigits:2});
  await s.saveCurrencyDraft(request,1,{...value,customerId:c.id},0);
  await s.addCurrencyProduct(request,1,product,1,'next');
  assert.equal((await s.openCurrencyDraft()).customerId,c.id);
  await s.saveCurrencyDraft(request,3,value,2);
  assert.equal((await s.openCurrencyDraft()).customerId,undefined);
  await s.createCurrencyOrder(request,value);
  assert.equal((await s.getCustomer(c.id)).orders.length,0);
  const next=await draft(s);
  await s.saveCurrencyDraft(next.request,1,{...next.value,customerId:c.id},0);
  await s.discardDraft(next.request);
  await s.deleteCustomer(c.id,1);
  assert.deepEqual((await readBackupData(f.adapter)).customers,[]);
});

test('[140] failed v18 migration rolls back both customer tables and leaves v17 unchanged',async t=>{
  const f=await setup(t,17),exec=f.adapter.exec;
  await order(f);
  const before=await readBackupData(f.adapter);
  f.adapter.exec=async sql=>{
    if(sql==='PRAGMA user_version=18') throw Error('injected');
    await exec(sql);
  };
  await assert.rejects(f.store.initialize(),/injected/);
  assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,17);
  assert.equal(f.db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('customers','order_customers','customer_orders')").get().n,0);
  assert.deepEqual(await readBackupData(f.adapter),before);
});

test('[140] name alone is sufficient and an unsaved picker change follows a currency switch',async t=>{
  const {store:s}=await setup(t);
  const customer=await s.saveCustomer({name:'Buyer'});
  assert.equal(customer.contact,'');
  assert.equal(customer.note,'');
  const {request,value}=await draft(s);
  await s.changeDraftCurrency(request,0,value,'KRW',customer.id);
  const reopened=await s.openCurrencyDraft();
  assert.equal(reopened.customerId,customer.id);
  await s.changeDraftCurrency(request,1,currencyOrderInput(reopened.input,'KRW'),'CNY',null);
  assert.equal((await s.openCurrencyDraft()).customerId,undefined);
});

test('[UI 140] directory counts visible orders by identity and keeps available balances separate',async t=>{
  const f=await setup(t),s=f.store,c=await s.saveCustomer(profile);
  const other=await s.saveCustomer({...profile,contact:'another'});
  const {request,value}=await draft(s);
  const id=await s.createCurrencyOrder(request,value,{customerId:c.id});
  for(const currency of ['HKD','JPY']){
    await s.recordPrepayment({customerId:c.id,shopId:c.shop_id,customerRevision:c.revision,currency,
      revision:0,kind:'deposit',amount:'40',date:'2026-10-01',requestId:f.newId(),note:''});
  }
  const stats=await s.customerSummaries();
  assert.equal(stats.has(other.id),false);
  assert.equal(stats.get(c.id).count,1);
  assert.deepEqual(stats.get(c.id).balances.map(b=>[b.currency,b.balance]),[['HKD',4000],['JPY',40]]);
  await s.changeStatus(id,1,'cancel','');
  await s.manageCancelledOrder(id,2,'remove');
  assert.equal((await s.customerSummaries()).get(c.id).count,0);
});
