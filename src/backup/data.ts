import { ORDER_BATCH_MIGRATION,BATCH_MIGRATION,validateBatch,type Batch } from '../data/batches.ts';
import { validVariant } from '../domain/variant.ts';
import { LOGISTICS_MIGRATION, validLogistics, logisticsKeys } from '../data/logistics.ts';
import { COST_MIGRATION, validateCosts } from '../data/costs.ts';
import type { CostRow,ItemCost } from '../data/costs.ts';
import { creditSnapshot } from '../data/orderCredit.ts';
import { PREPAYMENT_MIGRATION, reconcile } from '../data/prepayments.ts';
import type { Account, Entry } from '../data/prepayments.ts';
import { CUSTOMER_MIGRATION, validateCustomer } from '../data/customers.ts';
import type { Customer } from '../data/customers.ts';
import { eligibleCancellation, validOrderHistory, REMOVAL_MIGRATION } from '../data/cancelledOrders.ts';
import { verifyRestore } from './restoreReview.ts';
import type { RestoreReview } from './restoreReview.ts';
import { arrivalStatuses, validInternalNote } from '../data/orderManagement.ts';
import { ARRIVAL_MIGRATION } from '../data/arrivalMigration.ts';
import { currencyContext, assertPaymentCurrency, captureCurrencyDraft, evaluateCurrencyOrder, supportedCurrency } from '../domain/currencyOrder.ts';
import { moneyFromMinor, moneyInputText } from '../domain/staged/money.ts';
import { isNoticeLocale } from '../domain/noticeCopy.ts';
import { mergeQuotaEvidence, validateQuotaBackup } from './quota.ts';
import { validProductValues } from '../domain/catalog.ts';
import { MIGRATIONS, SCHEMA_VERSION } from '../data/migrations.ts';
import type { DatabasePort } from '../data/store.ts';
import { OrderStore } from '../data/store.ts';
import { DomainError, evaluate, financialState, toInput } from '../domain/model.ts';
import type { History, Order, OrderDetail, OrderItem } from '../domain/model.ts';
import { isQrPaymentKind, normalizePayment } from '../domain/payment.ts';
import type { PaymentSnapshot } from '../domain/payment.ts';
import { failBackup, LIMITS } from './archive.ts';
import { schemaDiagnostic, schemaDifferences } from './schemaDiagnostics.ts';
import type { SchemaDiagnostic, SchemaDifference, SchemaEntry } from './schemaDiagnostics.ts';
import { hasPaymentLinks, validateBackupPaymentLinks } from './paymentLinks.ts';
import type { PaymentLinkSha256 } from '../domain/paymentLink.ts';
import { unavailablePaymentLinkRuntime } from '../data/paymentLinkData.ts';
import type { NoticeV3ReceiptRef } from '../domain/noticeV3Receipt.ts';
import { NOTICE_TEMPLATES } from '../domain/notice.ts';
import type { NoticeTemplate } from '../domain/notice.ts';
import { FINANCIAL_LOCK_MIGRATION } from '../data/financialLockMigration.ts';
import { appendFinancialLedger, FINANCIAL_LEDGER_TABLES, financialConflict, mergeFinancialLedger, validateFinancialLedger, webFinancialDigest } from '../data/financialLockLedger.ts';
import type { FinancialLedger } from '../data/financialLockLedger.ts';

