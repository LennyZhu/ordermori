import { itemLabel } from '../domain/variant.ts';
import { DomainError, financialState } from '../domain/model.ts';
import type { Order, History, OrderItem } from '../domain/model.ts';
import { currencyContext } from '../domain/currencyOrder.ts';
import { isSupportedCurrency, SUPPORTED_CURRENCIES } from '../domain/staged/currency.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { type BusinessRange, hongKongDay, validBusinessRange } from '../domain/businessDates.ts';
import { validQuotaPeriod } from '../domain/quota.ts';
import { batchConflict } from './batches.ts';
import { verifiedOrderData } from './readyOrders.ts';
import { visibleOrder } from './cancelledOrders.ts';
import type { DatabasePort } from './store.ts';

export const COST_MIGRATION={version:21,sql:`
CREATE TABLE order_costs (
 order_id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL,
 currency TEXT NOT NULL CHECK(currency IN ('HKD','CNY','TWD','JPY','KRW')),
 freight INTEGER CHECK(freight IS NULL OR (typeof(freight)='integer' AND freight BETWEEN 0 AND 9007199254740991)),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 updated_at TEXT NOT NULL,
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id) ON DELETE CASCADE
);
CREATE TABLE order_item_costs (
 item_id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL REFERENCES order_costs(order_id) ON DELETE CASCADE,
 shop_id TEXT NOT NULL, unit_cost INTEGER NOT NULL CHECK(typeof(unit_cost)='integer' AND unit_cost BETWEEN 0 AND 9007199254740991),
 FOREIGN KEY(item_id,order_id,shop_id) REFERENCES order_items(id,order_id,shop_id) ON DELETE CASCADE
);
CREATE INDEX costs_by_order ON order_item_costs(order_id);
`};

type Minor=number|null;
export type CostInput={orderId:string;orderRevision:number;revision:number;currency:CurrencyCode;freight:Minor;
  items:{id:string;unit:Minor}[]};
export type CostRow={order_id:string;shop_id:string;currency:CurrencyCode;freight:Minor;revision:number;updated_at:string};
export type ItemCost={item_id:string;order_id:string;shop_id:string;unit_cost:number};
const invalid=():never=>{throw new DomainError('cost','請核對成本金額、貨幣及商品資料。');};
const conflict=():never=>{throw new DomainError('conflict','資料已變更，請重新核對。');};
const checked=(n:number)=>Number.isSafeInteger(n)?n:invalid();
const amount=(n:number)=>n>=0?checked(n):invalid();
export function lineCost(unit:number,quantity:number) {
  return checked(amount(unit)*amount(quantity));
}

export function profit(sales:number,refund:number,goods:Minor,freight:Minor) {
  const net=amount(sales)-amount(refund);
  const earnings=goods===null||freight===null?null:checked(net-checked(amount(goods)+amount(freight)));
  return {sales,refund,net,goods,freight,earnings,margin:earnings!==null && net>0?earnings/net*100:null};
}

function indexCosts(headers:CostRow[],lines:ItemCost[]) {
  const heads=new Map<string,CostRow>(), units=new Map<string,ItemCost>();
  for(const h of headers) {
    if(heads.has(h.order_id)||!Number.isSafeInteger(h.revision)||h.revision<1||!isSupportedCurrency(h.currency)||
       typeof h.updated_at!=='string'||!Number.isFinite(Date.parse(h.updated_at))) invalid();
    if(h.freight!==null) amount(h.freight);
    heads.set(h.order_id,h);
  }
  for(const row of lines) {
    if(units.has(row.item_id)||!heads.has(row.order_id)||heads.get(row.order_id)?.shop_id!==row.shop_id) invalid();
    amount(row.unit_cost);
    units.set(row.item_id,row);
  }
  return {heads,units};
}

