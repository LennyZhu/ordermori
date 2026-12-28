import { reviewEditedCosts } from './costs.ts';
import { countChars, DomainError } from '../domain/model.ts';
import type { Order, OrderItem, FormItem, evaluate } from '../domain/model.ts';
import type { DatabasePort } from './store.ts';
import { ARRIVAL_MIGRATION } from './arrivalMigration.ts';

export const arrivalStatuses = ['pending', 'arrived', 'out_of_stock'] as const;
export type ArrivalStatus = typeof arrivalStatuses[number];
export interface ArrivalTarget {
  orderId: string;
  orderRevision: number;
  settingsRevision: number;
  confirmCompleted?: boolean;
}
export interface EditConfirmation {
  settingsRevision: number;
  deletions?: { itemId: string; revision: number }[];
  resets: { itemId: string; revision: number; name: string; variant?: string; quantity: number }[];
}
export interface ArrivalSummary {
  ready?: boolean;
  total: number;
  arrived: number;
  out_of_stock: number;
  untracked: number;
}
export interface ArrivalItem {
  id: string;
  status: ArrivalStatus | null;
  revision: number;
}
export const conflict = (): never => { throw new DomainError('conflict', '資料已變更，請重新核對。'); };
export const validInternalNote = (value: unknown): value is string =>
  typeof value === 'string' && !value.includes('\0') && countChars(value) <= 500;

export async function settings(db: DatabasePort, shopId: string) {
  const row = await db.first<{enabled:number; revision:number}>(
    'SELECT enabled,revision FROM shop_arrival_settings WHERE shop_id=?', [shopId]);
  return { shopId, enabled: row?.enabled === 1, revision: row?.revision ?? 0 };
}

export async function arrivalItems(db: DatabasePort, order: Order) {
  const items = await db.all<ArrivalItem>(`SELECT i.id,a.status,coalesce(a.revision,0) AS revision
    FROM order_items i LEFT JOIN order_item_arrivals a
    ON a.item_id=i.id AND a.order_id=i.order_id AND a.shop_id=i.shop_id
    WHERE i.order_id=? AND i.shop_id=? ORDER BY i.position`, [order.id,order.shop_id]);
  const counts = { pending: 0, arrived: 0, out_of_stock: 0, untracked: 0 };
  for (const item of items) counts[item.status ?? 'untracked']++;
  return { items, total: items.length, ...counts };
}

export async function initializeItems(db: DatabasePort, orderId: string, shopId: string, now: string) {
  await db.run(`INSERT INTO order_item_arrivals(item_id,order_id,shop_id,status,revision,updated_at)
    SELECT id,order_id,shop_id,'pending',1,? FROM order_items i WHERE order_id=? AND shop_id=?
    AND NOT EXISTS(SELECT 1 FROM order_item_arrivals a WHERE a.item_id=i.id)`, [now,orderId,shopId]);
}

// Older schemas are used by the legacy database/ZIP fixtures before initialize().
export async function hasManagement(db: DatabasePort) {
  return (await db.first<{user_version:number}>('PRAGMA user_version'))!.user_version >= ARRIVAL_MIGRATION.version;
}

type Line = ReturnType<typeof evaluate>['items'][number];
export async function insertLine(db: DatabasePort, id: string, orderId: string, shopId: string, position: number, item: Line) {
  if(item.variant) {
    await db.run(`INSERT INTO order_items(id,order_id,shop_id,position,name_snapshot,quantity,unit_price_cents,line_total_cents,variant_snapshot)
      VALUES(?,?,?,?,?,?,?,?,?)`,[id,orderId,shopId,position,item.name,item.quantity,item.price,item.lineTotal,item.variant]);
    return;
  }
  await db.run(`INSERT INTO order_items(id,order_id,shop_id,position,name_snapshot,quantity,unit_price_cents,line_total_cents)
    VALUES(?,?,?,?,?,?,?,?)`, [id,orderId,shopId,position,item.name,item.quantity,item.price,item.lineTotal]);
}

