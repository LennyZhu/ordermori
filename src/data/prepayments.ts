import { countChars, DomainError } from '../domain/model.ts';
import { getMinorUnitDigits, isSupportedCurrency, SUPPORTED_CURRENCIES } from '../domain/staged/currency.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { parseMoney } from '../domain/staged/money.ts';
import type { DatabasePort } from './store.ts';

export const PREPAYMENT_MIGRATION = { version:19, sql:`
CREATE TABLE prepayment_accounts (
 shop_id TEXT NOT NULL, customer_id TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('HKD','CNY','TWD','JPY','KRW')),
 balance INTEGER NOT NULL CHECK(typeof(balance)='integer' AND balance BETWEEN 0 AND 9007199254740991),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 PRIMARY KEY(shop_id,customer_id,currency),
 FOREIGN KEY(customer_id,shop_id) REFERENCES customers(id,shop_id) ON DELETE RESTRICT
);
CREATE TABLE prepayment_entries (
 id TEXT NOT NULL PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, currency TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position>0),
 kind TEXT NOT NULL CHECK(kind IN ('deposit','refund','reversal')),
 original_id TEXT REFERENCES prepayment_entries(id),
 delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta!=0 AND delta BETWEEN -9007199254740991 AND 9007199254740991),
 balance_after INTEGER NOT NULL CHECK(typeof(balance_after)='integer' AND balance_after BETWEEN 0 AND 9007199254740991),
 occurred_on TEXT NOT NULL, note TEXT NOT NULL CHECK(length(note)<=500), recorded_at TEXT NOT NULL,
 UNIQUE(shop_id,customer_id,currency,position),
 FOREIGN KEY(shop_id,customer_id,currency) REFERENCES prepayment_accounts(shop_id,customer_id,currency),
 CHECK((kind='deposit' AND delta>0 AND original_id IS NULL) OR
       (kind='refund' AND delta<0 AND original_id IS NULL) OR
       (kind='reversal' AND original_id IS NOT NULL))
);
CREATE TRIGGER prepayment_no_update BEFORE UPDATE ON prepayment_entries
 BEGIN SELECT RAISE(ABORT,'immutable prepayment'); END;
CREATE TRIGGER prepayment_no_delete BEFORE DELETE ON prepayment_entries
 BEGIN SELECT RAISE(ABORT,'immutable prepayment'); END;
CREATE TRIGGER prepayment_no_replace BEFORE INSERT ON prepayment_entries
 WHEN EXISTS(SELECT 1 FROM prepayment_entries WHERE id=NEW.id OR
  (shop_id=NEW.shop_id AND customer_id=NEW.customer_id AND currency=NEW.currency AND position=NEW.position))
 BEGIN SELECT RAISE(ABORT,'duplicate prepayment'); END;
`};

export interface Account {
  shop_id:string; customer_id:string; currency:CurrencyCode; balance:number; revision:number;
}
export interface Entry extends Pick<Account,'shop_id'|'customer_id'|'currency'> {
  id:string; position:number; kind:'deposit'|'refund'|'reversal'|'apply'|'return'; original_id:string|null;
  delta:number; balance_after:number; occurred_on:string; note:string; recorded_at:string;
}
export interface Posting {
  shopId:string; customerId:string; customerRevision:number; currency:CurrencyCode; revision:number;
  requestId:string; kind:'deposit'|'refund'|'reversal'; originalId?:string; amount:string; date:string; note:string;
}

