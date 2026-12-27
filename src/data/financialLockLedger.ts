import { DomainError, financialProtectionMessage, financialState } from '../domain/model.ts';
import type { History, Order } from '../domain/model.ts';
import type { PaymentLinkSha256 } from '../domain/paymentLink.ts';
import type { DatabasePort } from './store.ts';

type Row = Record<string, string | number | null>;
export const FINANCIAL_LEDGER_TABLES = ['financial_locks', 'financial_lock_events'] as const;
export type FinancialLedger = Record<typeof FINANCIAL_LEDGER_TABLES[number], Row[]>;
type FinancialRows = FinancialLedger & Record<'orders' | 'order_items' | 'status_history' | 'order_payment_snapshots' | 'payment_assets' | 'notice_preferences', Row[]>;
type Evidence = { lock: Row; events: Row[] };

export const financialConflictMessage = '此備份與裝置上已記錄的訂單付款或退款資料存在衝突。為保障交易紀錄，未有還原任何資料。請選擇較新的完整備份。';
export const financialConflict = (): never => { throw new DomainError('backup_financial_conflict', financialConflictMessage); };
const invalid = (): never => { throw new DomainError('backup', '備份的永久財務證據無效，未還原。'); };
const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const id = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 500;
const timestamp = (value: unknown) => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value));

export const webFinancialDigest: PaymentLinkSha256 = async source => {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
};
const digest = async (sha256: PaymentLinkSha256, source: unknown) => {
  const value = await sha256(JSON.stringify(source));
  return hash(value) ? value : invalid();
};

const lockKeys = ['request_id', 'order_id', 'shop_id', 'locked_at', 'snapshot_hash'];
const eventKeys = ['request_id', 'position', 'event_id', 'from_value', 'to_value', 'recorded_at', 'event_hash'];
const same = (keys: string[], left: Row, right: Row) => keys.every(key => left[key] === right[key]);
const exact = (keys: string[], row: Row) => Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
const by = (rows: Row[], key: string) => new Map(rows.map(row => [row[key], row]));
function group(rows: Row[], key: string) {
  const groups = new Map<Row[string], Row[]>();
  for (const row of rows) {
    const entries = groups.get(row[key]) ?? [];
    entries.push(row);
    groups.set(row[key], entries);
  }
  return groups;
}

function indexLedger(ledger: FinancialLedger) {
  const locks = by(ledger.financial_locks, 'request_id');
  const orders = by(ledger.financial_locks, 'order_id');
  const events = group(ledger.financial_lock_events, 'request_id');
  if (locks.size !== ledger.financial_locks.length || orders.size !== locks.size ||
      by(ledger.financial_lock_events, 'event_id').size !== ledger.financial_lock_events.length) invalid();
  for (const key of events.keys()) if (!locks.has(key)) invalid();
  for (const lock of locks.values()) {
    const chain = events.get(lock.request_id)?.sort((a,b) => Number(a.position) - Number(b.position));
    if (!exact(lockKeys, lock) || ![lock.request_id, lock.order_id, lock.shop_id].every(id) ||
        !timestamp(lock.locked_at) || !hash(lock.snapshot_hash) || lock.locked_at !== chain?.[0]?.recorded_at) invalid();
    let status: Row[string] = 'unpaid';
    for (const [position, event] of chain!.entries()) {
      const legal = status === 'unpaid' ? event.to_value === 'paid' : status === 'paid' && ['unpaid', 'refunded'].includes(String(event.to_value));
      if (!exact(eventKeys, event) || event.position !== position || !id(event.event_id) || !hash(event.event_hash) ||
          !timestamp(event.recorded_at) || event.from_value !== status || !legal) invalid();
      status = event.to_value;
    }
  }
  return { locks, orders, events };
}