export const BASE_TABLES = ['shops', 'app_state', 'orders', 'order_items', 'drafts', 'status_history', 'creation_ledger', 'payment_assets', 'payment_methods', 'shop_payment_defaults', 'order_payment_snapshots', 'notice_preferences', 'notice_files', 'backup_state', 'restore_receipts', 'catalog_products', 'quota_state', 'quota_events'] as const;
const MANAGEMENT_TABLES = ['order_item_arrivals','order_internal_notes','shop_arrival_settings'] as const;
const V16_TABLES = [...BASE_TABLES,...MANAGEMENT_TABLES] as const;
const CUSTOMER_TABLES = ['customers','order_customers'] as const;
const V18_TABLES = [...V16_TABLES,...CUSTOMER_TABLES] as const;
const PREPAYMENT_TABLES = ['prepayment_accounts','prepayment_entries'] as const;
const V19_TABLES = [...V18_TABLES,...PREPAYMENT_TABLES] as const;
const V20_TABLES = [...V19_TABLES,'order_credit_events'] as const;
const COST_TABLES=['order_costs','order_item_costs'] as const;
const V22_TABLES = [...V20_TABLES,...COST_TABLES] as const;
const V24_TABLES = [...V22_TABLES,'order_logistics'] as const;
const V25_TABLES = [...V24_TABLES,'purchase_batches'] as const;
export const TABLES = [...V25_TABLES,'order_batches'] as const;
export type Table = typeof TABLES[number];
export type Row = Record<string, string | number | null>;
export type BackupData = Record<Table, Row[]> & Partial<FinancialLedger>;
export interface MediaRef { path: string; size: number; sha256: string; width: number; height: number; noticeV3?: NoticeV3ReceiptRef }
export interface BackupSummary { orders: number; items: number; media: number; createdCount: number; profileId: string; schemaVersion: number; products?: number; quotaPeriod?: string | null; quotaUsed?: number }
export interface SchemaObject { type: string; name: string; tbl_name: string; sql: string }
export const objects = (db: DatabasePort) => db.all<SchemaObject>("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name");
const schemaObjects = (db: DatabasePort) => db.all<SchemaEntry>('SELECT type,name,tbl_name,sql FROM main.sqlite_master ORDER BY name');
export async function createSchema(db: DatabasePort, version = SCHEMA_VERSION, early = false, brokenV4 = false, legacyNoticeGuards = false) {
  for (const m of MIGRATIONS.filter(m => m.version <= version)) {
    if (!(brokenV4 && m.version === 4)) await m.prepare?.(db);
    const sql = early && m.version === 3 ? m.sql.replace('note_snapshot TEXT NOT NULL, ', '') : m.sql;
    if (sql.trim()) await db.exec(sql);
    await db.exec(`PRAGMA user_version=${m.version}`);
  }
  // Reference DBs only: the observed early-v3 release had the UPDATE guard,
  // before INSERT/DELETE guards were added to the source of already-applied v3.
  // v4/v5 repair note_snapshot; v6 adds backup metadata, not these guards.
  if (legacyNoticeGuards && version >= 3 && version < 13) {
    await db.exec('DROP TRIGGER locked_notice_preferences_insert; DROP TRIGGER locked_notice_preferences_delete;');
  }
}
// A backup cannot supply executable schema. Match a schema built exclusively
// from shipped migrations (including the known early-v3/v4 compatibility path).
export async function checkSchema(db: DatabasePort, reference: () => Promise<{ db: DatabasePort; close(): Promise<void> }>, diagnose?: (report: SchemaDiagnostic) => void) {
  await db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
  const version = (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  if (!Number.isInteger(version) || version < 1 || version > SCHEMA_VERSION) {
    diagnose?.(schemaDiagnostic(version,'version', [{type:'database',name:'user_version',tbl_name:'',rule:'unsupported_version',reason:'Database version is outside the supported migration range.'}]));
    failBackup('備份資料庫版本不支援；較新版本請先更新 App。');
  }
  // Include SQL-NULL internal indexes and match their identity/owner to trusted
  // references. Do not blanket-ignore sqlite_* or arbitrary SQL-NULL objects.
  const actual = await schemaObjects(db);
  // v17 adds one index. v18 adds two tables, three autoindexes and a lookup index.
  const objectLimit = version >= ORDER_BATCH_MIGRATION.version ? 153 : version >= BATCH_MIGRATION.version ? 150 : version >= LOGISTICS_MIGRATION.version ? 146 : version >= 22 ? 144 : version >= COST_MIGRATION.version ? 143 : version >= 20 ? 138 : version >= PREPAYMENT_MIGRATION.version ? 115 : version >= CUSTOMER_MIGRATION.version ? 107 : version >= REMOVAL_MIGRATION.version ? 101 : 100;
  if (actual.length > objectLimit || actual.some(o => o.sql !== null && o.sql.length > 30000)) {
    diagnose?.(schemaDiagnostic(version,'limits',[{type:'database',name:'sqlite_master',tbl_name:'',rule:'schema_limit',reason:'Schema object count or SQL length exceeds the limit.'}]));
    failBackup('備份資料庫結構不支援。');
  }
  const variants = [
    { name:'current',early:false,broken:false,legacy:false },
    { name:'early-v3-note-repaired',early:true,broken:false,legacy:false },
    ...(version === 4 ? [{ name:'early-v4-note-unrepaired',early:true,broken:true,legacy:false }] : []),
    // Only this exact observed historical guard set is accepted. Partial loss
    // of either guard, other missing guards or edited guard SQL still reject.
    ...(version >= 3 ? [{ name:'early-v3-original-guards',early:true,broken:false,legacy:true }] : []),
    ...(version === 4 ? [{ name:'early-v4-original-guards',early:true,broken:true,legacy:true }] : []),
  ];
  let nearest: { name:string; differences:SchemaDifference[] } | undefined;
  let currentDifferences: SchemaDifference[] = [];
  for (const variant of variants) {
    const ref = await reference();
    try {
      await createSchema(ref.db,version,variant.early,variant.broken,variant.legacy);
      const differences = schemaDifferences(actual,await schemaObjects(ref.db));
      if (variant.name === 'current') currentDifferences = differences;
      if (!differences.length) {
        if (variant.legacy) diagnose?.(schemaDiagnostic(version,variant.name,currentDifferences,'legacy-compatible','current'));
        return version;
      }
      if (!nearest || differences.length < nearest.differences.length) nearest = {name:variant.name,differences};
    } finally { await ref.close(); }
  }
  diagnose?.(schemaDiagnostic(version,nearest!.name,nearest!.differences));
  failBackup('備份含未知資料表、觸發器或不支援的結構；未執行備份 SQL。');
}
const integer = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
function exactKeys(value: unknown, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) failBackup('備份設定包含不支援的欄位（不匯入購買權益）。');
}
const PAYMENT_KEYS = ['fpsType','fpsValue','bankName','accountName','accountNumber','qrAssetId','confirmed','version','methodId','shopId','kind','revision','confirmedAt'];
function paymentPayload(row: Row) {
  const p = JSON.parse(String(row.payload)) as PaymentSnapshot;
  exactKeys(p, row.id ? ['fpsType','fpsValue','bankName','accountName','accountNumber','qrAssetId','confirmed','confirmedAt'] : PAYMENT_KEYS);
  if (row.id) Object.assign(p, { version: 1, methodId: row.id, shopId: row.shop_id, kind: row.kind, revision: row.revision });
  normalizePayment(p.kind, p);
  if (p.version !== 1 || p.kind !== row.kind || p.shopId !== row.shop_id || !Number.isSafeInteger(p.revision) || p.revision < 1 || p.qrAssetId !== row.qr_asset_id || (row.id && p.methodId !== row.id) || (row.revision && p.revision !== row.revision) || (p.confirmed && !p.confirmedAt)) failBackup('備份收款快照不一致。');
  return p;
}
function inconsistentFinancialLock(): never {
  return failBackup('備份訂單的付款紀錄與永久財務鎖不一致，未還原。');
}

function validateFinancialLocks(orders: Row[], history: Row[]) {
  const ordersById = new Map(orders.map(order => [order.id, order]));
  const evidence = new Map<Row['id'], History[]>();
  for (const event of history) {
    if (event.axis !== 'payment') continue;
    if (!ordersById.has(event.order_id)) inconsistentFinancialLock();
    const events = evidence.get(event.order_id) ?? [];
    events.push(event as unknown as History);
    evidence.set(event.order_id, events);
  }
  for (const order of orders) {
    if (financialState(order as unknown as Order, evidence.get(order.id) ?? []) === 'inconsistent') inconsistentFinancialLock();
  }
}

const hasFinancialLedger = (data: BackupData): data is BackupData & FinancialLedger =>
  Array.isArray(data.financial_locks) && Array.isArray(data.financial_lock_events);
const financialDigest = (db: Pick<DatabasePort, 'sha256'>, sha256: PaymentLinkSha256) =>
  db.sha256 ?? (sha256 === unavailablePaymentLinkRuntime.sha256 ? webFinancialDigest : sha256);