export function calendarDate(date:Date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function validDate(day:string) {
  if(typeof day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date=new Date(day+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===day;
}
const validNote=(v:string)=>typeof v==='string' && countChars(v)<=500 && !v.includes('\0');
const validId=(id:string)=>typeof id==='string' && !!id.trim() && id.length<=128 && !id.includes('\0');
const invalid=():never=>{throw new DomainError('prepayment_data','預付款結餘與交易紀錄不符，已停止操作。');};
const accountFields=['shop_id','customer_id','currency','balance','revision'];
const entryFields=['id','shop_id','customer_id','currency','position','kind','original_id','delta','balance_after','occurred_on','note','recorded_at'];
const exact=(row:object,fields:string[])=>Object.keys(row).length===fields.length && fields.every(k=>Object.hasOwn(row,k));
const key=(row:Pick<Account,'shop_id'|'customer_id'|'currency'>)=>JSON.stringify([row.shop_id,row.customer_id,row.currency]);

// Only posting order determines balances. Customer-supplied dates can be backdated.
export function reconcile(accounts:Account[],entries:Entry[]) {
  const debits=new Map<string,import('./orderCredit.ts').CreditEvent>();
  const returned=new Set<string>();
  const totals=new Map<string,{balance:number;revision:number;reserved:number}>();
  const remaining=new Map<string,number>(),ids=new Set<string>();
  for(const a of accounts) {
    if(!exact(a,accountFields) || !isSupportedCurrency(a.currency) || totals.has(key(a)) ||
      !Number.isSafeInteger(a.revision) || a.revision<1 || !Number.isSafeInteger(a.balance)) invalid();
    totals.set(key(a),{balance:0,revision:0,reserved:0});
  }
  for(const row of [...entries].sort((a,b)=>a.position-b.position)) {
    const total=totals.get(key(row))??invalid();
    const credit=row.kind==='apply'||row.kind==='return';
    if(!exact(row,credit?[...entryFields,'snapshot_hash','order_id','request_id','order_total']:entryFields) || !validId(row.id) || ids.has(row.id) || row.position!==total.revision+1 ||
       !validDate(row.occurred_on) || typeof row.recorded_at!=='string' || !Number.isFinite(Date.parse(row.recorded_at)) ||
       !validNote(row.note) || !Number.isSafeInteger(row.delta) || !row.delta) invalid();
    ids.add(row.id);
    if(credit) {
      const event=row as import('./orderCredit.ts').CreditEvent;
      if(!/^[a-f0-9]{64}$/.test(event.snapshot_hash)||!validId(event.order_id)||!validId(event.request_id)||!Number.isSafeInteger(event.order_total)||event.order_total<Math.abs(event.delta)) invalid();
      if(event.kind==='apply') {
        if(event.delta>=0 || event.original_id!==null || debits.has(event.order_id)) invalid();
        debits.set(event.order_id,event);
      } else {
        const debit=debits.get(event.order_id)??invalid();
        if(returned.has(event.order_id)||event.original_id!==debit.id || key(event)!==key(debit) || event.delta!==-debit.delta ||
           event.request_id!==debit.request_id || event.order_total!==debit.order_total || event.snapshot_hash!==debit.snapshot_hash || event.note!==debit.note) invalid();
        returned.add(event.order_id);
      }
    } else if(row.kind==='reversal') {
      const source=JSON.stringify([key(row),row.original_id]);
      const left=remaining.get(source)??invalid();
      if(Math.sign(left)===Math.sign(row.delta) || Math.abs(row.delta)>Math.abs(left)) invalid();
      remaining.set(source,left+row.delta);
    } else {
      if(row.original_id!==null || row.kind!==(row.delta>0?'deposit':'refund')) invalid();
      remaining.set(JSON.stringify([key(row),row.id]),row.delta);
    }
    if(credit) total.reserved-=row.delta;
    total.revision++;
    total.balance+=row.delta;
    if(total.balance<0 || !Number.isSafeInteger(total.balance+total.reserved) || row.balance_after!==total.balance) invalid();
  }
  for(const a of accounts) {
    const total=totals.get(key(a))!;
    if(total.balance!==a.balance || total.revision!==a.revision) invalid();
  }
}

export async function readAccounts(db:DatabasePort,shop:string,customer:string) {
  const params=[shop,customer];
  const accounts=await db.all<Account>('SELECT * FROM prepayment_accounts WHERE shop_id=? AND customer_id=?',params);
  const entries=await db.all<Entry>('SELECT * FROM prepayment_entries WHERE shop_id=? AND customer_id=? ORDER BY position DESC',params);
  if((await db.first<{user_version:number}>('PRAGMA user_version'))!.user_version>=20) {
    entries.push(...await db.all<Entry>('SELECT * FROM order_credit_events WHERE shop_id=? AND customer_id=?',params));
    entries.sort((a,b)=>b.position-a.position);
  }
  reconcile(accounts,entries);
  return SUPPORTED_CURRENCIES.map(currency=>({
    ...accounts.find(a=>a.currency===currency)??{shop_id:shop,customer_id:customer,currency,balance:0,revision:0},
    entries:entries.filter(e=>e.currency===currency),
  }));
}
export type Statement=Awaited<ReturnType<typeof readAccounts>>[number];
export function reversible(account:Statement,entry:Entry) {
  if(entry.kind!=='deposit' && entry.kind!=='refund') return 0;
  return Math.abs(entry.delta)-account.entries.reduce((n,e)=>e.original_id===entry.id?n+Math.abs(e.delta):n,0);
}

export function previewPosting(account:Statement,input:Posting,now:Date) {
  if(input.shopId!==account.shop_id || input.customerId!==account.customer_id || input.currency!==account.currency || input.revision!==account.revision ||
     !validId(input.requestId) || account.entries.some(e=>e.id===input.requestId))
    throw new DomainError('conflict','資料已變更，請重新核對。');
  if(!validDate(input.date) || input.date>calendarDate(now)) throw new DomainError('validation','請填寫有效日期，不能晚於今天。');
  if(!validNote(input.note)) throw new DomainError('validation','交易備註最多 500 字。');
  let amount=0;
  try { amount=parseMoney(input.amount,input.currency).minor; } catch { /* show the currency-specific guidance below */ }
  if(!amount) throw new DomainError('validation',getMinorUnitDigits(input.currency)===0?'請輸入正整數金額。':'請輸入大於零的金額，最多兩位小數。');
  let delta=amount;
  if(input.kind==='reversal') {
    const original=account.entries.find(e=>e.id===input.originalId);
    if(!original || amount>reversible(account,original)) throw new DomainError('validation','沖正金額超過原交易尚可沖正的金額。');
    delta=original.delta>0?-amount:amount;
  } else {
    if(input.originalId!==undefined || !['deposit','refund'].includes(input.kind)) invalid();
    if(input.kind==='refund') delta=-amount;
  }
  const balance=account.balance+delta;
  if(balance<0) throw new DomainError('validation','可用預付款不足。');
  // Reserve enough integer range to return every outstanding order in full.
  const reserved=account.entries.reduce((sum,e)=>e.kind==='apply'||e.kind==='return'?sum-e.delta:sum,0);
  if(!Number.isSafeInteger(balance+reserved)) throw new DomainError('validation','預付款結餘超出可記錄範圍。');
  return {delta,balance};
}

export async function postEntry(db:DatabasePort,shop:string,input:Posting,now:string) {
  const statements=await readAccounts(db,shop,input.customerId);
  const account=statements.find(a=>a.currency===input.currency)??invalid();
  const {delta,balance}=previewPosting(account,input,new Date(now));
  if(await db.first('SELECT id FROM prepayment_entries WHERE id=?',[input.requestId]))
    throw new DomainError('conflict','資料已變更，請重新核對。');
  const args=[shop,input.customerId,input.currency];
  const write=account.revision===0
    ? await db.run('INSERT INTO prepayment_accounts(shop_id,customer_id,currency,balance,revision) VALUES(?,?,?,?,1)',[...args,balance])
    : await db.run('UPDATE prepayment_accounts SET balance=?,revision=revision+1 WHERE shop_id=? AND customer_id=? AND currency=? AND revision=?',[balance,...args,account.revision]);
  if(write.changes!==1) invalid();
  const result=await db.run(`INSERT INTO prepayment_entries(id,shop_id,customer_id,currency,position,kind,original_id,delta,balance_after,occurred_on,note,recorded_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,[input.requestId,...args,account.revision+1,input.kind,input.originalId??null,delta,balance,input.date,input.note,now]);
  if(result.changes!==1) invalid();
  return readAccounts(db,shop,input.customerId);
}