async function evidence(order: Row, items: Row[], payment: Row | undefined, asset: Row | undefined,
  preferences: Row | undefined, history: Row[], sha256: PaymentLinkSha256): Promise<Evidence> {
  // This tuple is the v15 wire format. Use stored values, including the exact
  // payment snapshot string. Never persist the input to the digest.
  const snapshot = ['OrderMori/financial-lock/1',
    order.id, order.creation_request_id, order.shop_id, order.order_number, order.created_at,
    order.currency, order.minor_unit_digits, order.buyer_identifier, order.shop_name_snapshot, order.shop_description_snapshot,
    order.shipping_method, order.subtotal_cents, order.discount_cents, order.shipping_cents, order.total_cents, order.note,
    [...items].sort((a,b) => Number(a.position) - Number(b.position)).map(item =>
      [item.id, item.position, item.name_snapshot, item.quantity, item.unit_price_cents, item.line_total_cents,...(item.variant_snapshot?[item.variant_snapshot]:[])]),
    payment ? [payment.kind, payment.qr_asset_id, payment.payload] : null,
    asset ? [asset.sha256, asset.mime, asset.byte_count, asset.width, asset.height] : null,
    preferences ? [preferences.template, preferences.locale, preferences.include_note, preferences.note_snapshot,
      preferences.hide_branding, preferences.output_locale, preferences.revision] : null,
  ];
  const lock: Row = { request_id: order.creation_request_id, order_id: order.id, shop_id: order.shop_id,
    locked_at: order.financial_locked_at, snapshot_hash: await digest(sha256, snapshot) };
  const events: Row[] = [];
  for (const [position, event] of history.entries()) {
    const eventHash = await digest(sha256, ['OrderMori/financial-event/1', order.id, order.creation_request_id, order.shop_id,
      position, event.id, event.from_value, event.to_value, event.recorded_at, event.reason]);
    events.push({ request_id: lock.request_id, position, event_id: event.id, from_value: event.from_value,
      to_value: event.to_value, recorded_at: event.recorded_at, event_hash: eventHash });
  }
  return { lock, events };
}

function state(order: Row, events: Row[]) {
  return financialState(order as unknown as Order, events as unknown as History[]);
}

export async function validateFinancialLedger(data: FinancialRows, sha256: PaymentLinkSha256, mismatch: () => never = invalid) {
  const { locks, orders, events } = indexLedger(data);
  const history = group(data.status_history.filter(row => row.axis === 'payment'), 'order_id');
  const items = group(data.order_items, 'order_id');
  const payments = by(data.order_payment_snapshots, 'order_id');
  const assets = by(data.payment_assets, 'id');
  const preferences = by(data.notice_preferences, 'order_id');
  for (const order of data.orders) {
    const lock = locks.get(order.creation_request_id);
    const owned = orders.get(order.id);
    const paidHistory = history.get(order.id) ?? [];
    const protection = state(order, paidHistory);
    if (protection === 'never_paid' && !lock && !owned) continue;
    if (protection !== 'locked' || !lock || owned !== lock) return mismatch();
    const payment = payments.get(order.id);
    const expected = await evidence(order, items.get(order.id) ?? [], payment, assets.get(payment?.qr_asset_id ?? null),
      preferences.get(order.id), paidHistory, sha256);
    const saved = events.get(lock.request_id)!;
    if (!same(lockKeys, lock, expected.lock) || saved.length !== expected.events.length ||
        !saved.every((event, position) => same(eventKeys, event, expected.events[position]))) return mismatch();
  }
}

export function mergeFinancialLedger(local: FinancialLedger, incoming: FinancialLedger) {
  const known = indexLedger(local), candidate = indexLedger(incoming);
  const knownEvents = by(local.financial_lock_events, 'event_id');
  const append: FinancialLedger = { financial_locks: [], financial_lock_events: [] };
  for (const lock of candidate.locks.values()) {
    const old = known.locks.get(lock.request_id);
    const owned = known.orders.get(lock.order_id);
    if (owned !== old || (old && !same(lockKeys, old, lock))) financialConflict();
    const existing = known.events.get(lock.request_id) ?? [];
    const proposed = candidate.events.get(lock.request_id)!;
    if (!existing.slice(0, proposed.length).every((event, position) => same(eventKeys, event, proposed[position]))) financialConflict();
    if (!old) append.financial_locks.push(lock);
    for (const event of proposed.slice(existing.length)) {
      if (knownEvents.has(event.event_id)) financialConflict();
      append.financial_lock_events.push(event);
    }
  }
  return { append, merged: {
    financial_locks: [...local.financial_locks, ...append.financial_locks],
    financial_lock_events: [...local.financial_lock_events, ...append.financial_lock_events],
  } };
}