export async function readBackupData(db: Pick<DatabasePort,'first'|'all'|'sha256'>, sha256: PaymentLinkSha256 = unavailablePaymentLinkRuntime.sha256): Promise<BackupData> {
  const integrity = await db.all<Record<string, string>>('PRAGMA integrity_check');
  if (integrity.length !== 1 || Object.values(integrity[0])[0] !== 'ok' || (await db.all('PRAGMA foreign_key_check')).length) failBackup('備份 SQLite 完整性或關聯校驗失敗。');
  const data = {} as BackupData; let rows = 0;
  const version = (await db.first<{ user_version: number }>('PRAGMA user_version'))!.user_version;
  const tables: (Table | keyof FinancialLedger)[] = [...BASE_TABLES];
  if (version >= FINANCIAL_LOCK_MIGRATION.version) tables.push(...FINANCIAL_LEDGER_TABLES);
  if (version >= ARRIVAL_MIGRATION.version) tables.push(...MANAGEMENT_TABLES);
  else for (const name of MANAGEMENT_TABLES) data[name] = [];
  if (version >= CUSTOMER_MIGRATION.version) tables.push(...CUSTOMER_TABLES);
  else for (const name of CUSTOMER_TABLES) data[name] = [];
  if (version >= PREPAYMENT_MIGRATION.version) tables.push(...PREPAYMENT_TABLES);
  else for (const name of PREPAYMENT_TABLES) data[name] = [];
  if(version>=20) tables.push('order_credit_events');
  else data.order_credit_events=[];
  if(version>=COST_MIGRATION.version) tables.push(...COST_TABLES);
  else for(const name of COST_TABLES) data[name]=[];
  if(version>=LOGISTICS_MIGRATION.version) tables.push('order_logistics');
  else data.order_logistics=[];
  if(version>=BATCH_MIGRATION.version) tables.push('purchase_batches');
  else data.purchase_batches=[];
  if(version>=ORDER_BATCH_MIGRATION.version) tables.push('order_batches');
  else data.order_batches=[];
  for (const table of tables) {
    const count = await db.first<{ n: number }>(`SELECT count(*) AS n FROM ${table}`);
    rows += count!.n; if (rows > LIMITS.rows) failBackup('備份記錄超出目前可安全還原的上限。');
    // Preserve event insertion order when restoring, even if the clock moved backwards.
    const order = table === 'status_history' ? ' ORDER BY rowid' :
      table === 'financial_locks' ? ' ORDER BY request_id' :
        table === 'financial_lock_events' ? ' ORDER BY request_id,position' : '';
    data[table] = await db.all<Row>(`SELECT * FROM ${table}${order}`);
    // Omit empty defaults so pre-v24 backups retain their original row shape.
    if(table==='order_items' || table==='catalog_products') {
      const column=table==='order_items'?'variant_snapshot':'variant';
      for(const row of data[table]) if(row[column]==='') delete row[column];
    }
    for (const row of data[table]) for (const value of Object.values(row)) {
      if (typeof value === 'number' && !Number.isSafeInteger(value)) failBackup('備份含非安全整數。');
      if (typeof value === 'string' && value.length > 500000) failBackup('備份文字資料過大。');
    }
  }
  await validateDataAsync(data, sha256, financialDigest(db, sha256)); return data;
}
export function validateData(data: BackupData): BackupSummary {
  // Legacy synchronous API fails closed for v12 link data. All production
  // archive/restore paths await validateDataAsync instead.
  if (hasPaymentLinks(data)) failBackup('付款連結備份必須完成非同步一致性檢查。');
  const summary = validateStructure(data);
  if (data.order_credit_events.length || data.financial_locks?.length || data.financial_lock_events?.length) failBackup('永久財務證據必須完成非同步一致性檢查。');
  return summary;
}
export async function validateDataAsync(data: BackupData, sha256: PaymentLinkSha256 = unavailablePaymentLinkRuntime.sha256,
  ledgerDigest = financialDigest({}, sha256)): Promise<BackupSummary> {
  try {
    const summary = validateStructure(data);
    if(data.order_credit_events.length) {
      const orders=new Map(data.orders.map(o=>[o.id,o]));
      const payments=new Map(data.order_payment_snapshots.map(p=>[p.order_id,p]));
      const items=new Map<unknown,Row[]>();
      for(const i of data.order_items) {
        const lines=items.get(i.order_id)??[];
        lines.push(i);
        items.set(i.order_id,lines);
      }
      for(const e of data.order_credit_events) if(e.kind==='apply') {
        const hash=await creditSnapshot(orders.get(e.order_id)!,items.get(e.order_id)??[],payments.get(e.order_id),
          String(e.customer_id),-Number(e.delta),ledgerDigest);
        if(hash!==e.snapshot_hash) financialConflict();
      }
    }
    await validateBackupPaymentLinks(data, sha256);
    if (hasFinancialLedger(data)) await validateFinancialLedger(data, ledgerDigest);
    else if (data.financial_locks !== undefined || data.financial_lock_events !== undefined) failBackup('備份的永久財務證據不完整。');
    return summary;
  } catch (error) {
    if (error instanceof DomainError && !['currency_data','currency_unavailable'].includes(error.code)) throw error;
    return failBackup('備份收款快照不一致。');
  }
}
function validateManagement(data: BackupData) {
  const orders = new Set(data.orders.map(row => row.id));
  const seenLogistics=new Set<Row[string]>();
  if(!Array.isArray(data.order_logistics)) failBackup('備份物流資料無效。');
  for(const row of data.order_logistics) {
    exactKeys(row,['order_id','shop_id','revision','updated_at',...logisticsKeys]);
    if(!orders.has(row.order_id) || seenLogistics.has(row.order_id) || row.shop_id!==data.shops[0].id ||
       typeof row.revision!=='number' || !Number.isSafeInteger(row.revision) || row.revision<1 ||
       typeof row.updated_at!=='string' || row.updated_at.length>64 || !Number.isFinite(Date.parse(row.updated_at)) ||
       !validLogistics(row)) failBackup('備份物流資料無效。');
    seenLogistics.add(row.order_id);
  }
  const items = new Map(data.order_items.map(row => [row.id,row.order_id]));
  for (const table of MANAGEMENT_TABLES) {
    const seen = new Set<string>();
    if (!Array.isArray(data[table])) failBackup('備份缺少到貨或內部備註資料。');
    for (const row of data[table]) {
      const keys = ['shop_id','revision','updated_at'];
      let key = row.shop_id;
      if (table === 'order_item_arrivals') {
        keys.push('order_id','item_id','status');
        key = row.item_id;
        if (!orders.has(row.order_id) || items.get(key) !== row.order_id || !arrivalStatuses.some(s => s === row.status))
          failBackup('備份商品到貨資料無效。');
      } else if (table === 'order_internal_notes') {
        keys.push('order_id','content');
        key = row.order_id;
        if (!orders.has(key) || !validInternalNote(row.content)) failBackup('備份內部備註無效。');
      } else {
        keys.push('enabled');
        if (row.enabled !== 0 && row.enabled !== 1) failBackup('備份到貨設定無效。');
      }
      exactKeys(row,keys);
      if (typeof key !== 'string' || !key) return failBackup('備份到貨或內部備註資料不一致。');
      if (seen.has(key) || row.shop_id !== data.shops[0].id ||
          typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
          typeof row.updated_at !== 'string' || row.updated_at.length > 64 || !Number.isFinite(Date.parse(row.updated_at)))
        failBackup('備份到貨或內部備註資料不一致。');
      seen.add(key);
    }
  }
}

