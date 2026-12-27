import { webFinancialDigest } from './financialLockLedger.ts';
import type { PaymentLinkSha256 } from '../domain/paymentLink.ts';
import { DomainError } from '../domain/model.ts';
import type { Order } from '../domain/model.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import type { DatabasePort } from './store.ts';
import { calendarDate, readAccounts } from './prepayments.ts';
import type { Entry } from './prepayments.ts';

// Apply only after the items, customer and payment snapshot have been written.
const locks=['order_items','order_customers','order_payment_snapshots'].flatMap(table=>
  ['insert','update','delete'].map(op=>{
    const sides=op==='update'?['OLD','NEW']:[op==='insert'?'NEW':'OLD'];
    const check=sides.map(side=>`EXISTS(SELECT 1 FROM order_credit_events WHERE order_id=${side}.order_id)`);
    if(op==='insert' && table==='order_items') check.push('EXISTS(SELECT 1 FROM order_items i JOIN order_credit_events c ON c.order_id=i.order_id WHERE i.id=NEW.id)');
    return `CREATE TRIGGER credit_${table}_${op} BEFORE ${op} ON ${table}
 WHEN ${check.join(' OR ')} BEGIN SELECT RAISE(ABORT,'locked credit order'); END;`;
  })).join('\n');

export const CREDIT_MIGRATION={version:20,sql:`
CREATE TABLE order_credit_events (
 id TEXT NOT NULL PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, currency TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position>0),
 kind TEXT NOT NULL, original_id TEXT REFERENCES order_credit_events(id),
 delta INTEGER NOT NULL CHECK(typeof(delta)='integer'),
 balance_after INTEGER NOT NULL CHECK(typeof(balance_after)='integer' AND balance_after BETWEEN 0 AND 9007199254740991),
 occurred_on TEXT NOT NULL, note TEXT NOT NULL, recorded_at TEXT NOT NULL,
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), order_id TEXT NOT NULL, request_id TEXT NOT NULL, order_total INTEGER NOT NULL CHECK(order_total>=abs(delta)),
 UNIQUE(order_id,kind), UNIQUE(request_id,kind), UNIQUE(shop_id,customer_id,currency,position),
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id),
 FOREIGN KEY(shop_id,customer_id,currency) REFERENCES prepayment_accounts(shop_id,customer_id,currency),
 CHECK((kind='apply' AND delta<0 AND original_id IS NULL) OR
       (kind='return' AND delta>0 AND original_id IS NOT NULL))
);
CREATE TRIGGER credit_apply BEFORE INSERT ON order_credit_events WHEN NEW.kind='apply' AND NOT EXISTS(
 SELECT 1 FROM orders o JOIN order_customers c ON o.id=c.order_id JOIN drafts d ON d.request_id=o.creation_request_id
 WHERE o.id=NEW.order_id AND c.customer_id=NEW.customer_id AND d.shop_id=NEW.shop_id AND d.is_active=1
 AND o.shop_id=NEW.shop_id AND o.order_status='active' AND o.payment_status='unpaid' AND o.revision=1
 AND o.financial_locked_at IS NULL AND o.currency=NEW.currency AND o.total_cents=NEW.order_total
 AND o.creation_request_id=NEW.request_id AND o.order_number=NEW.note
 AND NOT EXISTS(SELECT 1 FROM financial_locks WHERE order_id=o.id OR request_id=o.creation_request_id))
 BEGIN SELECT RAISE(ABORT,'invalid credit source'); END;
CREATE TRIGGER credit_return BEFORE INSERT ON order_credit_events WHEN NEW.kind='return' AND NOT EXISTS(
 SELECT 1 FROM order_credit_events WHERE id=NEW.original_id AND order_id=NEW.order_id AND kind='apply'
 AND delta=-NEW.delta AND customer_id=NEW.customer_id AND currency=NEW.currency AND shop_id=NEW.shop_id
 AND snapshot_hash=NEW.snapshot_hash AND request_id=NEW.request_id AND order_total=NEW.order_total)
 BEGIN SELECT RAISE(ABORT,'invalid credit return'); END;
CREATE TRIGGER credit_no_update BEFORE UPDATE ON order_credit_events BEGIN SELECT RAISE(ABORT,'immutable credit'); END;
CREATE TRIGGER credit_no_delete BEFORE DELETE ON order_credit_events BEGIN SELECT RAISE(ABORT,'immutable credit'); END;
CREATE TRIGGER credit_no_replace BEFORE INSERT ON order_credit_events
 WHEN EXISTS(SELECT 1 FROM order_credit_events WHERE id=NEW.id OR
 (kind=NEW.kind AND (order_id=NEW.order_id OR request_id=NEW.request_id)) OR
 (shop_id=NEW.shop_id AND customer_id=NEW.customer_id AND currency=NEW.currency AND position=NEW.position))
 OR EXISTS(SELECT 1 FROM prepayment_entries WHERE id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'duplicate credit'); END;
CREATE TRIGGER credit_manual BEFORE INSERT ON prepayment_entries
 WHEN EXISTS(SELECT 1 FROM order_credit_events WHERE id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'duplicate credit'); END;
CREATE TRIGGER credit_order BEFORE UPDATE OF id,shop_id,order_number,creation_request_id,currency,minor_unit_digits,
 buyer_identifier,shop_name_snapshot,shop_description_snapshot,shipping_method,subtotal_cents,discount_cents,
 shipping_cents,total_cents,note,created_at ON orders WHEN EXISTS(SELECT 1 FROM order_credit_events WHERE order_id=OLD.id)
 BEGIN SELECT RAISE(ABORT,'locked credit order'); END;
CREATE TRIGGER credit_identity BEFORE INSERT ON orders WHEN EXISTS(
 SELECT 1 FROM order_credit_events WHERE order_id=NEW.id OR request_id=NEW.creation_request_id OR note=NEW.order_number)
 BEGIN SELECT RAISE(ABORT,'locked credit identity'); END;
CREATE TRIGGER credit_status BEFORE UPDATE ON orders WHEN EXISTS(SELECT 1 FROM order_credit_events
 WHERE order_id=OLD.id AND kind='apply' AND ((-delta=order_total AND NEW.payment_status='unpaid') OR
 (OLD.order_status='cancelled' AND NEW.order_status!='cancelled')))
 BEGIN SELECT RAISE(ABORT,'locked credit status'); END;
${locks}
`};

