import { trackedEdits, progress, statusLabel, managementPermissions } from '../src/ui/arrivalPresentation.ts';
import { language } from '../src/i18n/index.ts';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { toInput } from '../src/domain/model.ts';
import { readBackupData, replaceData, validateDataAsync } from '../src/backup/data.ts';

async function setup(t, version = 16) {
  const f = await fixture(version);
  t.after(() => f.db.close());
  return f;
}
async function enable(store) {
  const settings = await store.getShopArrivalSettings();
  return store.saveShopArrivalSettings(settings.shopId,settings.revision,true);
}
const target = (orderId,orderRevision=1,settingsRevision=1) => ({orderId,orderRevision,settingsRevision});
const conflict = {code:'conflict'}, locked = {code:'locked'};

test('v15 paid orders upgrade without backfill or changes to item IDs and evidence',async t => {
  const f = await setup(t,15), s=f.store, id=await order(f);
  await s.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(f.adapter);
  await s.initialize();
  await s.initialize();
  assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,16);
  assert.deepEqual(await readBackupData(f.adapter),before);
  assert.equal((await s.getShopArrivalSettings()).enabled,false);
  await enable(s);
  assert.equal((await s.getOrderArrivals(id)).untracked,1);
  await s.startOrderArrivalTracking(target(id,2));
  assert.equal((await s.getOrderArrivals(id)).pending,1);
});

test('v16 migration failure rolls back all management tables and preserves v15', async t => {
  const f=await setup(t,15), exec=f.adapter.exec;
  f.adapter.exec=async sql => {
    if (sql==='PRAGMA user_version=16') throw Error('injected');
    await exec(sql);
  };
  await assert.rejects(f.store.initialize(),/injected/);
  assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,15);
  assert.equal(f.db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('order_internal_notes','order_item_arrivals','shop_arrival_settings','item_order_shop_identity')").get().n,0);
});

test('same-name catalog additions, reorder, prices and deletion preserve only retained identities',async t => {
  const f=await setup(t), s=f.store;
  await enable(s);
  const id=await order(f,{count:3}), input=toInput(await s.getOrder(id)), [a,b,c]=input.items;
  const product=await s.saveCurrencyProduct({name:a.name,price:'20',version:1,currency:'HKD',minorUnitDigits:2});
  await s.setItemArrivalStatus(target(id),a.id,1,'arrived');
  await s.setItemArrivalStatus(target(id),b.id,1,'out_of_stock');
  input.items=await s.pickProductForOrder(id,1,product,1,'local',[c,{...a,price:'25'}]);
  await s.updateOrder(id,1,input,{arrivalConfirmation:{settingsRevision:1,resets:[],deletions:[{itemId:b.id,revision:2}]}});
  const result=await s.getOrderArrivals(id), added=result.items[2].id;
  assert.ok(![a.id,b.id,c.id,product,'local'].includes(added));
  assert.deepEqual(result.items.map(i=>[i.id,i.status]),[[c.id,'pending'],[a.id,'arrived'],[added,'pending']]);
  assert.equal(f.db.prepare('SELECT count(*) n FROM order_item_arrivals WHERE item_id=?').get(b.id).n,0);
  const next=toInput(await s.getOrder(id));
  next.items.reverse();
  await s.updateOrder(id,2,next);
  assert.deepEqual((await s.getOrderArrivals(id)).items,result.items.reverse());
});

test('tracked rename and quantity require matching confirmation, revision and new values, with full rollback',async t=>{
  const f=await setup(t), s=f.store;
  await enable(s);
  const id=await order(f,{count:2}), input=toInput(await s.getOrder(id)), a=input.items[1];
  await s.setItemArrivalStatus(target(id),a.id,1,'arrived');
  const before=await readBackupData(f.adapter);
  const deletions=[{itemId:input.items[0].id,revision:1}];
  input.items=[{...a,name:'New',quantity:'4'}];
  const save=(revision,name)=>s.updateOrder(id,1,input,{arrivalConfirmation:{settingsRevision:1,deletions,resets:[{itemId:a.id,revision,name,quantity:4}]}});
  for (const attempt of [()=>s.updateOrder(id,1,input,{arrivalConfirmation:{settingsRevision:1,deletions,resets:[]}}),()=>save(1,'New'),()=>save(2,'Other')]) {
    await assert.rejects(attempt(),{code:'arrival_reset'});
    assert.deepEqual(await readBackupData(f.adapter),before);
  }
  await save(2,'New');
  assert.deepEqual((await s.getOrderArrivals(id)).items.map(row=>({...row})),[{id:a.id,status:'pending',revision:3}]);
});