function validateCancellationHistory(data: BackupData) {
  const affected = new Map<string,History[]>();
  for (const e of data.status_history) {
    if (e.to_value === 'removed' || e.from_value === 'cancelled') affected.set(String(e.order_id),[]);
  }
  if (!affected.size) return;
  for (const e of data.status_history) affected.get(String(e.order_id))?.push(e as unknown as History);
  for (const row of data.orders) {
    const order = row as unknown as Order, events = affected.get(order.id);
    if (!events) continue;
    const removed = events.some(e=>e.to_value==='removed');
    if (!(removed ? eligibleCancellation(order,events,true) : validOrderHistory(order,events,order.order_status)))
      failBackup('備份的訂單恢復或移除紀錄不一致。');
    affected.delete(order.id);
  }
  if (affected.size) failBackup('備份的訂單恢復或移除紀錄不一致。');
}

function validateCustomers(data:BackupData,shop:Row['id']) {
  const invalid=():never=>failBackup('備份的客戶資料或訂單關聯無效。');
  if (!Array.isArray(data.customers) || !Array.isArray(data.order_customers)) invalid();
  const ids=new Set<Row['id']>(),linked=new Set<Row['id']>();
  const orders=new Set(data.orders.map(o=>o.id));
  for (const row of data.customers) {
    exactKeys(row,['id','shop_id','name','contact','note','revision','created_at','updated_at']);
    if (row.shop_id!==shop || typeof row.id!=='string' || !row.id.trim() || row.id.length>128 ||
        ids.has(row.id) || !integer(row.revision) || Number(row.revision)<1 ||
        ![row.created_at,row.updated_at].every(v=>typeof v==='string' && Number.isFinite(Date.parse(v)))) invalid();
    try {validateCustomer(row as unknown as Customer);} catch {invalid();}
    ids.add(row.id);
  }
  for (const row of data.order_customers) {
    exactKeys(row,['order_id','shop_id','customer_id']);
    if (row.shop_id!==shop || !ids.has(row.customer_id) || !orders.has(row.order_id) || linked.has(row.order_id)) invalid();
    linked.add(row.order_id);
  }
  return ids;
}

function validateOrderCredits(data:BackupData) {
  if(!data.order_credit_events.length) return;
  const invalid=():never=>failBackup('預付款帳戶或交易歸屬無效。');
  const orders=new Map(data.orders.map(o=>[o.id,o]));
  const links=new Map(data.order_customers.map(c=>[c.order_id,c.customer_id]));
  const quota=new Map(data.quota_events.map(q=>[q.order_id,q]));
  const created=new Map(data.creation_ledger.map(l=>[l.order_id,l.created_at]));
  const snapshots=new Set(data.order_payment_snapshots.map(p=>p.order_id));
  const returns=new Set(data.order_credit_events.filter(e=>e.kind==='return').map(e=>e.order_id));
  const history=new Map<Row['id'],History[]>();
  for(const e of data.order_credit_events) history.set(e.order_id,[]);
  for(const h of data.status_history) history.get(h.order_id)?.push(h as unknown as History);

  for(const e of data.order_credit_events) {
    if(e.kind==='return') continue; // reconcile already checks the exact opposite of one debit.
    const o=orders.get(e.order_id)??invalid();
    const events=history.get(o.id)!,charge=quota.get(o.id);
    if(e.kind!=='apply'||o.shop_id!==e.shop_id||o.creation_request_id!==e.request_id||links.get(o.id)!==e.customer_id||
       o.currency!==e.currency||o.order_number!==e.note||o.total_cents!==e.order_total||
       e.recorded_at!==o.created_at||created.get(o.id)!==o.created_at||events[0]?.recorded_at!==o.created_at||
       !charge||charge.request_id!==e.request_id||charge.recorded_at!==o.created_at||!charge.period||
       !validOrderHistory(o as unknown as Order,events,o.order_status as Order['order_status'])||
       events.some(h=>h.axis==='order'&&h.from_value==='cancelled')||
       returns.has(o.id)!==(o.order_status==='cancelled'||o.payment_status==='refunded')) invalid();
    // The only automatic settlement is a full application at creation. It
    // cannot have an external payment snapshot or a later payment correction.
    if(-Number(e.delta)===o.total_cents && (snapshots.has(o.id)||events[1]?.axis!=='payment'||
       events[1].to_value!=='paid'||events[1].reason!=='預付款抵扣'||
       events.some(h=>h.axis==='payment'&&h.to_value==='unpaid'))) invalid();
  }
}