export async function appendFinancialLedger(db: DatabasePort, rows: FinancialLedger) {
  for (const lock of rows.financial_locks) await db.run(
    'INSERT INTO financial_locks(request_id,order_id,shop_id,locked_at,snapshot_hash) VALUES(?,?,?,?,?)',
    lockKeys.map(key => lock[key]));
  for (const event of rows.financial_lock_events) await db.run(
    'INSERT INTO financial_lock_events(request_id,position,event_id,from_value,to_value,recorded_at,event_hash) VALUES(?,?,?,?,?,?,?)',
    eventKeys.map(key => event[key]));
}

export async function recordFinancialEvidence(db: DatabasePort, order: Row, migrating = false) {
  const history = await db.all<Row>("SELECT * FROM status_history WHERE order_id=? AND axis='payment' ORDER BY rowid", [order.id]);
  if (state(order, history) !== 'locked') {
    // Preserve legacy inconsistent orders under the existing read-only rule.
    if (migrating) return;
    throw new DomainError('locked', financialProtectionMessage);
  }
  const items = await db.all<Row>('SELECT * FROM order_items WHERE order_id=? ORDER BY position', [order.id]);
  const payment = await db.first<Row>('SELECT * FROM order_payment_snapshots WHERE order_id=?', [order.id]);
  const asset = payment?.qr_asset_id ? await db.first<Row>('SELECT * FROM payment_assets WHERE id=?', [payment.qr_asset_id]) : null;
  const preferences = await db.first<Row>('SELECT * FROM notice_preferences WHERE order_id=?', [order.id]);
  const next = await evidence(order, items, payment ?? undefined, asset ?? undefined, preferences ?? undefined, history, db.sha256 ?? webFinancialDigest);
  const live = await db.all<Row>('SELECT * FROM financial_locks WHERE request_id=? OR order_id=?', [order.creation_request_id, order.id]);
  const events = await db.all<Row>('SELECT * FROM financial_lock_events WHERE request_id=? ORDER BY position', [order.creation_request_id]);
  // The previous chain must contain exactly all events before this operation.
  if (!migrating && events.length !== next.events.length - 1) invalid();
  const { append } = mergeFinancialLedger({ financial_locks: live, financial_lock_events: events },
    { financial_locks: [next.lock], financial_lock_events: next.events });
  await appendFinancialLedger(db, append);
}

// Check only the target order, including permanent evidence retained across restores.
// Unlike recordFinancialEvidence this path never appends or repairs anything.
export async function assertOrderEvidence(db: DatabasePort, order: Order) {
  const rows = (table: string) => db.all<Row>(`SELECT * FROM ${table} WHERE order_id=? ORDER BY rowid`, [order.id]);
  const locks = await db.all<Row>('SELECT * FROM financial_locks WHERE order_id=? OR request_id=?', [order.id, order.creation_request_id]);
  const events = await db.all<Row>('SELECT * FROM financial_lock_events WHERE request_id=? ORDER BY position', [order.creation_request_id]);
  const history = await rows('status_history');
  const deny = (): never => { throw new DomainError('locked', financialProtectionMessage); };
  if (!locks.length && !events.length) {
    if (financialState(order, history.filter(r => r.axis === 'payment') as unknown as History[]) !== 'never_paid') deny();
    return;
  }
  const payment = await rows('order_payment_snapshots');
  const assets = await db.all<Row>('SELECT * FROM payment_assets WHERE id=?', [payment[0]?.qr_asset_id ?? null]);
  try {
    await validateFinancialLedger({
      orders: [{ ...order }], status_history: history, order_items: await rows('order_items'),
      financial_locks: locks, financial_lock_events: events, order_payment_snapshots: payment,
      payment_assets: assets, notice_preferences: await rows('notice_preferences'),
    }, db.sha256 ?? webFinancialDigest, deny);
  } catch (error) {
    if (error instanceof DomainError) deny();
    throw error;
  }
}