function breakdown(order:Order,items:OrderItem[],index:ReturnType<typeof indexCosts>) {
  const header=index.heads.get(order.id),currency=currencyContext(order).currency;
  if(header && (header.shop_id!==order.shop_id||header.currency!==currency)) invalid();
  let sum=0;
  const lines=items.map(item=>{
    const row=index.units.get(item.id);
    if(row && (row.order_id!==order.id||row.shop_id!==order.shop_id)) invalid();
    if(row) sum=checked(sum+lineCost(row.unit_cost,item.quantity));
    return {id:item.id,name:itemLabel(item.name_snapshot,item.variant_snapshot),quantity:item.quantity,unit:row?.unit_cost??null};
  });
  const freight=header?.freight??null;
  checked(sum+(freight??0));
  const goods=lines.length && lines.every(i=>i.unit!==null)?sum:null;
  const totals=profit(order.total_cents,order.refunded_amount_cents??0,goods,freight);
  return {orderId:order.id,orderRevision:order.revision,revision:header?.revision??0,currency,items:lines,...totals};
}

function group<T extends {order_id:string}>(rows:T[]) {
  const map=new Map<string,T[]>();
  for(const row of rows) {
    const list=map.get(row.order_id)??[];
    list.push(row);
    map.set(row.order_id,list);
  }
  return map;
}

export function validateCosts(orders:Order[],items:OrderItem[],headers:CostRow[],lines:ItemCost[]) {
  if(!headers.length&&!lines.length) return;
  const index=indexCosts(headers,lines),byOrder=group(items);
  const byId=new Map(items.map(i=>[i.id,i]));
  for(const row of lines) {
    const item=byId.get(row.item_id);
    if(!item || item.order_id!==row.order_id || item.shop_id!==row.shop_id) invalid();
  }
  const owned=new Map(orders.map(o=>[o.id,o]));
  for(const h of headers) breakdown(owned.get(h.order_id)??invalid(),byOrder.get(h.order_id)??invalid(),index);
}

export async function readCosts(db:DatabasePort,order:Order) {
  const params=[order.id];
  const items=await db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? ORDER BY position',params);
  const headers=await db.all<CostRow>('SELECT * FROM order_costs WHERE order_id=?',params);
  const rows=await db.all<ItemCost>('SELECT * FROM order_item_costs WHERE order_id=?',params);
  return breakdown(order,items,indexCosts(headers,rows));
}

export async function writeCosts(db:DatabasePort,order:Order,input:CostInput,now:string) {
  const current=await readCosts(db,order);
  if(order.revision!==input.orderRevision||input.revision!==current.revision||input.currency!==current.currency||
    current.items.length!==input.items.length||current.items.some((item,i)=>item.id!==input.items[i].id)) conflict();
  if(input.freight!==null) amount(input.freight);
  const result=await db.run(`INSERT INTO order_costs(order_id,shop_id,currency,freight,revision,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(order_id) DO UPDATE SET freight=excluded.freight,revision=excluded.revision,updated_at=excluded.updated_at
    WHERE order_costs.revision=?`,[order.id,order.shop_id,input.currency,input.freight,checked(input.revision+1),now,input.revision]);
  if(result.changes!==1) conflict();
  await db.run('DELETE FROM order_item_costs WHERE order_id=?',[order.id]);
  for(const item of input.items) if(item.unit!==null) {
    const saved=await db.run('INSERT INTO order_item_costs(item_id,order_id,shop_id,unit_cost) VALUES(?,?,?,?)',
      [item.id,order.id,order.shop_id,amount(item.unit)]);
    if(saved.changes!==1) conflict();
  }
  return readCosts(db,order);
}