export type Credit={customerId:string;customerRevision:number;currency:CurrencyCode;revision:number;amount:number};
export type CreditEvent=Entry & {kind:'apply'|'return';snapshot_hash:string;order_id:string;request_id:string;order_total:number};
export const creditError=()=>new DomainError('conflict','請重新核對客戶、可用結餘及抵扣金額。');

type Row=Record<string,unknown>;
export function creditSnapshot(order:Row,items:Row[],payment:Row|undefined,customer:string,amount:number,digest:PaymentLinkSha256) {
  return digest(JSON.stringify(['OrderMori/order-credit/1',customer,amount,
    order.id,order.shop_id,order.creation_request_id,order.order_number,order.created_at,
    order.currency,order.minor_unit_digits,order.buyer_identifier,order.shipping_method,order.shop_name_snapshot,order.shop_description_snapshot,
    order.subtotal_cents,order.discount_cents,order.shipping_cents,order.total_cents,order.note,
    [...items].sort((a,b)=>Number(a.position)-Number(b.position)).map(i=>
      [i.id,i.position,i.name_snapshot,i.quantity,i.unit_price_cents,i.line_total_cents,...(i.variant_snapshot?[i.variant_snapshot]:[])]),
    payment?[payment.kind,payment.payload,payment.qr_asset_id]:null]));
}
async function snapshot(db:DatabasePort,order:Order,customer:string,amount:number) {
  const items=await db.all<Row>('SELECT * FROM order_items WHERE order_id=?',[order.id]);
  const payment=await db.first<Row>('SELECT * FROM order_payment_snapshots WHERE order_id=?',[order.id]);
  return creditSnapshot({...order},items,payment??undefined,customer,amount,db.sha256??webFinancialDigest);
}