test('tracking off retains rows and prevents stale writes after reopening, internal notes remain independent',async t=>{
  const f=await setup(t),s=f.store;
  const historical=await order(f);
  const {shopId}=await enable(s);
  const untracked=toInput(await s.getOrder(historical));
  untracked.items[0].name='changed';
  await s.updateOrder(historical,1,untracked);
  assert.equal((await s.getOrderArrivals(historical)).untracked,1);
  const id=await order(f), item=(await s.getOrderArrivals(id)).items[0];
  await s.saveShopArrivalSettings(shopId,1,false);
  await assert.rejects(s.saveShopArrivalSettings(shopId,1,true),conflict);
  await assert.rejects(s.saveShopArrivalSettings('foreign',2,true),conflict);
  await assert.rejects(s.setItemArrivalStatus(target(id),item.id,1,'arrived'),locked);
  await assert.rejects(s.startOrderArrivalTracking(target(historical,2,2)),locked);
  const input=toInput(await s.getOrder(id));
  input.items[0].quantity='8';
  await assert.rejects(s.updateOrder(id,1,input),locked);
  await s.saveOrderInternalNote(id,1,0,'private');
  await enable(s);
  await assert.rejects(s.setItemArrivalStatus(target(id),item.id,1,'arrived'),conflict);
  assert.deepEqual((await s.getOrderArrivals(id)).items,[item]);
});

test('foreign item IDs, stale snapshots and invalid states cannot modify data',async t=>{
  const f=await setup(t),s=f.store;
  await enable(s);
  const id=await order(f), other=await order(f), input=toInput(await s.getOrder(id)), item=input.items[0].id;
  const before=await readBackupData(f.adapter);
  await assert.rejects(s.updateOrder(other,1,input),conflict);
  await assert.rejects(s.setItemArrivalStatus(target(other),item,1,'arrived'),conflict);
  await assert.rejects(s.setItemArrivalStatus(target(id,2),item,1,'arrived'),conflict);
  await assert.rejects(s.setItemArrivalStatus(target(id),item,1,'partial'),conflict);
  assert.throws(()=>f.db.prepare('UPDATE order_item_arrivals SET order_id=? WHERE item_id=?').run(other,item),/FOREIGN KEY/);
  assert.deepEqual(await readBackupData(f.adapter),before);
  const writes=await Promise.allSettled(['arrived','out_of_stock'].map(status=>s.setItemArrivalStatus(target(id),item,1,status)));
  assert.deepEqual(writes.map(w=>w.status),['fulfilled','rejected']);
});

test('internal note has independent revision, Unicode limit and clear without revision reuse',async t=>{
  const f=await setup(t),s=f.store,id=await order(f);
  const content='🍎'.repeat(500);
  assert.equal((await s.saveOrderInternalNote(id,1,0,content)).content,content);
  await assert.rejects(s.saveOrderInternalNote(id,1,1,content+'!'),{code:'validation'});
  await assert.rejects(s.saveOrderInternalNote(id,1,1,'a\0b'),{code:'validation'});
  await s.saveOrderInternalNote(id,1,1,'edited');
  await s.saveOrderInternalNote(id,1,2,'');
  await assert.rejects(s.saveOrderInternalNote(id,1,0,'stale'),conflict);
  assert.deepEqual(await s.getOrderInternalNote(id),{content:'',revision:3,orderRevision:1,updatedAt:DATE});
});

for (const shipping of ['pickup','sf_collect']) test('completed correction and refunded permissions '+shipping,async t=>{
  const f=await setup(t),s=f.store;
  await enable(s);
  const id=await order(f,{shipping}), item=(await s.getOrder(id)).items[0].id;
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  await assert.rejects(s.setItemArrivalStatus(target(id,3),item,1,'arrived'),{code:'arrival_completed'});
  await s.setItemArrivalStatus({...target(id,3),confirmCompleted:true},item,1,'arrived');
  await s.saveOrderInternalNote(id,3,0,'done');
  await s.changeStatus(id,3,'refund','full refund');
  await assert.rejects(s.setItemArrivalStatus({...target(id,4),confirmCompleted:true},item,2,'pending'),locked);
  await s.saveOrderInternalNote(id,4,1,'refunded');
});

