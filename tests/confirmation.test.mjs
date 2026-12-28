import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/notice-bilingual.mjs';
import { currencyOrderInput } from '../src/domain/currencyOrder.ts';
import { noticeTextBlocks } from '../src/domain/notice.ts';
import { readBackupData } from '../src/backup/data.ts';

const options={template:'editorial',locale:'zh-HK',removeBranding:false};
async function setup(t){
  const f=await fixture();
  t.after(()=>f.db.close());
  const s=f.store,d=await s.openCurrencyDraft();
  const id=await s.createCurrencyOrder(d.requestId,currencyOrderInput({...d.input,buyer:'Amy',note:'Hidden',shipping:'custom',shippingFee:'5',discount:'10',
    items:[{id:'i',name:'Tee',variant:'Blue / M',price:'60',quantity:'2'}]},'HKD'));
  return {...f,s,id};
}

test('[160 A1B] saved order without payment method can be confirmed, not billed',async t=>{
  const {s,id,adapter}=await setup(t);
  const before=await readBackupData(adapter);
  const doc=await s.getOrderConfirmation(id,1,options),blocks=noticeTextBlocks(doc);
  assert.equal(blocks['item-0-name'],'Tee · Blue / M');
  assert.equal(blocks.buyer,'Amy');
  assert.equal(blocks.total,'HK$115.00');
  assert.equal(blocks.delivery,'HK$5.00');
  assert.equal(blocks.discount,'− HK$10.00');
  assert.doesNotMatch(JSON.stringify(doc),/Hidden/);
  await assert.rejects(s.getPaymentRequest(id));
  assert.deepEqual(await readBackupData(adapter),before);
  await s.changeStatus(id,1,'cancel','Cancel');
  await assert.rejects(s.getOrderConfirmation(id,2,options));
});

test('[160 A1B] paid and completed are eligible, stale and inconsistent evidence blocked',async t=>{
  const {s,id,db}=await setup(t);
  await s.changeStatus(id,1,'mark_paid','');
  await assert.rejects(s.getOrderConfirmation(id,1,options),{code:'conflict'});
  assert.match(noticeTextBlocks(await s.getOrderConfirmation(id,2,options)).title,/已付款/);
  await s.changeStatus(id,2,'fulfill','');
  assert.equal((await s.getOrderConfirmation(id,3,options)).paid,true);
  db.exec("DROP TRIGGER financial_evidence_lock_update; UPDATE financial_locks SET snapshot_hash=printf('%064d',0)");
  await assert.rejects(s.getOrderConfirmation(id,3,options),{code:'locked'});
});
