import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, order } from './helpers/notice-bilingual.mjs';
import { readBackupData, validateDataAsync } from '../src/backup/data.ts';
import { webFinancialDigest } from '../src/data/financialLockLedger.ts';
import { reversible } from '../src/data/prepayments.ts';

async function setup(t,version=19) {
  const f=await fixture(version);
  t.after(()=>f.db.close());
  const s=f.store,c=await s.saveCustomer({name:'Buyer'});
  const request=(revision,kind='deposit',amount='10',extra={})=>({
    customerId:c.id,shopId:c.shop_id,customerRevision:1,currency:'HKD',requestId:randomUUID(),
    revision,kind,amount,note:'Private',date:'2026-10-28',...extra,
  });
  const post=(...args)=>s.recordPrepayment(request(...args));
  const account=async()=> (await s.getPrepayments(c.id)).accounts[0];
  return {...f,s,c,request,post,account};
}
const invalid={code:'validation'},conflict={code:'conflict'};

for(const currency of ['HKD','CNY','TWD','JPY','KRW']) test('[A2] independent balances and exact precision '+currency,async t=>{
  const {s,c,post}=await setup(t);
  const whole=['JPY','KRW'].includes(currency);
  await assert.rejects(post(0,'deposit',whole?'1.00':'1.001',{currency}),invalid);
  await post(0,'deposit',whole?'120':'1.20',{currency});
  const accounts=await post(1,'refund',whole?'20':'0.20',{currency});
  assert.equal(accounts.length,5);
  for(const a of accounts) assert.equal(a.balance,a.currency===currency?100:0);
  assert.equal((await s.getCustomer(c.id)).canDelete,false);
  assert.equal((await s.getCurrencyHome()).quota.used,0);
});
test('[A2] deposits, refunds, multiple partial corrections and linked refund reversal reconcile',async t=>{
  const {post,account,s,c}=await setup(t);
  await post(0);
  const originalId=(await account()).entries[0].id;
  await post(1,'refund','8');
  const refund=(await account()).entries[0].id;
  await assert.rejects(post(2,'refund','2.01'),invalid);
  await assert.rejects(post(2,'reversal','3',{originalId}),invalid);
  await post(2,'reversal','2',{originalId});
  await assert.rejects(post(3,'reversal','1',{originalId:(await account()).entries[0].id}),invalid);
  await post(3,'reversal','3',{originalId:refund});
  await assert.rejects(post(4,'reversal','5.01',{originalId:refund}),invalid);
  await post(4,'reversal','5',{originalId:refund});
  await post(5,'deposit','10');
  await assert.rejects(post(6,'reversal','8.01',{originalId}),invalid);
  await post(6,'reversal','8',{originalId});
  await post(7,'refund','10');
  const a=await account();
  assert.deepEqual(a.entries.map(r=>r.balance_after),[0,1000,1800,800,300,0,200,1000]);
  assert.equal(reversible(a,a.entries.at(-1)),0);
  assert.equal(a.balance,0);
  await assert.rejects(s.deleteCustomer(c.id,1),{code:'locked'});
});
test('[A2] stale snapshots, duplicate submission and request ID reuse cannot post twice',async t=>{
  const {s,c,request,post,account}=await setup(t);
  const input=request(0);
  const first=s.recordPrepayment(input);
  const duplicate=s.recordPrepayment(input);
  input.amount='1000';
  const results=await Promise.allSettled([first,duplicate,post(0)]);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','rejected','rejected']);
  await assert.rejects(post(1,'deposit','1',{requestId:input.requestId}),conflict);
  await assert.rejects(post(0,'deposit','2',{currency:'JPY',requestId:input.requestId}),conflict);
  await s.saveCustomer({name:'Changed'},c);
  await assert.rejects(post(1),conflict);
  assert.equal((await account()).balance,1000);
});
test('[A2] rejects foreign accounts, wrong customers, cross-currency links and non-existent originals',async t=>{
  const {s,post,account}=await setup(t);
  const other=await s.saveCustomer({name:'Other'});
  await post(0);
  const originalId=(await account()).entries[0].id;
  await assert.rejects(post(1,'deposit','1',{shopId:'foreign'}),conflict);
  await assert.rejects(post(1,'deposit','1',{customerId:'missing'}),{code:'missing'});
  for(const extra of [{customerId:other.id},{currency:'JPY'}])
    await assert.rejects(post(0,'reversal','1',{originalId,...extra}),invalid);
  await assert.rejects(post(1,'reversal','1',{originalId:'missing'}),invalid);
  await assert.rejects(post(1,'refund','1',{originalId}));
  assert.equal((await account()).revision,1);
});
test('[A2] invalid amounts, calendar dates, notes, precision and overflow fail closed',async t=>{
  const {post,account}=await setup(t);
  for(const amount of ['0','-1','0.001','1e3','1,000','90071992547409.92'])
    await assert.rejects(post(0,'deposit',amount),invalid);
  for(const extra of [{date:'2026-02-29'},{date:'2099-01-01'},{note:'x'.repeat(501)},{note:'\0'}])
    await assert.rejects(post(0,'deposit','1',extra),invalid);
  await assert.rejects(post(0,'deposit','1',{currency:'USD'}));
  await post(0,'deposit','90071992547409.91');
  await assert.rejects(post(1,'deposit','0.01'),invalid);
  assert.equal((await account()).balance,Number.MAX_SAFE_INTEGER);
});
test('[A2] every movement rolls back its account write on ledger failure',async t=>{
  const {db,account,post}=await setup(t);
  for(const kind of ['deposit','refund','reversal']){
    const before=await account();
    db.exec("CREATE TEMP TRIGGER inject BEFORE INSERT ON prepayment_entries BEGIN SELECT RAISE(ABORT,'injected'); END");
    await assert.rejects(post(before.revision,kind,'1',{originalId:kind==='reversal'?before.entries[0].id:undefined}),/injected/);
    assert.deepEqual(await account(),before);
    db.exec('DROP TRIGGER inject');
    if(kind==='deposit') await post(0);
  }
});
test('[A2] immutable entries, tampered balances and linked evidence block reads, writes and import',async t=>{
  const {db,adapter,account,post}=await setup(t);
  await post(0);
  await post(1,'reversal','1',{originalId:(await account()).entries[0].id});
  for(const sql of ['UPDATE prepayment_entries SET note=note','DELETE FROM prepayment_entries','INSERT OR REPLACE INTO prepayment_entries SELECT * FROM prepayment_entries'])
    assert.throws(()=>db.exec(sql),/prepayment/);
  const data=await readBackupData(adapter);
  for(const change of [{original_id:null},{delta:100},{position:3},{currency:'JPY'},{balance_after:0},{extra:'x'}]){
    const broken=structuredClone(data);
    Object.assign(broken.prepayment_entries.find(e=>e.kind==='reversal'),change);
    await assert.rejects(validateDataAsync(broken,webFinancialDigest));
  }
  db.exec('UPDATE prepayment_accounts SET balance=1');
  await assert.rejects(account(),{code:'prepayment_data'});
  await assert.rejects(post(2),{code:'prepayment_data'});
  await assert.rejects(readBackupData(adapter),{code:'prepayment_data'});
});
test('[A2] v18 upgrade preserves orders and payment evidence, failed v19 migration is atomic',async t=>{
  const {s,c,db,adapter}=await setup(t,18);
  const id=await order({store:s,version:18});
  await s.changeStatus(id,1,'mark_paid','');
  const before=await readBackupData(adapter),exec=adapter.exec;
  adapter.exec=async sql=>{if(sql==='PRAGMA user_version=19')throw Error('injected'); await exec(sql);};
  await assert.rejects(s.initialize(),/injected/);
  assert.equal(db.prepare('PRAGMA user_version').get().user_version,18);
  assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'prepayment_%'").get().n,0);
  adapter.exec=exec;
  await s.initialize();
  assert.deepEqual(await readBackupData(adapter),before);
  assert.ok((await s.getPrepayments(c.id)).accounts.every(a=>a.balance===0 && !a.entries.length));
});