test('corrected payments retain lock, cancelled overrides refund, broken evidence blocks both writes',async t=>{
  const f=await setup(t),s=f.store;
  await enable(s);
  const id=await order(f), item=(await s.getOrder(id)).items[0].id;
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','error');
  await s.setItemArrivalStatus(target(id,3),item,1,'arrived');
  await assert.rejects(s.updateOrder(id,3,toInput(await s.getOrder(id))),locked);
  await s.changeStatus(id,3,'mark_paid','');
  await s.changeStatus(id,4,'refund','full');
  await s.changeStatus(id,5,'cancel','');
  await assert.rejects(s.saveOrderInternalNote(id,6,0,'blocked'),locked);
  await assert.rejects(s.setItemArrivalStatus(target(id,6),item,2,'pending'),locked);
  const other=await order(f), second=(await s.getOrder(other)).items[0].id;
  await s.changeStatus(other,1,'mark_paid','');
  f.db.exec('DROP TRIGGER financial_evidence_lock_update');
  f.db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('a'.repeat(64),other);
  await assert.rejects(s.saveOrderInternalNote(other,2,0,'blocked'),locked);
  await assert.rejects(s.setItemArrivalStatus(target(other,2),second,1,'arrived'),locked);
});

test('invalid management backups reject before replacement and transaction failure restores all tables',async t=>{
  const f=await setup(t),s=f.store;
  await enable(s);
  const id=await order(f);
  await s.saveOrderInternalNote(id,1,0,'old');
  const data=await readBackupData(f.adapter);
  for (const corrupt of [
    d=>d.order_item_arrivals[0].status='bad',
    d=>d.order_item_arrivals[0].item_id='missing',
    d=>d.order_internal_notes[0].shop_id='foreign',
    d=>d.order_internal_notes[0].content='x'.repeat(501),
    d=>d.order_internal_notes[0].revision=0,
    d=>d.shop_arrival_settings[0].enabled=2,
    d=>d.order_item_arrivals.push(d.order_item_arrivals[0]),
    d=>delete d.shop_arrival_settings,
  ]) {
    const invalid=structuredClone(data);
    corrupt(invalid);
    await assert.rejects(validateDataAsync(invalid),{code:'backup'});
  }
  await s.saveOrderInternalNote(id,1,1,'local');
  const before=await readBackupData(f.adapter);
  await assert.rejects(replaceData(f.adapter,data,randomUUID(),randomUUID(),DATE,async()=>{throw Error('injected');}),/injected/);
  assert.deepEqual(await readBackupData(f.adapter),before);
});

test('[A2] disabled tracking permits confirmed reset and deletion together, with atomic conflict rollback',async t=>{
  const f=await setup(t),s=f.store;
  const {shopId}=await enable(s), id=await order(f,{count:3});
  const detail=await s.getOrder(id), input=toInput(detail), [a,b,c]=input.items;
  await s.setItemArrivalStatus(target(id),a.id,1,'arrived');
  await s.setItemArrivalStatus(target(id),b.id,1,'out_of_stock');
  await s.setItemArrivalStatus(target(id),c.id,1,'arrived');
  await s.saveShopArrivalSettings(shopId,1,false);
  const snapshot=await s.getOrderArrivals(id);
  input.items=[{...a,name:'  New name  ',quantity:'2'},{...c,price:'20'}];
  const proof=trackedEdits(detail.items,snapshot.items,snapshot.settings.revision,input.items);
  assert.deepEqual(proof,{settingsRevision:2,resets:[{itemId:a.id,revision:2,name:'New name',quantity:2}],deletions:[{itemId:b.id,revision:2}]});
  const before=await readBackupData(f.adapter);
  const save=arrivalConfirmation=>s.updateCurrencyOrder(id,1,currencyOrderInput(input,'HKD'),{arrivalConfirmation});
  await assert.rejects(save(undefined),{code:'arrival_delete'});
  await assert.rejects(save({...proof,settingsRevision:1}),{code:'arrival_delete'});
  await assert.rejects(save({...proof,deletions:[{itemId:b.id,revision:1}]}),{code:'arrival_delete'});
  await assert.rejects(save({...proof,resets:[]}),{code:'arrival_reset'});
  assert.deepEqual(await readBackupData(f.adapter),before);
  await save(proof);
  const after=await s.getOrderArrivals(id);
  assert.equal(after.settings.enabled,false);
  assert.deepEqual(after.items.map(i=>[i.id,i.status,i.revision]),[[a.id,'pending',3],[c.id,'arrived',2]]);
  await assert.rejects(s.setItemArrivalStatus(target(id,2,2),a.id,3,'arrived'),locked);
  await assert.rejects(s.startOrderArrivalTracking(target(id,2,2)),locked);
  assert.equal((await s.getOrder(id)).items[0].quantity,2);
  await enable(s);
  assert.equal((await s.getArrivalSummaries()).get(id).arrived,1);
});

