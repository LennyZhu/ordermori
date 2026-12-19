import { financialState } from '../domain/model.ts';
import type { History, Order } from '../domain/model.ts';

// The terminal history event is the soft-delete marker. v17 prevents older
// clients from opening backups whose hidden orders they would otherwise show.
export const REMOVAL_MIGRATION = {version:17,sql:`
CREATE UNIQUE INDEX removed_order ON status_history(order_id)
 WHERE axis='order' AND to_value='removed';
`};

export const visibleOrder = (id: 'orders.id' | 'i.order_id') =>
  `NOT EXISTS (SELECT 1 FROM status_history h WHERE h.order_id=${id} AND h.axis='order' AND h.to_value='removed')`;

// Replay in insertion order. A restore must precede any payment or fulfillment.
export function validOrderHistory(order: Order, events: History[], expected: 'active'|'cancelled'|'removed') {
  let state = 'draft', cancelledAt: string | null = null;
  let followed = false;
  for (const event of events) {
    if (event.order_id !== order.id || event.shop_id !== order.shop_id || !Number.isFinite(Date.parse(event.recorded_at))) return false;
    if (event.axis !== 'order') {
      if (state !== 'active') return false;
      followed = true;
      continue;
    }
    if (event.from_value !== state) return false;
    const next = event.to_value;
    if (state === 'draft' && next === 'active') cancelledAt = null;
    else if (state === 'active' && next === 'cancelled') cancelledAt = event.recorded_at;
    else if (state === 'cancelled' && !followed && next === 'active') cancelledAt = null;
    else if (state !== 'cancelled' || followed || next !== 'removed') return false;
    state = next;
  }
  if (state !== expected || order.cancelled_at !== cancelledAt || order.revision < events.length) return false;
  return order.order_status === (expected === 'active' ? 'active' : 'cancelled');
}

export function eligibleCancellation(order: Order, events: History[], removed = false) {
  return order.fulfillment_status === 'pending' && order.fulfilled_at === null &&
    events.every(e=>e.axis==='order') && financialState(order,[]) === 'never_paid' &&
    validOrderHistory(order,events,removed ? 'removed' : 'cancelled');
}