export async function reviewEditedCosts(db:DatabasePort,order:Order,before:OrderItem[],now:string) {
  if((await db.first<{user_version:number}>('PRAGMA user_version'))!.user_version<COST_MIGRATION.version) return;
  if(!await db.first('SELECT 1 FROM order_costs WHERE order_id=?',[order.id])) return;
  // A changed variant may have a different unit cost.
  for(const item of before) {
    const variantCheck=item.variant_snapshot===undefined?'':' OR variant_snapshot!=?';
    await db.run(`DELETE FROM order_item_costs WHERE item_id=? AND order_id=?
      AND EXISTS(SELECT 1 FROM order_items WHERE id=? AND (name_snapshot!=?${variantCheck}))`,
      [item.id,order.id,item.id,item.name_snapshot,...(item.variant_snapshot===undefined?[]:[item.variant_snapshot])]);
  }
  await db.run('UPDATE order_costs SET revision=revision+1,updated_at=? WHERE order_id=?',[now,order.id]);
  await readCosts(db,order);
}

export async function overview(db:DatabasePort,shop:string,currency:CurrencyCode,range:BusinessRange|string,now:string) {
  if(!isSupportedCurrency(currency)) invalid();
  if(typeof range==='string' ? !validQuotaPeriod(range) : !validBusinessRange(range,hongKongDay(new Date(now)))) invalid();
  function includes(day:string) {
    return typeof range==='string' ? day.slice(0,7)===range : day>=range.start && day<=range.end;
  }
  const scope=`orders.shop_id=? AND orders.currency=? AND payment_status IN ('paid','refunded') AND ${visibleOrder('orders.id')}`;
  const args=[shop,currency];
  const orders=await db.all<Order>(`SELECT * FROM orders WHERE ${scope} ORDER BY paid_at DESC,order_number DESC`,args);
  // A corrected payment leaves the first lock intact. Match the entire chain
  // before using the effective paid_at, never the first lock or creation date.
  const history=group(await db.all<History & {verified:number;events:number}>(`SELECT h.*,
    (SELECT count(*) FROM financial_lock_events WHERE request_id=orders.creation_request_id) AS events,
    e.position AS verified FROM status_history h JOIN orders ON orders.id=h.order_id
    LEFT JOIN financial_locks l ON l.order_id=orders.id AND l.shop_id=orders.shop_id
      AND l.request_id=orders.creation_request_id AND l.locked_at=orders.financial_locked_at
    LEFT JOIN financial_lock_events e ON e.request_id=l.request_id AND e.event_id=h.id
      AND e.from_value=h.from_value AND e.to_value=h.to_value AND e.recorded_at=h.recorded_at
    WHERE ${scope} AND h.axis='payment' ORDER BY h.rowid`,args));
  function period(stamp:string|null) {
    if(!stamp||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)) return null;
    const date=new Date(stamp);
    if(!Number.isFinite(date.getTime())) return null;
    return hongKongDay(date);
  }
  const items=group(await db.all<OrderItem>(`SELECT i.* FROM order_items i JOIN orders ON orders.id=i.order_id WHERE ${scope}`,args));
  const index=indexCosts(await db.all<CostRow>('SELECT * FROM order_costs WHERE shop_id=? AND currency=?',args),
    await db.all<ItemCost>(`SELECT c.* FROM order_item_costs c JOIN orders ON orders.id=c.order_id WHERE ${scope}`,args));
  const rows=[];
  let sales=0,refund=0,goods:Minor=0,freight:Minor=0,settled=0,incomplete=0,excluded=0;
  for(const o of orders) {
    const events=history.get(o.id)??[],salePeriod=period(o.paid_at),refundPeriod=period(o.refunded_at);
    if(financialState(o,events)!=='locked'||!salePeriod||(o.payment_status==='refunded'&&!refundPeriod)||
       events.some((event,i)=>event.events!==events.length||event.verified!==i)) {excluded++;continue;}
    const sold=includes(salePeriod);
    const refunded=refundPeriod!==null && includes(refundPeriod);
    if(!sold&&!refunded) continue;
    const costs=breakdown(o,items.get(o.id)??[],index);
    const line=profit(sold?o.total_cents:0,refunded?costs.refund:0,sold?costs.goods:0,sold?costs.freight:0);
    sales=checked(sales+line.sales);
    refund=checked(refund+line.refund);
    if(sold) {
      settled++;
      if(line.earnings===null) incomplete++;
      goods=goods===null||line.goods===null?null:checked(goods+line.goods);
      freight=freight===null||line.freight===null?null:checked(freight+line.freight);
    }
    rows.push({id:o.id,number:o.order_number,buyer:o.buyer_identifier,...line});
  }
  return {currency,month:typeof range==='string'?range:undefined,range:typeof range==='string'?undefined:range,settled,incomplete,excluded,rows,...profit(sales,refund,goods,freight)};
}