function validateStructure(data: BackupData): BackupSummary {
  if (data.shops.length !== 1 || data.app_state.length !== 1 || data.backup_state.length !== 1) failBackup('只支援完整的單店舖本機檔案。');
  const state = data.app_state[0], shop = data.shops[0];
  exactKeys(state, ['id','profile_id','active_shop_id','locale','created_count','order_number_seq']);
  if (state.id !== 1 || state.active_shop_id !== shop.id || typeof state.profile_id !== 'string' || !state.profile_id || data.backup_state[0].id !== 1 || (data.backup_state[0].media_generation !== '' && !/^[a-f0-9-]{36}$/.test(String(data.backup_state[0].media_generation)))) failBackup('備份檔案設定無效。');
  for (const table of BASE_TABLES) for (const row of data[table]) if ('shop_id' in row && row.shop_id !== shop.id) failBackup('備份含不一致的店舖歸屬。');
  const batchIds=new Set<string>();
  if(!Array.isArray(data.purchase_batches)) failBackup('備份批次資料無效。');
  for(const row of data.purchase_batches){
    exactKeys(row,['id','shop_id','name','cutoff','expected_arrival','closed','archived','revision','created_at','updated_at']);
    if(typeof row.id!=='string'||!row.id.trim()||row.id.length>128||batchIds.has(row.id)||row.shop_id!==shop.id||
      typeof row.name!=='string'||row.name!==row.name.trim()||typeof row.revision!=='number'||!Number.isSafeInteger(row.revision)||row.revision<1||
      [row.closed,row.archived].some(flag=>flag!==0&&flag!==1)||
      [row.created_at,row.updated_at].some(date=>typeof date!=='string'||date.length>64||!Number.isFinite(Date.parse(date))))
      failBackup('備份批次資料無效。');
    try { validateBatch(row as unknown as Batch); } catch { failBackup('備份批次資料無效。'); }
    batchIds.add(String(row.id));
  }
  const linkedOrders=new Set<unknown>(),knownOrders=new Set(data.orders.map(o=>o.id));
  if(!Array.isArray(data.order_batches))failBackup('備份批次資料無效。');
  for(const row of data.order_batches){
    exactKeys(row,['order_id','shop_id','batch_id','revision']);
    if(row.shop_id!==shop.id || !knownOrders.has(row.order_id) || linkedOrders.has(row.order_id) ||
      (row.batch_id!==null && (typeof row.batch_id!=='string'||!batchIds.has(row.batch_id))) ||
      !Number.isSafeInteger(row.revision)||Number(row.revision)<1) failBackup('備份批次資料無效。');
    linkedOrders.add(row.order_id);
  }
  const customerIds=validateCustomers(data,shop.id);
  for (const table of PREPAYMENT_TABLES) {
    if (!Array.isArray(data[table]) || data[table].some(row=>row.shop_id!==shop.id || !customerIds.has(row.customer_id)))
      failBackup('預付款帳戶或交易歸屬無效。');
  }
  if(data.prepayment_entries.some(e=>!['deposit','refund','reversal'].includes(String(e.kind))) ||
     data.order_credit_events.some(e=>e.kind!=='apply' && e.kind!=='return')) failBackup('預付款帳戶或交易歸屬無效。');
  reconcile(data.prepayment_accounts as unknown as Account[],[...data.prepayment_entries,...data.order_credit_events] as unknown as Entry[]);
  validateOrderCredits(data);
  validateCosts(data.orders as unknown as Order[],data.order_items as unknown as OrderItem[],
    data.order_costs as unknown as CostRow[],data.order_item_costs as unknown as ItemCost[]);
  validateManagement(data);
  validateFinancialLocks(data.orders, data.status_history);
  validateCancellationHistory(data);
  const allocated = data.creation_ledger.map(r => Number(r.allocated_number)).sort((a,b) => a-b);
  const newSince = (sequence: number) => {
    let lo=0, hi=allocated.length;
    while(lo<hi) { const mid=(lo+hi)>>>1; if(allocated[mid]<=sequence) lo=mid+1; else hi=mid; }
    return allocated.length-lo;
  };
  for (const r of data.restore_receipts) {
    if (![r.local_count,r.backup_count,r.retained_count,r.number_seq].every(integer) || r.retained_count !== Math.max(Number(r.local_count), Number(r.backup_count)) || Number(r.number_seq) < Number(r.retained_count)) failBackup('備份累計還原記錄無效。');
  }
  const receiptId = data.backup_state[0].usage_receipt_id;
  const basis = receiptId ? data.restore_receipts.find(r => r.id === receiptId) : undefined;
  if ((receiptId && !basis) || (!receiptId && data.restore_receipts.length)) failBackup('備份缺少目前累計用量的還原依據。');
  // Each replacement installs a new baseline. Old receipts from either profile
  // remain evidence, but their independent number sequences are not added.
  const expectedCount = basis ? Number(basis.retained_count) + newSince(Number(basis.number_seq)) : data.creation_ledger.length;
  const maxSeq = Math.max(0, ...data.creation_ledger.map(r => Number(r.allocated_number)), ...data.restore_receipts.map(r => Number(r.number_seq)));
  if (!integer(state.created_count) || !integer(state.order_number_seq) || state.created_count !== expectedCount || Number(state.order_number_seq) < Math.max(Number(state.created_count), maxSeq) || data.creation_ledger.length !== data.orders.length) failBackup('備份累計用量與建立記錄無法校驗；未重設額度。');
  const itemsByOrder = new Map<string, Row[]>();
  for (const item of data.order_items) { const key=String(item.order_id); const group=itemsByOrder.get(key) ?? []; group.push(item); itemsByOrder.set(key,group); }
  const ledgerByOrder = new Map(data.creation_ledger.map(l => [l.order_id,l]));
  for (const order of data.orders) {
    if(![order.subtotal_cents,order.discount_cents,order.shipping_cents,order.total_cents].every(integer) || (order.refunded_amount_cents!==null && !integer(order.refunded_amount_cents))) failBackup('備份訂單金額校驗失敗。');
    const currency=currencyContext(order);
    const snapshot=data.order_payment_snapshots.find(p=>p.order_id===order.id);
    assertPaymentCurrency(snapshot?.kind,currency.currency);
    const items = (itemsByOrder.get(String(order.id)) ?? []).sort((a,b) => Number(a.position)-Number(b.position));
    const ledger = ledgerByOrder.get(order.id);
    if (!ledger || !integer(ledger.allocated_number) || Number(ledger.allocated_number) < 1 || order.order_number !== `OM-${String(ledger.allocated_number).padStart(6,'0')}` || items.some((item,i) => item.position !== i || item.line_total_cents !== Number(item.unit_price_cents) * Number(item.quantity))) failBackup('備份訂單編號、建立記錄或商品順序不一致。');
    const detail = { order: order as unknown as Order, items: items as unknown as OrderItem[], history: [], payment: null } satisfies OrderDetail;
    const calculated = currency.currency==='HKD' ? evaluate(toInput(detail)) : evaluateCurrencyOrder({version:3,...currency,input:{buyer:String(order.buyer_identifier),note:String(order.note),shipping:detail.order.shipping_method,
      shippingFee:moneyInputText(moneyFromMinor(currency.currency,Number(order.shipping_cents))),discount:moneyInputText(moneyFromMinor(currency.currency,Number(order.discount_cents))),
      items:items.map(item=>({id:String(item.id),name:String(item.name_snapshot),quantity:String(item.quantity),price:moneyInputText(moneyFromMinor(currency.currency,Number(item.unit_price_cents)))}))}});
    if (calculated.total !== order.total_cents || calculated.subtotal !== order.subtotal_cents || calculated.shipping !== order.shipping_cents || calculated.discount !== order.discount_cents) failBackup('備份訂單金額校驗失敗。');
  }
  const assets = new Map(data.payment_assets.map(asset => [asset.id, asset]));
  for (const asset of assets.values()) if (!isQrPaymentKind(asset.kind)) failBackup('備份收款圖片記錄無效。');
  function checkPaymentAsset(payment: PaymentSnapshot) {
    if (payment.qrAssetId === null) return;
    const asset = assets.get(payment.qrAssetId);
    if (!asset || asset.shop_id !== payment.shopId || asset.kind !== payment.kind) failBackup('備份收款快照不一致。');
  }
  for (const row of [...data.payment_methods, ...data.order_payment_snapshots]) if (row.kind !== 'payment_link') checkPaymentAsset(paymentPayload(row));
  const usedRequests=new Set(data.orders.map(o=>o.creation_request_id));
  const draftRequests=new Set<unknown>();
  for (const row of data.drafts) {
    if(typeof row.request_id!=='string' || !row.request_id.trim() || draftRequests.has(row.request_id) ||
       (row.is_active && usedRequests.has(row.request_id)) || !Number.isSafeInteger(row.edit_seq) || Number(row.edit_seq)<0)
      failBackup('備份草稿格式不支援。');
    draftRequests.add(row.request_id);
    const draft = JSON.parse(String(row.payload));
    if (draft.version===3) {
      const {customerId,batch}=captureCurrencyDraft(draft,String(row.shop_id));
      if(batch && !batchIds.has(batch.id))failBackup('備份批次資料無效。');
      if(row.is_active && customerId && !customerIds.has(customerId)) failBackup('備份的客戶資料或訂單關聯無效。');
      continue;
    }
    exactKeys(draft, ['version','input']);
    if (draft.version === 2) continue; // Fully checked by awaited validateBackupPaymentLinks.
    if (draft.version !== 1 || !draft.input || !Array.isArray(draft.input.items) || draft.input.items.length > 20) failBackup('備份草稿格式不支援。');
    exactKeys(draft.input, ['buyer','items','shipping','shippingFee','discount','note','payment','paymentChosen']);
    for (const item of draft.input.items) { exactKeys(item, ['id','name','price','quantity',...(Object.hasOwn(item,'variant')?['variant']:[])]); if ((item.variant!==undefined && typeof item.variant!=='string') || !['id','name','price','quantity'].every(k => typeof item[k] === 'string')) failBackup('備份草稿商品無效。'); }
    if (!['buyer','shipping','shippingFee','discount','note'].every(k => typeof draft.input[k] === 'string')) failBackup('備份草稿資料無效。');
    if (draft.input.payment != null) {
      const payment: PaymentSnapshot = draft.input.payment;
      exactKeys(payment, PAYMENT_KEYS);
      normalizePayment(payment.kind, payment);
      if (payment.shopId !== shop.id || payment.version !== 1 || !Number.isSafeInteger(payment.revision) ||
          payment.revision < 1 || typeof payment.methodId !== 'string' || !payment.methodId ||
          (payment.confirmed && (typeof payment.confirmedAt !== 'string' || !payment.confirmedAt))) failBackup('草稿收款歸屬無效。');
      checkPaymentAsset(payment);
    }
  }
  supportedCurrency(shop.default_currency ?? 'HKD');
  if(shop.currency_revision!==undefined && (!integer(shop.currency_revision) || Number(shop.currency_revision)<1)) failBackup('備份訂單金額校驗失敗。');
  for(const item of data.order_items) if(item.variant_snapshot!==undefined && !validVariant(String(item.name_snapshot),item.variant_snapshot)) failBackup('備份草稿商品無效。');
  for(const product of data.catalog_products) if(product.variant!==undefined && !validVariant(String(product.name),product.variant)) failBackup('備份常用商品名稱或單價無效。');
  for (const product of data.catalog_products) supportedCurrency(product.currency ?? 'HKD');
  for (const product of data.catalog_products) if (!validProductValues(product.name,product.unit_price_cents) || !Number.isSafeInteger(product.revision) || Number(product.revision) < 1) failBackup('備份常用商品名稱或單價無效。');
  for (const row of data.notice_preferences) if (![0,1].includes(Number(row.hide_branding))) failBackup('備份通知署名設定無效。');
  for (const row of data.notice_files) if (!['','Made with OrderMori'].includes(String(row.branding))) failBackup('備份通知署名資料無效。');
  for (const row of data.notice_preferences) if (!isNoticeLocale(row.output_locale)) failBackup('備份付款通知語言無效。');
  for (const row of data.notice_files) if (!isNoticeLocale(row.locale)) failBackup('備份付款通知語言無效。');
  validateQuotaBackup(data.quota_state, data.quota_events, data.orders);
  const media = mediaReferences(data);
  const quotaPeriod = data.quota_state[0].highest_period as string | null;
  return { orders: data.orders.length, items: data.order_items.length, media: media.length, createdCount: Number(state.created_count), profileId: String(state.profile_id), schemaVersion: SCHEMA_VERSION, products: data.catalog_products.length, quotaPeriod, quotaUsed: quotaPeriod ? data.quota_events.filter(e => e.period === quotaPeriod).length : 0 };
}
export function mediaReferences(data: BackupData): MediaRef[] {
  for (const r of data.payment_assets) if (!['image/png','image/jpeg'].includes(String(r.mime)) || r.relative_path !== `payment-assets/${r.id}.${r.mime === 'image/png' ? 'png' : 'jpg'}` || Number(r.byte_count) > 20*1024*1024 || Number(r.width)*Number(r.height)>40000000 || Math.max(Number(r.width),Number(r.height))>12000) failBackup('備份收款圖片記錄無效。');
  for (const r of data.notice_files) if (r.relative_path !== `payment-notices/${r.id}.png` || r.width !== 1080 || Number(r.height)*1080*12 > 256*1024*1024 || !/^[a-f0-9]{64}$/.test(String(r.data_hash))) failBackup('備份 PNG 記錄無效。');
  const ref = (r: Row): MediaRef => ({ path: String(r.relative_path), size: Number(r.byte_count), sha256: String(r.sha256), width: Number(r.width), height: Number(r.height) });
  const orders = new Map(data.orders.map(row => [row.id, row]));
  const preferences = new Map(data.notice_preferences.map(row => [row.order_id, row.revision]));
  const noticeRefs = data.notice_files.map(r => {
    const order = orders.get(r.order_id);
    if (!order || order.shop_id !== r.shop_id) return failBackup('備份 PNG 記錄無效。');
    const { currency, minorUnitDigits } = currencyContext(order);
    if (currency === 'HKD') return ref(r);
    const preferenceRevision = preferences.get(order.id) ?? 0;
    const locale = r.locale;
    if (!integer(r.order_revision) || Number(r.order_revision) < 1 || Number(r.order_revision) > Number(order.revision) ||
      !integer(r.preferences_revision) || !integer(preferenceRevision) || Number(r.preferences_revision) > Number(preferenceRevision) ||
      !NOTICE_TEMPLATES.includes(r.template as NoticeTemplate) || !isNoticeLocale(locale)) return failBackup('備份 PNG 記錄無效。');
    return { ...ref(r), noticeV3: {
      order: { id: String(order.id), shop_id: String(order.shop_id), order_number: String(order.order_number),
        creation_request_id: String(order.creation_request_id), created_at: String(order.created_at), revision: Number(order.revision),
        currency, minor_unit_digits: minorUnitDigits, prepaid_minor: -Number(data.order_credit_events.find(e=>e.order_id===order.id && e.kind==='apply')?.delta)||undefined },
      file: { orderId: String(r.order_id), shopId: String(r.shop_id), orderRevision: Number(r.order_revision), preferencesRevision: Number(r.preferences_revision),
        template: r.template as NoticeTemplate, locale, branding: r.branding === '' ? '' as const : 'Made with OrderMori' as const, dataHash: String(r.data_hash) },
      preferencesRevision: Number(preferenceRevision),
    } };
  });
  const refs = [...data.payment_assets.map(ref), ...noticeRefs];
  const names = new Set(); let size = 0;
  for (const r of refs) { if (names.has(r.path) || !/^(payment-assets\/[a-f0-9-]{36}\.(png|jpg)|payment-notices\/[a-f0-9-]{36}\.png)$/.test(r.path) || !integer(r.size) || r.size < 1 || r.size > LIMITS.file || !/^[a-f0-9]{64}$/.test(r.sha256) || !integer(r.width) || !integer(r.height) || !r.width || !r.height) failBackup('備份圖片記錄不完整或路徑無效。'); names.add(r.path); size += r.size; }
  if (size > LIMITS.total || refs.length + 2 > LIMITS.files) failBackup('備份圖片數量或總大小超出限制。');
  return refs;
}
export async function migrateInspected(db: DatabasePort) {
  await db.exec('PRAGMA query_only=OFF; PRAGMA foreign_keys=ON;');
  await new OrderStore(db, () => failBackup('備份缺少原有本機檔案，未建立空白資料。')).initialize({ activateQuota: false });
}
// Run against validated snapshots for preview and repeat inside BEGIN IMMEDIATE.
// Only the latter result may be appended to the permanent ledger.
export async function checkRestoreEvidence(current:BackupData,imported:BackupData,ledgerDigest:PaymentLinkSha256) {
  if (hasFinancialLedger(current) !== hasFinancialLedger(imported)) failBackup('備份的永久財務證據與本機資料庫版本不符。');
  let append: FinancialLedger | undefined;
  if (hasFinancialLedger(current) && hasFinancialLedger(imported)) {
    const { merged, append: additions } = mergeFinancialLedger(current, imported);
    // Omitted orders keep their evidence. An order still present must match
    // the whole retained chain, even when its archive predates v15.
    await validateFinancialLedger({ ...imported, ...merged }, ledgerDigest, financialConflict);
    append = additions;
  }
  // Financial conflicts always take precedence over a stale or missing confirmation.
  // A validated, contiguous incoming account must contain every previously
  // confirmed entry at its original position, even for zero balances.
  const entries=new Map([...imported.prepayment_entries,...imported.order_credit_events].map(row=>[row.id,row]));
  for (const localEntry of [...current.prepayment_entries,...current.order_credit_events]) {
    const next=entries.get(localEntry.id);
    if (!next || Object.keys(localEntry).some(k=>next[k]!==localEntry[k]))
      failBackup('備份缺少本機已確認的預付款交易或紀錄有衝突，無法還原。');
  }
  // An older replacement may have removed the order itself. Its creation
  // and permanent payment identities still prohibit retroactive credit.
  const priorOrders=new Set([...current.orders.map(o=>o.id),...current.quota_events.map(e=>e.order_id),
    ...(current.financial_locks??[]).map(e=>e.order_id)]);
  const priorRequests=new Set([...current.orders.map(o=>o.creation_request_id),...current.quota_events.map(e=>e.request_id),
    ...(current.financial_locks??[]).map(e=>e.request_id)]);
  const priorCredits=new Set(current.order_credit_events.map(e=>e.order_id));
  for(const event of imported.order_credit_events) {
    if((priorOrders.has(event.order_id)||priorRequests.has(event.request_id)) && !priorCredits.has(event.order_id)) financialConflict();
  }
  return append;
}