test('[A2] stale deletion or a valid edit confirmation cannot bypass financial locks',async t=>{
  const f=await setup(t),s=f.store;
  const {shopId}=await enable(s),id=await order(f,{count:2});
  const detail=await s.getOrder(id), input=toInput(detail), deleted=input.items.pop();
  const plan=async()=>{const snapshot=await s.getOrderArrivals(id);return trackedEdits(detail.items,snapshot.items,snapshot.settings.revision,input.items);};
  const stale=await plan();
  await s.setItemArrivalStatus(target(id),deleted.id,1,'arrived');
  await assert.rejects(s.updateOrder(id,1,input,{arrivalConfirmation:stale}),{code:'arrival_delete'});
  await s.saveShopArrivalSettings(shopId,1,false);
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'correct_payment','incorrect');
  const before=await readBackupData(f.adapter);
  await assert.rejects(s.updateOrder(id,3,input,{arrivalConfirmation:await plan()}),locked);
  assert.deepEqual(await readBackupData(f.adapter),before);
});

test('[A2] list progress counts rows, handles mixed tracking and renders both languages',async t=>{
  const f=await setup(t),s=f.store,id=await order(f,{count:3});
  assert.equal(await s.getArrivalSummaries(),null);
  const {shopId}=await enable(s);
  assert.equal(progress((await s.getArrivalSummaries()).get(id)),'未追蹤到貨');
  await s.startOrderArrivalTracking(target(id));
  const input=toInput(await s.getOrder(id)),[a,b]=input.items;
  await s.setItemArrivalStatus(target(id),a.id,1,'arrived');
  await s.setItemArrivalStatus(target(id),b.id,1,'out_of_stock');
  await s.saveShopArrivalSettings(shopId,1,false);
  input.items.push({id:'draft',name:'Other',price:'1',quantity:'10'});
  await s.updateOrder(id,1,input);
  await enable(s);
  const summary=(await s.getArrivalSummaries()).get(id);
  assert.equal(progress(summary),'已到貨 1/4 項 · 斷貨 1 項 · 未追蹤 1 項');
  await language.initialize({getItem:async()=> 'en',setItem:async()=>{}},['en']);
  assert.equal(progress(summary),'Arrived 1/4 · Out of stock 1 · Not tracked 1');
  assert.deepEqual(['pending','arrived','out_of_stock'].map(statusLabel),['Pending','Arrived','Out of stock']);
  await language.select('zh-HK');
  await s.startOrderArrivalTracking(target(id,2,3));
  assert.equal(progress((await s.getArrivalSummaries()).get(id)),'已到貨 1/4 項 · 斷貨 1 項');
});

test('[A2] UI uses strictest lifecycle and verified evidence even when payment history looks normal',async t=>{
  const f=await setup(t),s=f.store;
  await enable(s);
  const id=await order(f);
  await s.changeStatus(id,1,'mark_paid','');
  const detail=await s.getOrder(id);
  assert.equal(managementPermissions(detail.order,true,false).note,true);
  f.db.exec('DROP TRIGGER financial_evidence_lock_update');
  f.db.prepare('UPDATE financial_locks SET snapshot_hash=? WHERE order_id=?').run('b'.repeat(64),id);
  const snapshot=await s.getOrderArrivals(id);
  assert.equal(snapshot.evidenceValid,false);
  const denied={arrival:false,note:false,confirmCompleted:false};
  assert.deepEqual(managementPermissions(detail.order,snapshot.evidenceValid,true),denied);
  assert.deepEqual(managementPermissions({...detail.order,order_status:'cancelled',payment_status:'refunded'},true,true),denied);
});