export async function reconcileItems(db: DatabasePort, order: Order, input: FormItem[], lines: Line[],
  newId: () => string, now: string, confirmation?: EditConfirmation) {
  const { id, shop_id: shop } = order;
  const existing = await db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=?', [id,shop]);
  const old = new Map(existing.map(row => [row.id,row]));
  const ids = new Set(input.map(row => row.id));
  if (ids.size !== input.length || input.some(row => typeof row.id !== 'string' || !row.id.trim())) conflict();
  const managed = await hasManagement(db);
  const tracking = managed ? await settings(db,shop) : null;
  const arrivals = new Map((managed ? (await arrivalItems(db,order)).items : [])
    .filter(row => row.status !== null).map(row => [row.id,row.revision]));
  const changes = lines.map((line,position) => ({ line, position, prior: old.get(input[position].id) }));
  for (const {prior,position} of changes) {
    if (!prior && await db.first('SELECT id FROM order_items WHERE id=?',[input[position].id])) conflict();
  }
  for (const row of existing) {
    if (ids.has(row.id)) continue;
    if (arrivals.has(row.id) && (confirmation?.settingsRevision !== tracking?.revision ||
        !confirmation?.deletions?.some(entry => entry.itemId === row.id && entry.revision === arrivals.get(row.id)))) {
      throw new DomainError('arrival_delete','請重新核對並確認刪除商品及其到貨紀錄。');
    }
    await db.run('DELETE FROM order_items WHERE id=? AND order_id=? AND shop_id=?', [row.id,id,shop]);
  }
  // Move just the reordered rows beyond the old and new ranges before assigning unique positions.
  const offset = Math.max(lines.length,...existing.map(row => row.position + 1));
  for (const { prior,position } of changes) {
    if (prior && prior.position !== position) await db.run('UPDATE order_items SET position=? WHERE id=?', [offset+position,prior.id]);
  }
  // Apply decreases first so the running SQLite safe-sum guard also holds during a price swap.
  const delta = (change: typeof changes[number]) => change.line.lineTotal - (change.prior?.line_total_cents ?? 0);
  for (const { prior,line,position } of changes.sort((a,b) => delta(a)-delta(b))) {
    if (!prior) {
      const itemId = newId();
      await insertLine(db,itemId,id,shop,position,line);
      if (tracking?.enabled && arrivals.size) await db.run(
        "INSERT INTO order_item_arrivals(item_id,order_id,shop_id,status,revision,updated_at) VALUES(?,?,?,'pending',1,?)",
        [itemId,id,shop,now]);
      continue;
    }
    const variantChanged=(prior.variant_snapshot??'')!==(line.variant??'');
    const changed = variantChanged || prior.name_snapshot !== line.name || prior.quantity !== line.quantity;
    if (changed && arrivals.has(prior.id)) {
      if (!tracking || (!tracking.enabled && !confirmation)) throw new DomainError('locked','請確認商品名稱、規格或數量變更後，將此商品重設為未到貨。');
      if (confirmation?.settingsRevision !== tracking.revision || !confirmation.resets.some(r =>
        r.itemId === prior.id && r.revision === arrivals.get(prior.id) && r.name === line.name && (r.variant??'')===(line.variant??'') && r.quantity === line.quantity)) {
        throw new DomainError('arrival_reset','請確認商品名稱、規格或數量變更後，將此商品重設為未到貨。');
      }
      await db.run("UPDATE order_item_arrivals SET status='pending',revision=revision+1,updated_at=? WHERE item_id=?", [now,prior.id]);
    }
    if (changed || prior.position !== position || prior.unit_price_cents !== line.price) {
      if(variantChanged) await db.run('UPDATE order_items SET variant_snapshot=? WHERE id=? AND order_id=? AND shop_id=?',[line.variant??'',prior.id,id,shop]);
      await db.run(`UPDATE order_items SET position=?,name_snapshot=?,quantity=?,unit_price_cents=?,line_total_cents=?
        WHERE id=? AND order_id=? AND shop_id=?`, [position,line.name,line.quantity,line.price,line.lineTotal,prior.id,id,shop]);
    }
  }
  await reviewEditedCosts(db,order,existing,now);
}
