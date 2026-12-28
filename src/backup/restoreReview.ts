import { logisticsKeys } from '../data/logistics.ts';
import { untouchedDraft } from '../domain/currencyOrder.ts';
import type { BackupData, Row } from './data.ts';
import type { PaymentLinkSha256 } from '../domain/paymentLink.ts';
import { failBackup } from './archive.ts';

type Counts = Readonly<{ removed: number; replaced: number }>;
export interface ManagementImpact {
  readonly arrivals: Counts;
  readonly notes: Counts;
  readonly settings: Counts;
  readonly batches?:number;
  readonly batchLinks?:number;
  readonly logistics?: number;
  readonly drafts?: number;
  readonly costs?: number;
  readonly customers?: number;
  readonly cancellations?: number;
  readonly total: number;
}
export interface RestoreReview {
  readonly impact: ManagementImpact;
  readonly localHash: string;
  readonly backupHash: string;
}

function compare(local: Row[], incoming: Row[], identity: string[], field: string): Counts {
  const key = (row: Row) => JSON.stringify(identity.map(column => row[column]));
  const indexed = new Map(incoming.map(row => [key(row),row]));
  let removed = 0, replaced = 0;
  for (const row of local) {
    const other = indexed.get(key(row));
    if (!other) removed++;
    else if (row[field] !== other[field] || row.revision !== other.revision || row.updated_at !== other.updated_at) replaced++;
  }
  return Object.freeze({ removed,replaced });
}

export function managementImpact(local: BackupData, incoming: BackupData): ManagementImpact {
  const arrivals = compare(local.order_item_arrivals,incoming.order_item_arrivals,['shop_id','order_id','item_id'],'status');
  const notes = compare(local.order_internal_notes,incoming.order_internal_notes,['shop_id','order_id'],'content');
  const settings = compare(local.shop_arrival_settings,incoming.shop_arrival_settings,['shop_id'],'enabled');
  // Warn in both directions, including restoring an older visible copy.
  function transitions(data: BackupData) {
    const map = new Map<string,string[]>();
    for (const e of data.status_history) {
      if (e.axis !== 'order' || e.from_value !== 'cancelled') continue;
      const key = JSON.stringify([e.shop_id,e.order_id]);
      const events = map.get(key) ?? [];
      events.push(JSON.stringify([e.id,e.to_value,e.recorded_at]));
      map.set(key,events);
    }
    return map;
  }
  const before = transitions(local), after = transitions(incoming);
  let cancellations = 0;
  for (const key of new Set([...before.keys(),...after.keys()])) {
    if (JSON.stringify(before.get(key)) !== JSON.stringify(after.get(key))) cancellations++;
  }
  const profiles = new Map(incoming.customers.map(row=>[row.id,row]));
  const links = new Map(incoming.order_customers.map(row=>[row.order_id,row]));
  const affected = new Set<string>();
  for (const row of local.customers) {
    const next=profiles.get(row.id);
    if (!next || Object.keys(row).some(k=>row[k]!==next[k])) affected.add(String(row.id));
  }
  for (const row of local.order_customers) {
    const next=links.get(row.order_id);
    if (next?.customer_id!==row.customer_id || next?.shop_id!==row.shop_id) affected.add(String(row.customer_id));
  }
  // A backup can add a link to an existing free-text order, including a
  // different customer with the same display name.
  const priorOrders=new Set(local.orders.map(o=>o.id));
  const linked=new Set(local.order_customers.map(c=>c.order_id));
  for(const row of incoming.order_customers) {
    if(priorOrders.has(row.order_id)&&!linked.has(row.order_id)) affected.add(String(row.customer_id));
  }
  const costOrders=new Set<string>();
  for(const [table,key] of [['order_costs','order_id'],['order_item_costs','item_id']] as const) {
    const incomingRows=new Map((incoming[table]??[]).map(row=>[row[key],row]));
    for(const row of local[table]??[]) {
      const next=incomingRows.get(row[key]);
      if(!next || Object.keys(row).some(k=>row[k]!==next[k])) costOrders.add(String(row.order_id));
    }
  }
  const incomingDrafts=new Map(incoming.drafts.filter(d=>d.is_active).map(d=>[d.request_id,d]));
  const drafts=local.drafts.filter(d=>{
    if(!d.is_active || untouchedDraft(JSON.parse(String(d.payload)),Number(d.edit_seq))) return false;
    const next=incomingDrafts.get(d.request_id);
    return !next || next.shop_id!==d.shop_id || next.edit_seq!==d.edit_seq || next.payload!==d.payload;
  }).length;
  const shipments=new Map(incoming.order_logistics.map(row=>[row.order_id,row]));
  const logistics=local.order_logistics.filter(row=>{
    const next=shipments.get(row.order_id);
    // Also warn when an older backup would bring back cleared personal details.
    return logisticsKeys.some(k=>row[k] || next?.[k]) && (!next || next.shop_id!==row.shop_id ||
      next.revision!==row.revision || logisticsKeys.some(k=>next[k]!==row[k]));
  }).length;
  const incomingBatches=new Map(incoming.purchase_batches.map(row=>[row.id,row]));
  const batches=local.purchase_batches.filter(row=>{
    const next=incomingBatches.get(row.id);
    return !next || Object.keys(row).some(key=>row[key]!==next[key]);
  }).length;
  const changedLinks=compare(local.order_batches,incoming.order_batches,['shop_id','order_id'],'batch_id');
  // A never-assigned order has no link row. Count a new assignment on that
  // order, but not a link imported together with a completely new order.
  const priorLinks=new Set(local.order_batches.map(row=>row.order_id));
  const addedLinks=incoming.order_batches.filter(row=>row.batch_id!==null &&
    priorOrders.has(row.order_id) && !priorLinks.has(row.order_id)).length;
  const batchLinks=changedLinks.removed+changedLinks.replaced+addedLinks;
  const total = batchLinks + batches + logistics + drafts + costOrders.size + affected.size + cancellations + [arrivals,notes,settings].reduce((n,c) => n+c.removed+c.replaced,0);
  return Object.freeze({ arrivals,notes,settings,...(batchLinks?{batchLinks}:{}),...(batches?{batches}:{}),...(logistics?{logistics}:{}),...(drafts?{drafts}:{}),...(costOrders.size?{costs:costOrders.size}:{}),...(affected.size ? {customers:affected.size} : {}),...(cancellations ? {cancellations} : {}),total });
}

