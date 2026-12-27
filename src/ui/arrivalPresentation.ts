import type { ArrivalItem, ArrivalStatus, ArrivalSummary, EditConfirmation } from '../data/orderManagement.ts';
import type { FormItem, Order, OrderItem } from '../domain/model.ts';
import { tr } from '../i18n/index.ts';
import { color } from './theme.ts';

export function statusLabel(status: ArrivalStatus | null) {
  switch (status) {
    case 'pending': return tr('未到貨');
    case 'arrived': return tr('已到貨');
    case 'out_of_stock': return tr('斷貨');
    default: return tr('未追蹤');
  }
}
export function statusColor(status: ArrivalStatus | null) {
  return status === 'arrived' ? color.green : status === 'out_of_stock' ? color.error : color.muted;
}
export function progress(summary?: ArrivalSummary) {
  if (!summary) return '';
  if (summary.untracked === summary.total) return tr('未追蹤到貨');
  const parts = [tr`已到貨 ${summary.arrived}/${summary.total} 項`];
  if (summary.out_of_stock) parts.push(tr`斷貨 ${summary.out_of_stock} 項`);
  if (summary.untracked) parts.push(tr`未追蹤 ${summary.untracked} 項`);
  return parts.join(' · ');
}
export function managementPermissions(order: Order, valid: boolean, enabled: boolean) {
  const note = valid && order.order_status === 'active';
  const arrival = note && enabled && order.payment_status !== 'refunded';
  return { note, arrival, confirmCompleted: arrival && order.fulfillment_status !== 'pending' };
}

export function trackedEdits(original: OrderItem[], arrivals: ArrivalItem[], settingsRevision: number, items: FormItem[]) {
  const resets: EditConfirmation['resets'] = [];
  const deletions: NonNullable<EditConfirmation['deletions']> = [];
  for (const {id,revision,status} of arrivals) {
    if (!status) continue;
    const old = original.find(row => row.id === id);
    const next = items.find(row => row.id === id);
    if (!next) deletions.push({itemId:id,revision});
    else if (old && ((old.variant_snapshot??'')!==(next.variant?.trim()??'') || old.name_snapshot !== next.name.trim() || old.quantity !== Number(next.quantity)))
      resets.push({itemId:id,revision,name:next.name.trim(),...(next.variant?.trim()?{variant:next.variant.trim()}:{}),quantity:Number(next.quantity)});
  }
  return {settingsRevision,resets,deletions};
}

export const arrivalFilters = ['all','pending','partial','arrived','out_of_stock','untracked'] as const;
export type ArrivalFilter = typeof arrivalFilters[number];

export function arrivalFilterLabel(filter: ArrivalFilter) {
  switch (filter) {
    case 'all': return tr('全部到貨狀態');
    case 'pending': return tr('有未到貨商品');
    case 'partial': return tr('部分到貨');
    case 'arrived': return tr('全部到貨');
    case 'out_of_stock': return tr('有斷貨商品');
    case 'untracked': return tr('未追蹤');
  }
}

// The list already has a single per-shop GROUP BY result. Apply it after
// search and order filters without changing dashboard counts or list order.
export function matchesArrival(filter: ArrivalFilter, summary?: ArrivalSummary) {
  if (filter === 'all') return true;
  if (!summary || !summary.total) return false;
  const {total,arrived,out_of_stock,untracked} = summary;
  switch (filter) {
    case 'pending': return total > arrived + out_of_stock + untracked;
    case 'partial': return arrived > 0 && arrived < total;
    case 'arrived': return arrived === total;
    case 'out_of_stock': return out_of_stock > 0;
    case 'untracked': return untracked === total;
  }
}