export async function readCredit(db:DatabasePort,order:Order) {
  if ((await db.first<{user_version:number}>('PRAGMA user_version'))!.user_version<20) return;
  const rows=await db.all<CreditEvent>('SELECT * FROM order_credit_events WHERE order_id=?',[order.id]);
  if(!rows.length) return;
  const debit=rows.find(e=>e.kind==='apply');
  const returned=order.order_status==='cancelled'||order.payment_status==='refunded';
  if(!debit || rows.length!==(returned?2:1) || debit.shop_id!==order.shop_id || debit.request_id!==order.creation_request_id ||
    debit.currency!==order.currency || debit.order_total!==order.total_cents || debit.note!==order.order_number ||
    (-debit.delta===order.total_cents && order.payment_status==='unpaid') ||
    !await db.first('SELECT 1 FROM order_customers WHERE order_id=? AND shop_id=? AND customer_id=?',[order.id,order.shop_id,debit.customer_id]))
    throw creditError();
  if(debit.snapshot_hash!==await snapshot(db,order,debit.customer_id,-debit.delta)) throw creditError();
  return debit;
}

// Called only within the same write transaction as the order lifecycle event.
export async function postCredit(db:DatabasePort,order:Order,source:Credit|CreditEvent,id:string,now:string) {
  const returning='order_id' in source;
  const customer=returning?source.customer_id:source.customerId;
  const account=(await readAccounts(db,order.shop_id,customer)).find(a=>a.currency===order.currency);
  if(!account || source.currency!==account.currency || (!returning && account.revision!==source.revision)) throw creditError();
  const delta=returning?-source.delta:-source.amount;
  const balance=account.balance+delta;
  if(!Number.isSafeInteger(delta)|| !delta || Math.abs(delta)>order.total_cents || !Number.isSafeInteger(balance)||balance<0) throw creditError();
  const hash=returning?source.snapshot_hash:await snapshot(db,order,customer,-delta);
  const args=[order.shop_id,customer,account.currency];
  const update=await db.run('UPDATE prepayment_accounts SET balance=?,revision=revision+1 WHERE shop_id=? AND customer_id=? AND currency=? AND revision=?',[balance,...args,account.revision]);
  if(update.changes!==1) throw creditError();
  const write=await db.run(`INSERT INTO order_credit_events(id,shop_id,customer_id,currency,position,kind,original_id,delta,balance_after,occurred_on,note,recorded_at,order_id,request_id,order_total,snapshot_hash)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,[id,...args,account.revision+1,returning?'return':'apply',returning?source.id:null,delta,balance,calendarDate(new Date(now)),order.order_number,now,order.id,order.creation_request_id,order.total_cents,hash]);
  if(write.changes!==1) throw creditError();
  await readAccounts(db,order.shop_id,customer);
}

// A development build initialized v20 before the credit snapshot and its
// guards were finalized. Repair only that exact, unused layout. The caller
// holds BEGIN IMMEDIATE, so no posting can race the empty-table check.
export async function repairPreviewCreditSchema(db:DatabasePort) {
  const table=await db.first<{sql:string}>("SELECT sql FROM sqlite_master WHERE type='table' AND name='order_credit_events'");
  if(table?.sql.includes('snapshot_hash')) return;
  const fail=()=>new DomainError('data','預付款資料表結構不符，已停止操作並保留原有資料。');
  const statements=CREDIT_MIGRATION.sql.trim().split(/;\n(?=CREATE TRIGGER )/).map(sql=>sql.replace(/;$/,''));
  const previewTable=statements[0].replace('snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64), ','');
  if(!table || table.sql!==previewTable || await db.first('SELECT 1 FROM order_credit_events LIMIT 1')) throw fail();

  const previewTriggers=statements.slice(1).filter(sql=>!/^CREATE TRIGGER credit_(apply|return|identity) /.test(sql));
  const actual=await db.all<{sql:string}>(`SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND type!='table'
    AND (tbl_name='order_credit_events' OR name GLOB 'credit_*' OR instr(lower(sql),'order_credit_events')>0)`);
  if(actual.length!==previewTriggers.length || actual.some(row=>!previewTriggers.includes(row.sql))) throw fail();
  for(const sql of previewTriggers) {
    const name=/^CREATE TRIGGER (credit_[a-z_]+) /.exec(sql)?.[1];
    if(!name) throw fail();
    await db.exec(`DROP TRIGGER ${name}`);
  }
  await db.exec('DROP TABLE order_credit_events');
  await db.exec(CREDIT_MIGRATION.sql);
}