// Bind both complete validated snapshots, including unchanged records. Keep the
// digest input bounded and private. Preserve row order, especially payment history.
async function fingerprint(data: BackupData, digest: PaymentLinkSha256) {
  const chunks: string[] = [];
  let buffer = '';
  for (const table of (Object.keys(data) as (keyof BackupData)[]).sort()) {
    buffer += JSON.stringify(table)+'\n';
    for (const row of data[table] ?? []) {
      buffer += JSON.stringify(row,Object.keys(row).sort())+'\n';
      if (buffer.length >= 256 * 1024) {
        chunks.push(await digest(buffer));
        buffer = '';
      }
    }
  }
  chunks.push(await digest(buffer));
  return digest(JSON.stringify(chunks));
}

export async function reviewRestore(local: BackupData, incoming: BackupData, digest: PaymentLinkSha256): Promise<RestoreReview> {
  const impact = managementImpact(local,incoming);
  const localHash = await fingerprint(local,digest);
  const backupHash = await fingerprint(incoming,digest);
  if (![localHash,backupHash].every(hash=>/^[a-f0-9]{64}$/.test(hash))) return staleRestore();
  return Object.freeze({impact,localHash,backupHash});
}

export const staleRestore = (): never => failBackup('本機資料或備份已變更，請重新選擇備份並確認還原。');

export async function verifyRestore(local: BackupData, incoming: BackupData, digest: PaymentLinkSha256,
  approval?: { review: RestoreReview; confirmed: boolean }) {
  if (approval) {
    const live = await reviewRestore(local,incoming,digest);
    if (live.localHash !== approval.review.localHash || live.backupHash !== approval.review.backupHash ||
        JSON.stringify(live.impact) !== JSON.stringify(approval.review.impact)) staleRestore();
    if (!live.impact.total || approval.confirmed === true) return;
  } else if (managementImpact(local,incoming).total === 0) return;
  failBackup('請先確認還原將影響的訂單及管理紀錄。');
}
