import { DomainError, type History, type Order } from '../domain/model.ts';
import { validOrderHistory, visibleOrder } from './cancelledOrders.ts';
import { validateFinancialLedger, webFinancialDigest } from './financialLockLedger.ts';
import { CREDIT_MIGRATION, creditSnapshot } from './orderCredit.ts';
import type { DatabasePort } from './store.ts';

type Row=Record<string,string|number|null>;

// Called only for the ready filter. Load evidence in sets, never once per order.
export async function verifiedReadyOrders(db:DatabasePort,shopId:string,arrivedIds:string[]){
  const ready=new Set<string>();
  if(!arrivedIds.length)return ready;
  const orders=await db.all<Order>(`SELECT * FROM orders WHERE shop_id=? AND id IN (SELECT value FROM json_each(?))
    AND order_status='active' AND payment_status='paid' AND fulfillment_status='pending'
    AND financial_locked_at IS NOT NULL AND paid_at IS NOT NULL AND fulfilled_at IS NULL
    AND cancelled_at IS NULL AND refunded_at IS NULL AND ${visibleOrder('orders.id')}`,[shopId,JSON.stringify(arrivedIds)]);
  if(!orders.length)return ready;

  const ids=JSON.stringify(orders.map(o=>o.id));
  const requests=JSON.stringify(orders.map(o=>o.creation_request_id));
  const selected='IN (SELECT value FROM json_each(?))';
  async function grouped(sql:string,params:string[]=[ids],key='order_id'){
    const groups=new Map<Row[string],Row[]>();
    for(const row of await db.all<Row>(sql,params)){
      const group=groups.get(row[key])??[];
      group.push(row);
      groups.set(row[key],group);
    }
    return (id:string)=>groups.get(id)??[];
  }
  const items=await grouped(`SELECT * FROM order_items WHERE order_id ${selected}`);
  const history=await grouped(`SELECT * FROM status_history WHERE order_id ${selected} ORDER BY rowid`);
  const locks=await grouped(`SELECT * FROM financial_locks WHERE order_id ${selected}`);
  const events=await grouped(`SELECT * FROM financial_lock_events WHERE request_id ${selected}`,[requests],'request_id');
  const payments=await grouped(`SELECT * FROM order_payment_snapshots WHERE order_id ${selected}`);
  const preferences=await grouped(`SELECT * FROM notice_preferences WHERE order_id ${selected}`);
  const assets=await grouped(`SELECT * FROM payment_assets WHERE id IN
    (SELECT qr_asset_id FROM order_payment_snapshots WHERE order_id ${selected})`,[ids],'id');
  const credits=(await db.first<{user_version:number}>('PRAGMA user_version'))!.user_version>=CREDIT_MIGRATION.version
    ? await grouped(`SELECT e.*,c.customer_id AS linked FROM order_credit_events e
        LEFT JOIN order_customers c ON c.order_id=e.order_id AND c.shop_id=e.shop_id
        WHERE e.order_id ${selected}`) : ()=>[];
  const digest=db.sha256??webFinancialDigest;
  for(const order of orders){
    const {id,creation_request_id:request}=order;
    const chain=history(id),payment=payments(id),debits=credits(id);
    if(!validOrderHistory(order,chain as unknown as History[],'active') || chain.some(e=>e.axis==='fulfillment'))continue;
    const asset=payment[0]?.qr_asset_id;
    try{
      await validateFinancialLedger({
        orders:[{...order}],order_items:items(id),status_history:chain,financial_locks:locks(id),
        financial_lock_events:events(request),order_payment_snapshots:payment,
        payment_assets:typeof asset==='string'?assets(asset):[],notice_preferences:preferences(id),
      },digest);
    }catch(cause){
      if(cause instanceof DomainError && cause.code==='backup')continue;
      throw cause;
    }
    const debit=debits[0];
    if(debit){
      if(debits.length!==1 || debit.kind!=='apply' || debit.shop_id!==shopId || debit.request_id!==request ||
        debit.order_total!==order.total_cents || debit.note!==order.order_number || debit.currency!==order.currency ||
        typeof debit.customer_id!=='string' || debit.customer_id!==debit.linked ||
        debit.snapshot_hash!==await creditSnapshot({...order},items(id),payment[0],debit.customer_id,-Number(debit.delta),digest))continue;
    }
    ready.add(id);
  }
  return ready;
}