// Only trusted triggers from the ACTIVE app schema are temporarily removed,
// inside the same transaction. This allows insertion of already-paid history.
// Rollback restores both schema and old data, including counter/lock triggers.
export async function replaceData(db: DatabasePort, imported: BackupData, generation: string, id: string, now: string, afterRows?: () => Promise<void>, sha256: PaymentLinkSha256 = unavailablePaymentLinkRuntime.sha256, approval?: { review: RestoreReview; confirmed: boolean }) {
  if (!/^[a-f0-9-]{36}$/.test(generation)) failBackup('還原暫存目錄無效。');
  // Capture the candidate before awaiting crypto; caller mutation cannot change
  // an already-checked import between validation and replacement.
  const tables = [...TABLES, ...FINANCIAL_LEDGER_TABLES];
  imported = Object.fromEntries(tables.filter(table => imported[table] !== undefined)
    .map(table => [table, imported[table]!.map(row => ({ ...row }))])) as BackupData;
  const ledgerDigest = financialDigest(db, sha256);
  await validateDataAsync(imported, sha256, ledgerDigest);
  await db.exec('BEGIN IMMEDIATE');
  try {
    const current = await readBackupData(db, sha256), local = current.app_state[0], incoming = imported.app_state[0];
    const append=await checkRestoreEvidence(current,imported,ledgerDigest);
    await verifyRestore(current,imported,ledgerDigest,approval);
    const count = Math.max(Number(local.created_count), Number(incoming.created_count));
    const seq = Math.max(Number(local.order_number_seq), Number(incoming.order_number_seq));
    const receipt: Row = { id, source_profile_id: incoming.profile_id, local_count: local.created_count, backup_count: incoming.created_count, retained_count: count, number_seq: seq, restored_at: now };
    const receipts = new Map([...imported.restore_receipts, ...current.restore_receipts].map(r => [String(r.id), r])); receipts.set(id, receipt);
    const quota = mergeQuotaEvidence(current.quota_state[0], current.quota_events, imported.quota_state[0], imported.quota_events, now);
    const data: BackupData = { ...imported, ...quota, app_state: [{ ...incoming, profile_id: local.profile_id, created_count: count, order_number_seq: seq }], backup_state: [{ id: 1, usage_receipt_id: id, media_generation: generation, last_created_at: current.backup_state[0].last_created_at }], restore_receipts: [...receipts.values()] };
    validateStructure(data);
    const triggers = (await objects(db)).filter(o => o.type === 'trigger' && !FINANCIAL_LEDGER_TABLES.some(table => table === o.tbl_name));
    await db.exec('PRAGMA defer_foreign_keys=ON;');
    for (const t of triggers) { if (!/^[a-z_]+$/.test(t.name)) failBackup('本機觸發器名稱無效。'); await db.exec(`DROP TRIGGER ${t.name}`); }
    const writable = await db.first<{user_version:number}>('PRAGMA user_version');
    if (writable!.user_version < REMOVAL_MIGRATION.version && data.status_history.some(e=>e.from_value==='cancelled'))
      failBackup('請更新 App 後再還原。');
    if (writable!.user_version < CUSTOMER_MIGRATION.version && CUSTOMER_TABLES.some(table=>data[table].length)) failBackup('請更新 App 後再還原。');
    if (writable!.user_version < PREPAYMENT_MIGRATION.version && PREPAYMENT_TABLES.some(table=>data[table].length)) failBackup('請更新 App 後再還原。');
    if(writable!.user_version<20 && data.order_credit_events.length) failBackup('請更新 App 後再還原。');
    if(writable!.user_version<COST_MIGRATION.version && COST_TABLES.some(t=>data[t].length)) failBackup('請更新 App 後再還原。');
    if(writable!.user_version<LOGISTICS_MIGRATION.version && data.order_logistics.length) failBackup('請更新 App 後再還原。');
    if(writable!.user_version<BATCH_MIGRATION.version && data.purchase_batches.length) failBackup('請更新 App 後再還原。');
    if(writable!.user_version<ORDER_BATCH_MIGRATION.version && data.order_batches.length) failBackup('請更新 App 後再還原。');
    const replaceTables = writable!.user_version>=ORDER_BATCH_MIGRATION.version ? TABLES :
      writable!.user_version>=BATCH_MIGRATION.version ? V25_TABLES :
      writable!.user_version>=LOGISTICS_MIGRATION.version ? V24_TABLES :
      writable!.user_version>=COST_MIGRATION.version ? V22_TABLES : writable!.user_version>=20 ? V20_TABLES : writable!.user_version >= PREPAYMENT_MIGRATION.version ? V19_TABLES :
      writable!.user_version >= CUSTOMER_MIGRATION.version ? V18_TABLES :
      writable!.user_version >= ARRIVAL_MIGRATION.version ? V16_TABLES : BASE_TABLES;
    if (replaceTables === BASE_TABLES && MANAGEMENT_TABLES.some(table => data[table].length)) failBackup('請更新 App 後再還原。');
    for (const table of [...replaceTables].reverse()) await db.exec(`DELETE FROM ${table}`);
    for (const table of replaceTables) for (const row of data[table]) {
      const columns = Object.keys(row); if (columns.some(c => !/^[a-z_][a-z0-9_]*$/.test(c))) failBackup('備份欄位名稱無效。');
      await db.run(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`, columns.map(c => row[c]));
    }
    for (const t of triggers) await db.exec(t.sql);
    if (append) await appendFinancialLedger(db, append);
    await readBackupData(db, sha256); await afterRows?.();
    await db.exec('COMMIT');
  } catch (error) {
    try { await db.exec('ROLLBACK'); }
    catch {
      const committed = await db.first<{ media_generation:string }>('SELECT media_generation FROM backup_state WHERE id=1');
      if (committed?.media_generation === generation) { await readBackupData(db, sha256); return; }
    }
    throw error;
  }
}