type BatchBusinessRow={
  id:string;number:string;buyer:string;status:'unpaid'|'pending'|'completed'|'refunded';
  due:number;earnings:number|null;missing:boolean;
};

// Lifetime results follow current batch membership. A refund stays in the
// original sale's batch, even if the refunded order was subsequently cancelled.
export async function batchBusiness(db:DatabasePort,shop:string,id:string){
  const batch=await db.first<{name:string}>('SELECT name FROM purchase_batches WHERE shop_id=? AND id=?',[shop,id]);
  if(!batch)batchConflict();
  const orders=await db.all<Order>(`SELECT orders.* FROM order_batches b
    JOIN orders ON orders.id=b.order_id AND orders.shop_id=b.shop_id
    WHERE b.shop_id=? AND b.batch_id=? AND ${visibleOrder('orders.id')}
      AND (orders.order_status='active' OR orders.payment_status='refunded')
    ORDER BY orders.created_at DESC,orders.order_number DESC`,[shop,id]);
  const verified=await verifiedOrderData(db,orders);
  const keys=[JSON.stringify(Array.from(verified.keys()))];
  const index=indexCosts(
    await db.all<CostRow>('SELECT * FROM order_costs WHERE order_id IN (SELECT value FROM json_each(?))',keys),
    await db.all<ItemCost>('SELECT * FROM order_item_costs WHERE order_id IN (SELECT value FROM json_each(?))',keys));
  const reports=[];
  for(const currency of SUPPORTED_CURRENCIES){
    const members=orders.filter(o=>o.currency===currency);
    if(!members.length)continue;
    const rows:BatchBusinessRow[]=[];
    let sales=0,refund=0,goods:Minor=0,freight:Minor=0,settled=0,incomplete=0,excluded=0;
    let outstanding=0,unpaid=0,pending=0,completed=0,refunded=0;
    for(const order of members){
      const evidence=verified.get(order.id);
      if(!evidence?.items.length){excluded++;continue;}
      const identity={id:order.id,number:order.order_number,buyer:order.buyer_identifier};
      if(order.payment_status==='unpaid'){
        const due=amount(order.total_cents-evidence.prepaid);
        outstanding=checked(outstanding+due);
        unpaid++;
        rows.push({...identity,status:'unpaid',due,earnings:null,missing:false});
        continue;
      }
      const line=breakdown(order,evidence.items,index);
      const status:'refunded'|'pending'|'completed'=order.payment_status==='refunded'?'refunded':order.fulfillment_status==='pending'?'pending':'completed';
      if(status==='refunded')refunded++;
      else if(status==='pending')pending++;
      else completed++;
      settled++;
      sales=checked(sales+line.sales);
      refund=checked(refund+line.refund);
      goods=goods===null||line.goods===null?null:checked(goods+line.goods);
      freight=freight===null||line.freight===null?null:checked(freight+line.freight);
      if(line.earnings===null)incomplete++;
      rows.push({...identity,status,due:0,earnings:line.earnings,missing:line.earnings===null});
    }
    reports.push({currency,rows,unpaid,outstanding,pending,completed,refunded,settled,incomplete,excluded,
      ...profit(sales,refund,goods,freight)});
  }
  return {id,name:batch.name,reports};
}
