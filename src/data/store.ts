import { verifiedReadyOrders } from './readyOrders.ts';
import { planBatchArrival, type BatchArrivalPlan, type ProcurementLine, type ProcurementSource } from '../domain/procurement.ts';
import { canNotifyArrival, type ArrivalNotice } from '../domain/arrivalNotice.ts';
import { canNotifyShipment } from '../domain/shippingNotice.ts';
import type { ShippingNotice } from '../domain/shippingNotice.ts';
import { BATCH_MIGRATION, ORDER_BATCH_MIGRATION, batchStatus, unavailableBatch, batchRef, type BatchRef, batchConflict, validateBatch, type Batch, type BatchAction, type BatchInput } from './batches.ts';
import { hongKongDay } from '../domain/businessDates.ts';
import { LOGISTICS_MIGRATION, emptyLogistics, validLogistics, hasLogistics } from './logistics.ts';
import type { LogisticsFields } from './logistics.ts';
import type { BusinessRange } from '../domain/businessDates.ts';
import { COST_MIGRATION, batchBusiness, overview, readCosts, writeCosts } from './costs.ts';
import type { CostInput } from './costs.ts';
import { CREDIT_MIGRATION, creditError, postCredit, readCredit, repairPreviewCreditSchema } from './orderCredit.ts';
import type { Credit } from './orderCredit.ts';
import { PREPAYMENT_MIGRATION, postEntry, readAccounts } from './prepayments.ts';
import type { Posting } from './prepayments.ts';
import { CUSTOMER_MIGRATION, validateCustomer } from './customers.ts';
import type { Customer, CustomerInput } from './customers.ts';
import { validOrderHistory, eligibleCancellation, REMOVAL_MIGRATION, visibleOrder } from './cancelledOrders.ts';
import { ARRIVAL_MIGRATION } from './arrivalMigration.ts';
import { currencyOrderToInput, currencyOrderInput, assertHkdRecord, assertLegacyCurrency, assertPaymentCurrency, currencyContext, currencyError, currencyUnavailable, captureCurrencyInput, captureCurrencyDraft, evaluateCurrencyOrder, pristineCurrencyDraft, untouchedDraft, supportedCurrency, resetDraftCurrency, paymentSupportsCurrency } from '../domain/currencyOrder.ts';
import type { CurrencyOrderInput, CurrencyDraftEnvelope, CurrencyDraft, CurrencyOrderDetail, CurrencyHomeData } from '../domain/currencyOrder.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { moneyFromMinor } from '../domain/staged/money.ts';
import { buildConfirmation } from '../domain/confirmation.ts';
import type { ConfirmationOptions } from '../domain/confirmation.ts';
import { isNoticeLocale } from '../domain/noticeCopy.ts';
import { itemLabel } from '../domain/variant.ts';
import { VARIANT_MIGRATION, MIGRATIONS, MULTI_DRAFT_MIGRATION, SCHEMA_VERSION } from './migrations.ts';
import { CNY_MIGRATION } from './cnyMigration.ts';
import { FINANCIAL_LOCK_MIGRATION } from './financialLockMigration.ts';
import { arrivalItems, arrivalStatuses, conflict, hasManagement, initializeItems, insertLine, reconcileItems, settings, validInternalNote } from './orderManagement.ts';
import type { ArrivalItem, ArrivalStatus, ArrivalTarget, ArrivalSummary, EditConfirmation } from './orderManagement.ts';
import { assertOrderEvidence, recordFinancialEvidence } from './financialLockLedger.ts';
import { normalizeProduct, normalizeCurrencyProduct, appendCurrencyCatalogProduct } from '../domain/catalog.ts';
import type { CatalogProduct, ProductInput } from '../domain/catalog.ts';
import { DomainError, blankInput, countChars, canSetNoticePreferences, editable, evaluate, financialProtectionMessage, financialState, transition } from '../domain/model.ts';
import { freeEntitlements } from '../domain/pro.ts';
import type { EntitlementAccess } from '../domain/pro.ts';
import { freeOrderPermission } from '../domain/quota.ts';
import { monthlyQuota } from './monthlyQuota.ts';
import type { Action, Filter, FormItem, History, HomeData, Order, OrderInput, OrderItem, Shop } from '../domain/model.ts';
import { hasOptionalPayee, isQrPaymentKind, isPaymentKind, normalizePayment, paymentStatus, snapshotOf } from '../domain/payment.ts';
import type { QrPaymentKind, PaymentAsset, PaymentChoice, PaymentInput, PaymentKind, PaymentMethod, PaymentSettings, PaymentSnapshot, QrState } from '../domain/payment.ts';
import { buildNotice, defaultNoticePreferences, isLinkNotice, noticeSourceKey, noticeFileLocale, noticeFileBranding, NOTICE_TEMPLATES } from '../domain/notice.ts';
import type { NoticeContext, NoticeFileRecord, NoticePreferences } from '../domain/notice.ts';
import { noticeFailure, NoticeStageError } from '../domain/noticeDiagnostics.ts';
import type { NoticeStage } from '../domain/noticeDiagnostics.ts';
import { noticeSchemaDiagnostic } from './noticeCompatibility.ts';
import { isPaypalSource, buildCurrencyPaymentLinkConfirmation, validatePaymentLinkMethod, validateCurrencyPaymentLinkSnapshot } from '../domain/paymentLink.ts';
import type { PaymentLinkMethod, PaymentLinkSnapshotV2, PaymentLinkBindingInput, StagedPaymentSnapshot } from '../domain/paymentLink.ts';
import { validatePaymentUrl, validateCurrentPaymentUrl } from '../domain/paymentLinkUrl.ts';
import { buildPaymentMessage } from '../domain/paymentMessage.ts';
import type { PaymentCopyKind } from '../domain/paymentMessage.ts';
import { copyOrderWriteInput, linkError, samePaymentLinkSelection, unavailablePaymentLinkRuntime, validateLinkDraft } from './paymentLinkData.ts';
import type { DataDraft, LinkCommitOptions, LinkDraftInput, LinkReviewTarget, OrderWriteInput, PaymentLinkRuntime, StoredOrderDetail } from './paymentLinkData.ts';

type CreateOptions = LinkCommitOptions & {batch?:BatchRef|null;customerId?:string|null;credit?:Credit};
type OrderEditOptions = LinkCommitOptions & { arrivalConfirmation?: EditConfirmation };
type Binding = string | number | null;
export interface DatabasePort {
  sha256?: PaymentLinkRuntime['sha256'];
  exec(sql: string): Promise<void>;
  run(sql: string, params?: Binding[]): Promise<{ changes: number }>;
  first<T>(sql: string, params?: Binding[]): Promise<T | null>;
  all<T>(sql: string, params?: Binding[]): Promise<T[]>;
}
interface State { active_shop_id: string; created_count: number; order_number_seq: number }
interface DraftRow { shop_id: string; request_id: string; edit_seq: number; payload: string; is_active: number }
interface PaymentRow { id: string; shop_id: string; kind: PaymentKind; payload: string; revision: number; updated_at: string }
interface AssetRow { id: string; shop_id: string; kind: QrPaymentKind; relative_path: string; mime: PaymentAsset['mime']; byte_count: number; sha256: string; width: number; height: number }
interface LinkMethodRow { id: string; shop_id: string; kind: 'payment_link'; payload: string; revision: number; updated_at: string }
interface LinkReview { target: LinkReviewTarget; key: string; editSeq: number | null; sourceHash: string; expires: number; token: string | null }

export class OrderStore {
  private paused = false;
  private retired = false;
  retire() { this.retired = true; this.linkReviews.clear(); }
  private linkReviews = new Map<string, LinkReview>();
  private linkRuntime: PaymentLinkRuntime;
  private tail: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private db: DatabasePort;
  private newId: () => string;
  private now: () => string;
  private entitlements: EntitlementAccess;
  private verifyAsset: (asset: PaymentAsset) => Promise<QrState>;
  constructor(db: DatabasePort, newId: () => string, now: () => string = () => new Date().toISOString(), verifyAsset: (asset: PaymentAsset) => Promise<QrState> = async () => 'missing', entitlements: EntitlementAccess = freeEntitlements, linkRuntime: PaymentLinkRuntime = unavailablePaymentLinkRuntime) {
    this.db = db; this.newId = newId; this.now = now;
    this.verifyAsset = verifyAsset; this.entitlements = entitlements;
    this.linkRuntime = linkRuntime;
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private emit() { this.listeners.forEach((listener) => listener()); }
  // This private connection is never exposed: ALL reads and writes enter this queue.
  // No asynchronous query can accidentally enter another operation's transaction.
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    if (this.paused || this.retired) return Promise.reject(new DomainError('maintenance', '正在備份或還原，請稍候再操作。'));
    const result = this.tail.then(work);
    this.tail = result.catch(() => undefined);
    return result;
  }
  // Preview is a queued read. It must not invalidate payment confirmations
  // or notify listeners when the user only inspects or cancels a backup.
  readRestoreSnapshot<T>(read: (db: Pick<DatabasePort,'first'|'all'|'sha256'>) => Promise<T>) {
    return this.enqueue(() => read(this.db));
  }
  // Stop new work synchronously, then drain ALL prior reads/writes. The
  // callback owns this connection until it finishes; no nested store calls.
  async maintenance<T>(work: (db: DatabasePort) => Promise<T>): Promise<T> {
    if (this.paused || this.retired) throw new DomainError('maintenance', '資料操作正在進行，請稍候。');
    this.paused = true;
    this.linkReviews.clear();
    try { await this.tail; this.linkReviews.clear(); return await work(this.db); }
    finally { this.paused = false; this.emit(); }
  }
  private async atomic<T>(work: () => Promise<T>): Promise<T> {
    await this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await work();
      await this.db.exec('COMMIT');
      return result;
    } catch (error) {
      await this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private async state() {
    const state = await this.db.first<State>('SELECT * FROM app_state WHERE id=1');
    if (!state) throw new DomainError('data', '本機檔案設定不完整，未清除任何資料。');
    return state;
  }
  initializeForApp() {
    return this.initialize({ trackNewShop: true });
  }
  async initialize(options: { activateQuota?: boolean; trackNewShop?: boolean } = {}) {
    return this.enqueue(async () => {
      await this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
      let version = 0;
      let newShopId: string | undefined;
      let applyingNoticeMigration = false;
      await this.atomic(async () => {
        // Read after acquiring the write lock so another connection cannot
        // finish a migration between our version check and migration loop.
        version = (await this.db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
        if (version > SCHEMA_VERSION) throw new DomainError('version', '此資料由較新版本建立，請更新 App；不會重建或刪除資料。');
        for (const migration of MIGRATIONS) if (migration.version > version && migration.version < CNY_MIGRATION.version) {
          applyingNoticeMigration = migration.version >= 3 && migration.version <= 5;
          if (migration.prepare) await migration.prepare(this.db);
          if (migration.sql.trim()) await this.db.exec(migration.sql);
          await this.db.exec(`PRAGMA user_version=${migration.version}`);
        }
        if (!await this.db.first('SELECT id FROM app_state WHERE id=1')) {
          if (version !== 0) throw new DomainError('data', '既有本機檔案設定缺失；不會重設店舖或免費額度。');
          const shopId = this.newId();
          newShopId = shopId;
          await this.db.run('INSERT INTO shops(id,name,description,updated_at) VALUES(?,?,?,?)', [shopId, '', '', this.now()]);
          await this.db.run('INSERT INTO app_state(id,profile_id,active_shop_id) VALUES(1,?,?)', [this.newId(), shopId]);
        }
      }).catch(async (cause: unknown) => {
        if (!applyingNoticeMigration) throw cause;
        const schema = await noticeSchemaDiagnostic(this.db).catch(() => undefined);
        throw noticeFailure(cause instanceof DomainError && cause.code === 'notice_schema' ? 'schema-check' : 'migration', null, cause, schema);
      });
      if (version < CNY_MIGRATION.version) await CNY_MIGRATION.prepare(this.db);
      await this.atomic(async () => {
        let activeVersion = (await this.db.first<{ user_version: number }>('PRAGMA user_version'))!.user_version;
        if (activeVersion === CNY_MIGRATION.version) {
          await FINANCIAL_LOCK_MIGRATION.prepare(this.db);
          activeVersion = FINANCIAL_LOCK_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${activeVersion}`);
        }
        if (activeVersion === FINANCIAL_LOCK_MIGRATION.version) {
          await this.db.exec(ARRIVAL_MIGRATION.sql);
          activeVersion = ARRIVAL_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${activeVersion}`);
        }
        if (activeVersion === ARRIVAL_MIGRATION.version) {
          await this.db.exec(REMOVAL_MIGRATION.sql);
          activeVersion = REMOVAL_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${activeVersion}`);
        }
        if (activeVersion === REMOVAL_MIGRATION.version) {
          await this.db.exec(CUSTOMER_MIGRATION.sql);
          activeVersion=CUSTOMER_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${activeVersion}`);
        }
        if (activeVersion === CUSTOMER_MIGRATION.version) {
          await this.db.exec(PREPAYMENT_MIGRATION.sql);
          activeVersion=PREPAYMENT_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${activeVersion}`);
        }
        if(activeVersion===CREDIT_MIGRATION.version) await repairPreviewCreditSchema(this.db);
        if(activeVersion===PREPAYMENT_MIGRATION.version) {
          await this.db.exec(CREDIT_MIGRATION.sql);
          activeVersion=CREDIT_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${CREDIT_MIGRATION.version}`);
        }
        if(activeVersion===CREDIT_MIGRATION.version) {
          await this.db.exec(COST_MIGRATION.sql);
          activeVersion=COST_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${COST_MIGRATION.version}`);
        }
        if(activeVersion===COST_MIGRATION.version) {
          await this.db.exec(MULTI_DRAFT_MIGRATION.sql);
          activeVersion=MULTI_DRAFT_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${MULTI_DRAFT_MIGRATION.version}`);
        }
        if(activeVersion===MULTI_DRAFT_MIGRATION.version) {
          await this.db.exec(LOGISTICS_MIGRATION.sql);
          activeVersion=LOGISTICS_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${LOGISTICS_MIGRATION.version}`);
        }
        if(activeVersion===LOGISTICS_MIGRATION.version) {
          await this.db.exec(VARIANT_MIGRATION.sql);
          activeVersion=VARIANT_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${VARIANT_MIGRATION.version}`);
        }
        if(activeVersion===VARIANT_MIGRATION.version) {
          await this.db.exec(BATCH_MIGRATION.sql);
          activeVersion=BATCH_MIGRATION.version;
          await this.db.exec(`PRAGMA user_version=${BATCH_MIGRATION.version}`);
        }
        if(activeVersion===BATCH_MIGRATION.version){
          await this.db.exec(ORDER_BATCH_MIGRATION.sql);
          await this.db.exec(`PRAGMA user_version=${ORDER_BATCH_MIGRATION.version}`);
        }
        // Seed only the shop created by this initialization. A missing preference
        // in an existing database or legacy backup still means tracking was off.
        if (newShopId && options.trackNewShop) {
          await this.db.run(`INSERT INTO shop_arrival_settings(shop_id,enabled,revision,updated_at)
            VALUES(?,1,1,?) ON CONFLICT(shop_id) DO NOTHING`, [newShopId, this.now()]);
        }
        if (options.activateQuota !== false) await monthlyQuota(this.db, this.now());
      });
    });
  }
  private async ownedCustomer(id:string,shop:string) {
    const row=await this.db.first<Customer>('SELECT * FROM customers WHERE id=? AND shop_id=?',[id,shop]);
    if (!row) throw new DomainError('missing','找不到此客戶，請重新選擇。');
    return row;
  }
  async listCustomers(search='') {
    return this.enqueue(async()=>{
      const shop=(await this.state()).active_shop_id;
      const term=search.trim().toLowerCase();
      const rows=await this.db.all<Customer>('SELECT * FROM customers WHERE shop_id=? ORDER BY name COLLATE NOCASE,id',[shop]);
      return term ? rows.filter(row=>[row.name,row.contact,row.note].some(text=>text.toLowerCase().includes(term))) : rows;
    });
  }
  async customerSummaries() {
    return this.enqueue(async()=>{
      const shop=(await this.state()).active_shop_id;
      const counts=await this.db.all<{customer_id:string;count:number}>(`SELECT c.customer_id, COUNT(*) AS count
        FROM order_customers c JOIN orders ON orders.id=c.order_id AND orders.shop_id=c.shop_id
        WHERE c.shop_id=? AND ${visibleOrder('orders.id')} GROUP BY c.customer_id`,[shop]);
      type Balance={customer_id:string;currency:CurrencyCode;balance:number};
      const balances=await this.db.all<Balance>(`SELECT customer_id,currency,balance FROM prepayment_accounts
        WHERE shop_id=? AND balance>0 ORDER BY currency`,[shop]);
      const results=new Map<string,{count:number;balances:Balance[]}>();
      for(const row of counts) results.set(row.customer_id,{count:row.count,balances:[]});
      for(const row of balances) {
        const summary=results.get(row.customer_id)??{count:0,balances:[]};
        summary.balances.push(row);
        results.set(row.customer_id,summary);
      }
      return results;
    });
  }
  async getCustomer(id:string) {
    return this.enqueue(async()=>{
      const shop=(await this.state()).active_shop_id;
      const customer=await this.ownedCustomer(id,shop);
      const orders=await this.db.all<CurrencyHomeData['orders'][number]>(`SELECT orders.* FROM order_customers c
        JOIN orders ON orders.id=c.order_id AND orders.shop_id=c.shop_id
        WHERE c.shop_id=? AND c.customer_id=? AND ${visibleOrder('orders.id')}
        ORDER BY orders.created_at DESC,orders.order_number DESC`,[shop,id]);
      orders.forEach(row=>currencyContext(row));
      const unpaid=orders.filter(o=>o.order_status==='active' && o.payment_status==='unpaid').length;
      const pending=orders.filter(o=>o.order_status==='active' && o.payment_status==='paid' && o.fulfillment_status==='pending').length;
      const canDelete=!orders.length && !(await this.customerInUse(id,shop));
      return {customer,orders,unpaid,pending,canDelete};
    });
  }
  async saveCustomer(input:Pick<CustomerInput,'name'> & Partial<CustomerInput>, existing?:Pick<Customer,'id'|'revision'>) {
    const name=typeof input.name==='string' ? input.name.trim() : '';
    const contact=typeof input.contact==='string' ? input.contact.trim() : input.contact??'';
    const note=input.note??'';
    validateCustomer({name,contact,note});
    const prior=existing && {...existing};
    return this.manage(async()=>{
      const shop=(await this.state()).active_shop_id,now=this.now(),id=prior ? prior.id : this.newId();
      if (prior) {
        const result=await this.db.run(`UPDATE customers SET name=?,contact=?,note=?,updated_at=?,revision=revision+1
          WHERE shop_id=? AND id=? AND revision=?`,[name,contact,note,now,shop,id,prior.revision]);
        if (result.changes!==1) conflict();
      } else {
        await this.db.run('INSERT INTO customers(id,shop_id,name,contact,note,revision,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)',
          [id,shop,name,contact,note,now,now]);
      }
      return this.ownedCustomer(id,shop);
    });
  }
  async getPrepayments(customerId:string) {
    return this.enqueue(()=>this.atomic(async()=>{
      const shop=(await this.state()).active_shop_id;
      const customer=await this.ownedCustomer(customerId,shop);
      return {customer,accounts:await readAccounts(this.db,shop,customerId)};
    }));
  }
  async recordPrepayment(value:Posting) {
    const input={...value};
    return this.manage(async()=>{
      const shop=(await this.state()).active_shop_id;
      const customer=await this.ownedCustomer(input.customerId,shop);
      if(input.shopId!==shop || input.customerRevision!==customer.revision) conflict();
      return postEntry(this.db,shop,input,this.now());
    });
  }
  private async customerInUse(id:string,shop:string) {
    if (await this.db.first(`SELECT 1 FROM drafts WHERE shop_id=? AND is_active=1
      AND json_extract(payload,'$.customerId')=? LIMIT 1`,[shop,id])) return true;
    if (await this.db.first('SELECT 1 FROM prepayment_accounts WHERE shop_id=? AND customer_id=? LIMIT 1',[shop,id])) return true;
    // Removed orders still own their historical links.
    return !!await this.db.first('SELECT 1 FROM order_customers WHERE shop_id=? AND customer_id=? LIMIT 1',[shop,id]);
  }
  async deleteCustomer(id:string,revision:number) {
    return this.manage(async()=>{
      const shop=(await this.state()).active_shop_id;
      const customer=await this.ownedCustomer(id,shop);
      if (customer.revision!==revision) conflict();
      if (await this.customerInUse(id,shop))
        throw new DomainError('locked','客戶仍有草稿、歷史訂單或預付款紀錄，無法刪除。');
      await this.db.run('DELETE FROM customers WHERE shop_id=? AND id=?',[shop,id]);
    });
  }
  async listProducts(search = ''): Promise<CatalogProduct[]> {
    return this.enqueue(async () => {
      const state = await this.state();
      return (await this.db.all<CatalogProduct>('SELECT * FROM catalog_products WHERE shop_id=? AND instr(lower(name),lower(?))>0 ORDER BY name COLLATE NOCASE,id', [state.active_shop_id,search.trim()])).filter(p => !p.currency || p.currency==='HKD');
    });
  }
  async getProduct(id: string, expectedRevision?: number): Promise<CatalogProduct> {
    return this.enqueue(async () => {
      const state = await this.state();
      const product = await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[id,state.active_shop_id]);
      if (!product) throw new DomainError('product_missing','這件常用商品已移除，請重新選擇。');
      if (expectedRevision !== undefined && product.revision !== expectedRevision) throw new DomainError('conflict','商品已更新，請核對最新名稱及單價後重新選擇。');
      assertHkdRecord(product);
      return product;
    });
  }
  async saveProduct(input: ProductInput, existing?: { id:string; revision:number }, allowDuplicate = false): Promise<string> {
    assertLegacyCurrency(input);
    const value = normalizeProduct(input);
    const id = await this.enqueue(() => this.atomic(async () => {
      const state = await this.state();
      const old = existing ? await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[existing.id,state.active_shop_id]) : null;
      if (existing && (!old || old.revision !== existing.revision)) throw new DomainError('conflict','商品已更新或移除，請重新開啟。你的輸入仍保留。');
      if (old) assertHkdRecord(old);
      const duplicate = await this.db.first('SELECT id FROM catalog_products WHERE shop_id=? AND lower(name)=lower(?) AND id!=?',[state.active_shop_id,value.name,existing?.id ?? '']);
      if (duplicate && !allowDuplicate) throw new DomainError('product_duplicate','已有同名常用商品；你可以保留另一件，不會覆蓋原商品。');
      const now = this.now(), productId = old?.id ?? this.newId();
      if (old) await this.db.run('UPDATE catalog_products SET name=?,unit_price_cents=?,revision=revision+1,updated_at=? WHERE id=? AND shop_id=?',[value.name,value.cents,now,old.id,state.active_shop_id]);
      else await this.db.run('INSERT INTO catalog_products(id,shop_id,name,unit_price_cents,revision,created_at,updated_at) VALUES(?,?,?,?,1,?,?)',[productId,state.active_shop_id,value.name,value.cents,now,now]);
      return productId;
    }));
    this.emit(); return id;
  }
  async deleteProduct(id:string, expectedRevision:number) {
    return this.deleteProductCore(id,expectedRevision,false);
  }
  async deleteCurrencyProduct(id:string, expectedRevision:number) {
    return this.deleteProductCore(id,expectedRevision,true);
  }
  private async deleteProductCore(id:string, expectedRevision:number, multi:boolean) {
    await this.enqueue(async () => {
      const state = await this.state();
      const product=await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[id,state.active_shop_id]);
      if(product && !multi) assertHkdRecord(product);
      const result = await this.db.run('DELETE FROM catalog_products WHERE id=? AND shop_id=? AND revision=?',[id,state.active_shop_id,expectedRevision]);
      if (!result.changes) throw new DomainError('conflict','商品已更新或移除，請重新開啟後再操作。');
    });
    this.emit();
  }
  private async openBatch(shop:string,ref:BatchRef,now:string) {
    const row=await this.db.first<Batch>('SELECT * FROM purchase_batches WHERE shop_id=? AND id=?',[shop,ref.id]);
    if(!row || row.revision!==ref.revision || batchStatus(row,hongKongDay(new Date(now)))!=='open') unavailableBatch();
  }
  async batchProcurement(id:string):Promise<ProcurementSource> {
    return this.enqueue(()=>this.readProcurement(id));
  }
  private async readProcurement(id:string):Promise<ProcurementSource> {
    const shop=(await this.state()).active_shop_id;
    const batch=await this.db.first<Batch>('SELECT * FROM purchase_batches WHERE shop_id=? AND id=?',[shop,id]);
    if(!batch)batchConflict();
    const config=await settings(this.db,shop);
    const lines=await this.db.all<ProcurementLine>(`SELECT orders.id AS orderId,orders.order_number AS number,
      orders.buyer_identifier AS buyer,orders.payment_status AS payment,
      orders.revision AS orderRevision,b.revision AS linkRevision,i.id AS itemId,a.revision AS arrivalRevision,
      i.name_snapshot AS name,i.variant_snapshot AS variant,i.quantity,a.status
      FROM order_batches b
      JOIN orders ON orders.id=b.order_id AND orders.shop_id=b.shop_id
      JOIN order_items i ON i.order_id=orders.id AND i.shop_id=orders.shop_id
      LEFT JOIN order_item_arrivals a ON a.item_id=i.id AND a.order_id=i.order_id AND a.shop_id=i.shop_id
      WHERE b.shop_id=? AND b.batch_id=? AND ${visibleOrder('orders.id')}
        AND orders.order_status='active' AND orders.fulfillment_status='pending'
        AND orders.payment_status IN ('paid','unpaid')
      ORDER BY i.name_snapshot,i.variant_snapshot,orders.order_number,i.position`,[shop,id]);
    return {batchId:id,shopId:shop,batchRevision:batch.revision,archived:!!batch.archived,
      settingsRevision:config.revision,name:batch.name,tracking:config.enabled,lines};
  }
  async markBatchArrival(plan:BatchArrivalPlan,status:'arrived'|'out_of_stock') {
    const expected={...plan,lines:plan.lines.map(line=>({...line}))};
    return this.manage(async()=>{
      if((status!=='arrived' && status!=='out_of_stock') || (status==='out_of_stock' && expected.key===null) ||
        typeof expected.paidOnly!=='boolean' || typeof expected.search!=='string') conflict();
      const source=await this.readProcurement(expected.batchId);
      if(!source.tracking || source.archived) throw new DomainError('locked','此批次目前不可修改到貨資料。');
      const live=planBatchArrival(source,expected,expected.key);
      if(live.shopId!==expected.shopId || live.settingsRevision!==expected.settingsRevision ||
        live.batchRevision!==expected.batchRevision || !live.lines.length || live.lines.length!==expected.lines.length ||
        live.quantity!==expected.quantity || live.orderCount!==expected.orderCount ||
        live.productCount!==expected.productCount || live.unpaidCount!==expected.unpaidCount ||
        live.lines.some((line,index)=>!line.arrivalRevision || (Object.keys(line) as (keyof ProcurementLine)[])
          .some(key=>line[key]!==expected.lines[index]?.[key]))) conflict();

      const checked=new Set<string>();
      for(const line of live.lines){
        if(checked.has(line.orderId))continue;
        await this.arrivalOrder({orderId:line.orderId,orderRevision:line.orderRevision,settingsRevision:live.settingsRevision});
        checked.add(line.orderId);
      }
      const now=this.now();
      for(const line of live.lines){
        const result=await this.db.run(`UPDATE order_item_arrivals SET status=?,revision=revision+1,updated_at=?
          WHERE order_id=? AND shop_id=? AND item_id=? AND revision=? AND status='pending'`,
          [status,now,line.orderId,live.shopId,line.itemId,line.arrivalRevision]);
        if(result.changes!==1)conflict();
      }
    });
  }
  async batchOrders(id:string) {
    return this.enqueue(async()=>{
      const shop=(await this.state()).active_shop_id;
      const rows=await this.db.all<CurrencyHomeData['orders'][number]>(`SELECT orders.* FROM order_batches b
        JOIN orders ON orders.id=b.order_id AND orders.shop_id=b.shop_id
        WHERE b.shop_id=? AND b.batch_id=? AND ${visibleOrder('orders.id')}
        ORDER BY orders.created_at DESC,orders.order_number DESC`,[shop,id]);
      rows.forEach(row=>currencyContext(row));
      return rows;
    });
  }
  private async batchLink(id:string,shop:string){
    return this.db.first<{batch_id:string|null;revision:number}>('SELECT batch_id,revision FROM order_batches WHERE order_id=? AND shop_id=?',[id,shop]);
  }
  async orderBatch(id:string){
    return this.enqueue(async()=>{
      const order=await this.ownedOrder(id);
      const link=await this.batchLink(id,order.shop_id);
      const batch=link?.batch_id ? await this.db.first<Batch>('SELECT * FROM purchase_batches WHERE id=? AND shop_id=?',[link.batch_id,order.shop_id]):null;
      if(link?.batch_id && !batch)batchConflict();
      return {batch,revision:link?.revision??0};
    });
  }
  async assignBatch(id:string,orderRevision:number,linkRevision:number,from:BatchRef|null,to:BatchRef|null){
    const source=from && batchRef(from),target=to && batchRef(to);
    return this.manage(async()=>{
      const order=await this.managementOrder(id,orderRevision);
      if(order.payment_status==='refunded'||order.fulfillment_status!=='pending'||
        await this.orderFinancialState(order)==='inconsistent') conflict();
      const link=await this.batchLink(id,order.shop_id);
      if((link?.revision??0)!==linkRevision || (link?.batch_id??null)!==(source?.id??null) ||
        source?.id===target?.id || linkRevision>=Number.MAX_SAFE_INTEGER) batchConflict();
      const now=this.now();
      if(source)await this.openBatch(order.shop_id,source,now);
      if(target)await this.openBatch(order.shop_id,target,now);
      const result=await this.db.run(`INSERT INTO order_batches(order_id,shop_id,batch_id,revision) VALUES(?,?,?,1)
        ON CONFLICT(order_id) DO UPDATE SET batch_id=excluded.batch_id,revision=order_batches.revision+1
        WHERE order_batches.shop_id=excluded.shop_id AND order_batches.revision=?`,[id,order.shop_id,target?.id??null,linkRevision]);
      if(result.changes!==1)batchConflict();
    });
  }
  async listBatches() {
    return this.enqueue(async()=>{
      const shopId=(await this.state()).active_shop_id;
      const rows=await this.db.all<Batch>('SELECT * FROM purchase_batches WHERE shop_id=? ORDER BY updated_at DESC,id',[shopId]);
      return {shopId,rows};
    });
  }
  private async ownedBatch(id:string,shopId:string,revision:number) {
    const row=await this.db.first<Batch>('SELECT * FROM purchase_batches WHERE id=? AND shop_id=?',[id,shopId]);
    if(!row || row.revision!==revision || revision>=Number.MAX_SAFE_INTEGER) batchConflict();
    return row;
  }
  async saveBatch(shopId:string,input:BatchInput,existing?:Pick<Batch,'id'|'revision'>) {
    const data={...input,name:typeof input.name==='string'?input.name.trim():''};
    validateBatch(data);
    const target=existing && {...existing};
    return this.manage(async()=>{
      if(shopId!==(await this.state()).active_shop_id)batchConflict();
      const id=target?target.id:this.newId(),now=this.now();
      if(target){
        const old=await this.ownedBatch(id,shopId,target.revision);
        if(old.archived)batchConflict();
        const result=await this.db.run(`UPDATE purchase_batches SET name=?,cutoff=?,expected_arrival=?,updated_at=?,revision=revision+1
          WHERE id=? AND shop_id=? AND revision=?`,[data.name,data.cutoff,data.expected_arrival,now,id,shopId,target.revision]);
        if(result.changes!==1)batchConflict();
      } else {
        await this.db.run(`INSERT INTO purchase_batches(id,shop_id,name,cutoff,expected_arrival,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?)`,[id,shopId,data.name,data.cutoff,data.expected_arrival,now,now]);
      }
      return id;
    });
  }
  async changeBatch(id:string,revision:number,action:BatchAction) {
    return this.manage(async()=>{
      const shopId=(await this.state()).active_shop_id;
      const row=await this.ownedBatch(id,shopId,revision),now=this.now();
      let {closed,archived}=row;
      if(action==='archive' && !archived)archived=1;
      else if(action==='restore' && archived)archived=0;
      else if(!archived && (action==='close'||action==='reopen')){
        if(row.cutoff && row.cutoff<hongKongDay(new Date(now)))
          throw new DomainError('validation','截單日期已過，請先更改或清除日期。');
        if((action==='close')===!!closed)batchConflict();
        closed=action==='close'?1:0;
      } else batchConflict();
      const result=await this.db.run(`UPDATE purchase_batches SET closed=?,archived=?,updated_at=?,revision=revision+1
        WHERE shop_id=? AND id=? AND revision=?`,[closed,archived,now,shopId,id,revision]);
      if(result.changes!==1)batchConflict();
    });
  }
  async getShop() {
    return this.enqueue(async () => {
      const state = await this.state();
      return (await this.db.first<Shop>('SELECT * FROM shops WHERE id=?', [state.active_shop_id]))!;
    });
  }
  async getShopCurrency() {
    return this.enqueue(async()=>{
      const state=await this.state();
      const row=await this.db.first<{id:string;default_currency:string;currency_revision:number}>('SELECT id,default_currency,currency_revision FROM shops WHERE id=?',[state.active_shop_id]);
      if(!row) throw currencyError();
      return {shopId:row.id,currency:supportedCurrency(row.default_currency),revision:row.currency_revision};
    });
  }
  async saveShopCurrency(shopId:string, expectedRevision:number, currency:CurrencyCode) {
    currency=supportedCurrency(currency);
    return this.enqueue(()=>this.atomic(async()=>{
      const state=await this.state();
      if(state.active_shop_id!==shopId || !Number.isSafeInteger(expectedRevision) || expectedRevision<1) throw currencyError();
      const result=await this.db.run('UPDATE shops SET default_currency=?,currency_revision=currency_revision+1,updated_at=? WHERE id=? AND currency_revision=?',[currency,this.now(),shopId,expectedRevision]);
      if(!result.changes) throw currencyError();
      this.emit(); return {shopId,currency,revision:expectedRevision+1};
    }));
  }
  async listCurrencyProducts(currency:CurrencyCode|'all', search=''):Promise<(CatalogProduct & {currency:CurrencyCode})[]> {
    if(currency!=='all') currency=supportedCurrency(currency);
    return this.enqueue(async()=>{
      const state=await this.state();
      const rows=await this.db.all<CatalogProduct>("SELECT * FROM catalog_products WHERE shop_id=? AND (?='all' OR currency=?) AND instr(lower(name||' '||variant),lower(?))>0 ORDER BY name COLLATE NOCASE,variant COLLATE NOCASE,id",[state.active_shop_id,currency,currency,search.trim()]);
      return rows.map(product=>({...product,currency:supportedCurrency(product.currency)}));
    });
  }
  async getCurrencyProduct(id:string, expectedRevision?:number):Promise<CatalogProduct & {currency:CurrencyCode}> {
    return this.enqueue(async()=>{
      const state=await this.state();
      const product=await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[id,state.active_shop_id]);
      if(!product || (expectedRevision!==undefined && product.revision!==expectedRevision)) throw currencyError();
      return {...product,currency:supportedCurrency(product.currency)};
    });
  }
  async saveCurrencyProduct(value:{version:1;currency:CurrencyCode;minorUnitDigits:0|2;name:string;variant?:string;price:string}, existing?:{id:string;revision:number},allowDuplicate=false) {
    const captured={...value};
    const currency=supportedCurrency(captured.currency);
    if(captured.version!==1 || moneyFromMinor(currency,0).minorUnitDigits!==captured.minorUnitDigits) throw currencyError();
    const {name,variant='',cents:minor}=normalizeCurrencyProduct(captured);
    return this.enqueue(()=>this.atomic(async()=>{
      const state=await this.state(),old=existing?await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[existing.id,state.active_shop_id]):null;
      if(existing && (!old || old.revision!==existing.revision)) throw new DomainError('conflict','商品已更新或移除，請重新開啟。你的輸入仍保留。');
      if(old && old.currency!==currency) throw new DomainError('product_currency','已儲存商品的貨幣固定，請新增另一件商品。');
      if(!allowDuplicate) {
        const sameName=await this.db.all<CatalogProduct>('SELECT * FROM catalog_products WHERE shop_id=? AND currency=? AND lower(name)=lower(?) AND id!=?',[state.active_shop_id,currency,name,existing?.id??'']);
        if(sameName.some(row=>(row.variant??'').toLowerCase()===variant.toLowerCase()))
          throw new DomainError('product_duplicate','已有同名常用商品；你可以保留另一件，不會覆蓋原商品。');
      }
      const id=old?.id??this.newId(),now=this.now();
      if(old) await this.db.run('UPDATE catalog_products SET name=?,unit_price_cents=?,currency=?,revision=revision+1,updated_at=? WHERE id=? AND shop_id=?',[name,minor,currency,now,id,state.active_shop_id]);
      else await this.db.run('INSERT INTO catalog_products(id,shop_id,name,unit_price_cents,currency,revision,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?)',[id,state.active_shop_id,name,minor,currency,now,now]);
      if((old?.variant??'')!==variant) await this.db.run('UPDATE catalog_products SET variant=? WHERE id=? AND shop_id=?',[variant,id,state.active_shop_id]);
      this.emit();return id;
    }));
  }
  private currencyDraftRow(row:DraftRow):CurrencyDraft {
    const raw=JSON.parse(row.payload);
    let envelope:CurrencyDraftEnvelope;
    if(raw.version===3) envelope=captureCurrencyDraft(raw,row.shop_id);
    else {
      if(![1,2].includes(raw.version)) throw currencyError();
      assertLegacyCurrency(raw.input);
      const input=raw.version===2?validateLinkDraft(raw.input,row.shop_id):raw.input;
      envelope=captureCurrencyDraft({version:3,currency:'HKD',minorUnitDigits:2,input},row.shop_id);
    }
    return {...envelope,requestId:row.request_id,shopId:row.shop_id,editSeq:row.edit_seq};
  }
  async listDrafts() {
    return this.enqueue(async()=>{
      const shop=(await this.state()).active_shop_id;
      const rows=await this.db.all<DraftRow & {updated_at:string}>(
        'SELECT * FROM drafts WHERE shop_id=? AND is_active=1 ORDER BY updated_at DESC,id DESC',[shop]);
      return rows.flatMap(row=>{
        const draft=this.currencyDraftRow(row);
        const {input,requestId,editSeq,currency}=draft;
        if(untouchedDraft(draft,editSeq)) return [];
        const first=input.items.find(i=>i.name.trim());
        return [{requestId,editSeq,currency,buyer:input.buyer.trim(),item:first && itemLabel(first.name,first.variant),
          count:input.items.length,updatedAt:row.updated_at}];
      });
    });
  }
  // null starts a new draft. Legacy callers without a target resume the latest.
  async openCurrencyDraft(target?:string|null,initialBatch?:BatchRef):Promise<CurrencyDraft & { usesDefault: boolean; customer?:Customer }> {
    const selected=initialBatch && batchRef(initialBatch);
    if(selected && target!==null)batchConflict();
    return this.enqueue(()=>this.atomic(async()=>{
      const state=await this.state();
      const row=target===null ? null : target===undefined
        ? await this.db.first<DraftRow>('SELECT * FROM drafts WHERE shop_id=? AND is_active=1 ORDER BY updated_at DESC,id DESC LIMIT 1',[state.active_shop_id])
        : await this.db.first<DraftRow>('SELECT * FROM drafts WHERE shop_id=? AND is_active=1 AND request_id=?',[state.active_shop_id,target]);
      if(typeof target==='string' && !row) throw new DomainError('draft','草稿已轉換或關閉，請返回訂單列表。');
      if(row) {
        for(const [id,review] of this.linkReviews) if('requestId' in review.target && review.target.requestId===row.request_id) this.linkReviews.delete(id);
        const draft=this.currencyDraftRow(row);
        const customer=draft.customerId ? await this.ownedCustomer(draft.customerId,row.shop_id) : undefined;
        return {...draft,customer,usesDefault:false};
      }
      const shop=await this.db.first<{default_currency:string}>('SELECT default_currency FROM shops WHERE id=?',[state.active_shop_id]);
      const currency=supportedCurrency(shop?.default_currency),input:OrderWriteInput=blankInput(this.newId());
      const defaultRow=await this.db.first<PaymentRow>('SELECT m.* FROM payment_methods m JOIN shop_payment_defaults d ON d.method_id=m.id AND d.shop_id=m.shop_id WHERE m.shop_id=?',[state.active_shop_id]);
      const choice=defaultRow && paymentSupportsCurrency(defaultRow.kind,currency)?await this.paymentChoice(this.paymentFromRow(defaultRow)):null;
      input.payment=choice?.status==='ready'?choice.snapshot:null;
      const envelope:CurrencyDraftEnvelope={version:3,currency,minorUnitDigits:moneyFromMinor(currency,0).minorUnitDigits,input};
      if(selected){
        await this.openBatch(state.active_shop_id,selected,this.now());
        envelope.batch=selected;
      }
      const requestId=await this.insertActiveDraft(state.active_shop_id,envelope);
      this.emit();return {...envelope,requestId,shopId:state.active_shop_id,editSeq:0,usesDefault:true};
    }));
  }
  private async insertActiveDraft(shopId:string,envelope:CurrencyDraftEnvelope) {
    const requestId=this.newId();
    await this.db.run(`INSERT INTO drafts(id,shop_id,request_id,edit_seq,payload,is_active,updated_at) VALUES((SELECT id FROM drafts WHERE is_active=0 LIMIT 1),?,?,0,?,1,?)
      ON CONFLICT(id) DO UPDATE SET shop_id=excluded.shop_id,request_id=excluded.request_id,edit_seq=0,payload=excluded.payload,is_active=1,updated_at=excluded.updated_at`,
      [shopId,requestId,JSON.stringify(envelope),this.now()]);
    return requestId;
  }
  async copyOrderToDraft(id:string,revision:number) {
    return this.manage(async()=>{
      const order=await this.ownedOrder(id);
      if(order.revision!==revision) conflict();
      await assertOrderEvidence(this.db,order);
      const {currency,minorUnitDigits}=currencyContext(order);
      const linked=await this.db.first<{customer_id:string}>('SELECT customer_id FROM order_customers WHERE order_id=? AND shop_id=?',[id,order.shop_id]);
      if(linked) await this.ownedCustomer(linked.customer_id,order.shop_id);
      const items=await this.db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=? ORDER BY position',[id,order.shop_id]);
      const input=currencyOrderToInput({order:{...order,currency,minor_unit_digits:minorUnitDigits},items,payment:null});
      input.note='';
      input.items=input.items.map(item=>({...item,id:this.newId()}));
      const value=currencyOrderInput(input,currency);
      const totals=evaluateCurrencyOrder(value);
      if(totals.total!==order.total_cents || totals.subtotal!==order.subtotal_cents ||
        totals.items.some((item,i)=>item.lineTotal!==items[i].line_total_cents)) throw currencyError();
      return this.insertActiveDraft(order.shop_id,{...value,customerId:linked?.customer_id});
    });
  }
  async saveCurrencyDraft(requestId:string,editSeq:number,value:CurrencyDraftEnvelope,expectedEditSeq?:number) {
    const serialized=JSON.stringify(value);
    return this.enqueue(()=>this.atomic(async()=>{
      const state=await this.state(),row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND request_id=? AND shop_id=?',[requestId,state.active_shop_id]);
      if(!Number.isSafeInteger(editSeq) || editSeq<0) throw currencyError();
      if(!row || row.edit_seq>editSeq) return false;
      if(expectedEditSeq!==undefined && (row.edit_seq!==expectedEditSeq || editSeq<=expectedEditSeq)) return false;
      const before=this.currencyDraftRow(row),next=captureCurrencyDraft(JSON.parse(serialized),state.active_shop_id);
      if(next.batch && !(await this.db.first('SELECT 1 FROM purchase_batches WHERE id=? AND shop_id=?',[next.batch.id,state.active_shop_id]))) unavailableBatch();
      if(next.customerId) await this.ownedCustomer(next.customerId,state.active_shop_id);
      if((next.currency!==before.currency || next.minorUnitDigits!==before.minorUnitDigits) && (!pristineCurrencyDraft(before) || !pristineCurrencyDraft(next))) throw currencyError();
      if(next.input.payment?.kind==='payment_link' && !isPaypalSource(next.input.payment)) {
        const method=await this.linkMethod();
        if(!method || method.methodId!==next.input.payment.methodId || method.revision<next.input.payment.revision) throw currencyError();
      }
      await this.db.run('UPDATE drafts SET payload=?,edit_seq=?,updated_at=? WHERE request_id=?',[JSON.stringify(next),editSeq,this.now(),requestId]);
      this.emit();return true;
    }));
  }
  async changeDraftCurrency(requestId:string, expectedEditSeq:number, source:CurrencyOrderInput, currency:CurrencyCode, customerId?:string|null, batch?:BatchRef|null):Promise<CurrencyDraft> {
    const choice=batch && batchRef(batch);
    const captured=captureCurrencyInput({...source,input:{...source.input,payment:undefined}});
    currency=supportedCurrency(currency);
    const result=await this.enqueue(async()=>{
      const updated=await this.atomic(async()=>{
        const state=await this.state();
        const row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND request_id=? AND shop_id=?',[requestId,state.active_shop_id]);
        if(!row || row.edit_seq!==expectedEditSeq || !Number.isSafeInteger(expectedEditSeq+1)) throw currencyError();
        const before=this.currencyDraftRow(row);
        if(before.currency!==captured.currency || before.minorUnitDigits!==captured.minorUnitDigits || currency===before.currency) throw currencyError();
        const next=resetDraftCurrency(captured.input,currency),editSeq=expectedEditSeq+1;
        const selected=choice===undefined?before.batch:choice;
        if(selected){
          if(!(await this.db.first('SELECT 1 FROM purchase_batches WHERE id=? AND shop_id=?',[selected.id,state.active_shop_id]))) unavailableBatch();
          next.batch=batchRef(selected);
          captureCurrencyDraft(next,state.active_shop_id);
        }
        const linkedId=customerId===undefined ? before.customerId : customerId;
        if (linkedId!=null) {
          await this.ownedCustomer(linkedId,state.active_shop_id);
          next.customerId=linkedId;
        }
        await this.db.run('UPDATE drafts SET payload=?,edit_seq=?,updated_at=? WHERE request_id=?',[JSON.stringify(next),editSeq,this.now(),requestId]);
        return {...next,requestId,shopId:state.active_shop_id,editSeq};
      });
      // Revoke after a successful commit while the Store still owns the queue.
      for(const [id,review] of this.linkReviews) if('requestId' in review.target && review.target.requestId===requestId) this.linkReviews.delete(id);
      return updated;
    });
    this.emit();return result;
  }
  async addCurrencyProduct(requestId:string,editSeq:number,productId:string,productRevision:number,rowId:string):Promise<CurrencyDraft> {
    return this.enqueue(()=>this.atomic(async()=>{
      const state=await this.state(),row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND request_id=? AND shop_id=?',[requestId,state.active_shop_id]);
      if(!row || row.edit_seq!==editSeq) throw currencyError();
      const draft=this.currencyDraftRow(row),product=await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[productId,state.active_shop_id]);
      if(!product || product.revision!==productRevision) throw currencyError();
      const next:CurrencyDraftEnvelope={batch:draft.batch,customerId:draft.customerId,version:3,currency:draft.currency,minorUnitDigits:draft.minorUnitDigits,
        input:appendCurrencyCatalogProduct(draft.input,product,rowId,draft.currency)};
      await this.db.run('UPDATE drafts SET payload=?,edit_seq=edit_seq+1,updated_at=? WHERE request_id=?',[JSON.stringify(next),this.now(),requestId]);
      this.emit();return {...next,requestId,shopId:state.active_shop_id,editSeq:editSeq+1};
    }));
  }
  async pickProductForOrder(id:string, revision:number, productId:string, productRevision:number, rowId:string, items:FormItem[]) {
    const captured=items.map(item=>({...item}));
    return this.enqueue(()=>this.atomic(async()=>{
      const order=await this.ownedOrder(id),protection=await this.orderFinancialState(order);
      if(order.revision!==revision || !editable(order,protection)) throw currencyError();
      const product=await this.db.first<CatalogProduct>('SELECT * FROM catalog_products WHERE id=? AND shop_id=?',[productId,order.shop_id]);
      if(!product || product.revision!==productRevision) throw currencyError();
      return appendCurrencyCatalogProduct({items:captured},product,rowId,currencyContext(order).currency).items;
    }));
  }
  async saveShop(name: string, description: string) {
    if (!name.trim() || countChars(name.trim()) > 80) throw new DomainError('validation', '請填寫 1 至 80 個字符的店舖名稱。');
    if (countChars(description) > 500) throw new DomainError('validation', '店舖簡介最多 500 個字符。');
    return this.enqueue(async () => {
      const state = await this.state();
      await this.db.run('UPDATE shops SET name=?,description=?,updated_at=? WHERE id=?', [name.trim(), description, this.now(), state.active_shop_id]);
      this.emit();
    });
  }
  private paymentFromRow(row: PaymentRow): PaymentSnapshot {
    const payload = JSON.parse(row.payload) as PaymentInput & { confirmedAt: string | null };
    return { ...normalizePayment(row.kind, payload), version: 1, methodId: row.id, shopId: row.shop_id, kind: row.kind,
      revision: row.revision, confirmedAt: payload.confirmedAt };
  }
  private async assetById(id: string, shopId: string, kind: PaymentKind): Promise<PaymentAsset | null> {
    const row = await this.db.first<AssetRow>('SELECT * FROM payment_assets WHERE id=? AND shop_id=? AND kind=?', [id, shopId, kind]);
    return row ? { id: row.id, shopId: row.shop_id, kind: row.kind, relativePath: row.relative_path, mime: row.mime,
      bytes: row.byte_count, sha256: row.sha256, width: row.width, height: row.height } : null;
  }
  private async paymentChoice(snapshot: PaymentSnapshot): Promise<PaymentChoice> {
    const asset = snapshot.qrAssetId ? await this.assetById(snapshot.qrAssetId, snapshot.shopId, snapshot.kind) : null;
    let qrState: QrState = snapshot.qrAssetId ? 'missing' : 'none';
    if (asset) { try { qrState = await this.verifyAsset(asset); } catch { qrState = 'invalid'; } }
    return { snapshot, asset, qrState, status: paymentStatus(snapshot.kind, snapshot, qrState) };
  }
  async getPaymentSettings(): Promise<PaymentSettings> {
    return this.enqueue(async () => {
      const state = await this.state();
      const rows = await this.db.all<PaymentRow>("SELECT * FROM payment_methods WHERE shop_id=? AND kind!='payment_link' ORDER BY kind", [state.active_shop_id]);
      const methods: PaymentMethod[] = [];
      for (const row of rows) {
        const choice = await this.paymentChoice(this.paymentFromRow(row));
        methods.push({ ...choice.snapshot, updatedAt: row.updated_at, qrState: choice.qrState, status: choice.status });
      }
      const defaultRow = await this.db.first<{ method_id: string }>('SELECT method_id FROM shop_payment_defaults WHERE shop_id=?', [state.active_shop_id]);
      return { methods, defaultMethodId: defaultRow?.method_id ?? null };
    });
  }
  async registerPaymentAsset(asset: PaymentAsset) {
    return this.enqueue(async () => {
      const state = await this.state();
      if (asset.shopId !== state.active_shop_id || !isQrPaymentKind(asset.kind) ||
        !/^payment-assets\/[a-f0-9-]{36}\.(png|jpg)$/.test(asset.relativePath) || !/^[a-f0-9]{64}$/.test(asset.sha256) ||
        !['image/png', 'image/jpeg'].includes(asset.mime) || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > 20 * 1024 * 1024 ||
        !Number.isInteger(asset.width) || !Number.isInteger(asset.height) || asset.width <= 0 || asset.height <= 0 || Math.max(asset.width, asset.height) > 12000 || asset.width * asset.height > 40000000 ||
        asset.relativePath !== `payment-assets/${asset.id}.${asset.mime === 'image/png' ? 'png' : 'jpg'}`) {
        throw new DomainError('asset', '收款圖片資料不完整或不屬於這間店舖。');
      }
      if (await this.verifyAsset(asset) !== 'available') throw new DomainError('asset', '收款圖片未能完整保存，未變更原有設定。');
      await this.db.run('INSERT INTO payment_assets(id,shop_id,kind,relative_path,mime,byte_count,sha256,width,height,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        [asset.id, asset.shopId, asset.kind, asset.relativePath, asset.mime, asset.bytes, asset.sha256, asset.width, asset.height, this.now()]);
    });
  }
  async savePaymentMethod(kind: PaymentKind, input: PaymentInput, expectedRevision?: number | null) {
    const value = normalizePayment(kind, input);
    return this.enqueue(async () => {
      await this.atomic(async () => {
        const state = await this.state();
        const old = await this.db.first<PaymentRow>('SELECT * FROM payment_methods WHERE shop_id=? AND kind=?', [state.active_shop_id, kind]);
        if (expectedRevision !== undefined && (old?.revision ?? null) !== expectedRevision) throw new DomainError('conflict', '收款設定已更新，請返回列表重新開啟。');
        if (value.qrAssetId && !await this.assetById(value.qrAssetId, state.active_shop_id, kind)) throw new DomainError('asset', '圖片不屬於此收款方式，未變更設定。');
        // A saved confirmation applies to the exact name and image it covered.
        const previous = old && this.paymentFromRow(old);
        if (hasOptionalPayee(kind) && previous?.confirmed &&
            (previous.accountName !== value.accountName || previous.qrAssetId !== value.qrAssetId)) {
          value.confirmed = false;
        }
        const now = this.now();
        await this.db.run(`INSERT INTO payment_methods(id,shop_id,kind,payload,qr_asset_id,revision,updated_at) VALUES(?,?,?,?,?,?,?)
          ON CONFLICT(shop_id,kind) DO UPDATE SET payload=excluded.payload,qr_asset_id=excluded.qr_asset_id,revision=excluded.revision,updated_at=excluded.updated_at`,
        [old?.id ?? this.newId(), state.active_shop_id, kind, JSON.stringify({ ...value, confirmedAt: value.confirmed ? now : null }), value.qrAssetId, (old?.revision ?? 0) + 1, now]);
      });
      this.emit();
    });
  }
  async setDefaultPaymentMethod(methodId: string | null) {
    return this.enqueue(async () => {
      await this.atomic(async () => {
        const state = await this.state();
        if (methodId === null) { await this.db.run('DELETE FROM shop_payment_defaults WHERE shop_id=?', [state.active_shop_id]); return; }
        const row = await this.db.first<PaymentRow>("SELECT * FROM payment_methods WHERE id=? AND shop_id=? AND kind!='payment_link'", [methodId, state.active_shop_id]);
        if (!row || (await this.paymentChoice(this.paymentFromRow(row))).status !== 'ready') throw new DomainError('payment', '請先完成並核對收款資料，再設為預設。');
        await this.db.run('INSERT INTO shop_payment_defaults(shop_id,method_id) VALUES(?,?) ON CONFLICT(shop_id) DO UPDATE SET method_id=excluded.method_id', [state.active_shop_id, methodId]);
      });
      this.emit();
    });
  }
  private async linkMethod(): Promise<PaymentLinkMethod | null> {
    const state = await this.state();
    const row = await this.db.first<LinkMethodRow>("SELECT * FROM payment_methods WHERE shop_id=? AND kind='payment_link'", [state.active_shop_id]);
    if (!row) return null;
    const method = validatePaymentLinkMethod(JSON.parse(row.payload));
    if (method.methodId !== row.id || method.shopId !== row.shop_id || method.revision !== row.revision || method.updatedAt !== row.updated_at) throw linkError();
    return method;
  }
  async getPaymentLinkMethod() { return this.enqueue(() => this.linkMethod()); }
  async savePaymentLinkMethod(input: Pick<PaymentLinkMethod, 'serviceName' | 'accountName' | 'confirmed'>, expectedRevision: number | null) {
    // Exact caller field set; never silently strip a global URL or extra payload.
    if (!input || typeof input !== 'object' || typeof input.confirmed !== 'boolean' || Object.keys(input).length !== 3 || !['serviceName','accountName','confirmed'].every(key => Object.hasOwn(input, key))) throw linkError();
    const captured = { ...input };
    const result = await this.enqueue(() => this.atomic(async () => {
      const state = await this.state(), old = await this.linkMethod(), now = this.now();
      if ((old?.revision ?? null) !== expectedRevision) throw linkError();
      const changed = old && (old.serviceName !== captured.serviceName || old.accountName !== captured.accountName);
      const confirmed = captured.confirmed && !changed;
      const method = validatePaymentLinkMethod({ ...captured, kind: 'payment_link', methodId: old?.methodId ?? this.newId(), shopId: state.active_shop_id,
        revision: (old?.revision ?? 0) + 1, confirmed, confirmedAt: confirmed ? now : null, updatedAt: now });
      await this.db.run(`INSERT INTO payment_methods(id,shop_id,kind,payload,qr_asset_id,revision,updated_at) VALUES(?,?,'payment_link',?,NULL,?,?)
        ON CONFLICT(shop_id,kind) DO UPDATE SET payload=excluded.payload,revision=excluded.revision,updated_at=excluded.updated_at`,
      [method.methodId, method.shopId, JSON.stringify(method), method.revision, now]);
      return method;
    }));
    this.emit(); return result;
  }
  private async linkTarget(target: LinkReviewTarget) {
    const state = await this.state();
    if ('orderId' in target) {
      const order = await this.ownedOrder(target.orderId), protection = await this.orderFinancialState(order);
      if (order.revision !== target.revision || protection === 'inconsistent' || !editable(order, protection)) throw linkError();
      return { shopId: state.active_shop_id, requestId: order.creation_request_id, key: `order:${order.id}:${order.revision}`, editSeq: null, ...currencyContext(order) };
    }
    const draft = await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND shop_id=? AND request_id=?', [state.active_shop_id, target.requestId]);
    if (!draft) throw linkError();
    const {currency,minorUnitDigits}=this.currencyDraftRow(draft);
    return { shopId: state.active_shop_id, requestId: draft.request_id, key: `draft:${draft.request_id}`, editSeq: draft.edit_seq, currency, minorUnitDigits };
  }
  private async assertLinkMethod(selection: PaymentLinkSnapshotV2, existing: StagedPaymentSnapshot | null) {
    if (isPaypalSource(selection)) return;
    // An unchanged historical source remains independent of current shop settings.
    if (existing?.kind === 'payment_link' && selection.methodId === existing.methodId && selection.revision === existing.revision &&
      selection.serviceName === existing.serviceName && selection.accountName === existing.accountName) return;
    const method = await this.linkMethod();
    if (!method || method.methodId !== selection.methodId || method.revision !== selection.revision ||
      method.serviceName !== selection.serviceName || method.accountName !== selection.accountName) throw linkError();
  }
  async preparePaymentLinkReview(target: LinkReviewTarget, input: OrderWriteInput) {
    assertLegacyCurrency(input); const review=await this.prepareLinkReview(target,input); return {...review,currency:'HKD' as const};
  }
  async prepareCurrencyPaymentLinkReview(target: LinkReviewTarget, value: CurrencyOrderInput, prepaid=0) {
    const captured=captureCurrencyInput(value); return this.prepareLinkReview(target,captured.input,captured,prepaid);
  }
  private async prepareLinkReview(target: LinkReviewTarget, input: OrderWriteInput, currencyInput?: CurrencyOrderInput, prepaid=0) {
    const captured = copyOrderWriteInput(input), scopedTarget = { ...target };
    return this.enqueue(() => this.atomic(async () => {
      const actual = await this.linkTarget(scopedTarget);
      if(!currencyInput && actual.currency!=='HKD') throw currencyUnavailable();
      if(currencyInput && (currencyInput.currency!==actual.currency || currencyInput.minorUnitDigits!==actual.minorUnitDigits)) throw currencyError();
      const values = currencyInput ? evaluateCurrencyOrder({...currencyInput,input:captured}) : evaluate({ ...captured, payment: undefined });
      if(!Number.isSafeInteger(prepaid)||prepaid<0||prepaid>=values.total||(prepaid && 'orderId' in scopedTarget)) throw linkError();
      if (captured.payment?.kind !== 'payment_link' || captured.payment.confirmed) throw linkError();
      const selection = await validateCurrencyPaymentLinkSnapshot(captured.payment, { ...actual, totalMinor: values.total-prepaid, currency:actual.currency,minorUnitDigits:actual.minorUnitDigits }, this.linkRuntime.sha256);
      const existing = 'orderId' in scopedTarget ? await this.readOrderPayment(await this.ownedOrder(scopedTarget.orderId)) : null;
      await this.assertLinkMethod(selection, existing);
      validateCurrentPaymentUrl(selection.paymentUrl);
      const binding: PaymentLinkBindingInput = { ...selection, requestId: actual.requestId, totalMinor: values.total-prepaid, currency:actual.currency,minorUnitDigits:actual.minorUnitDigits };
      const proof = await buildCurrencyPaymentLinkConfirmation(binding, this.linkRuntime.sha256);
      const reviewId = this.linkRuntime.nonce();
      if (!reviewId || this.linkReviews.has(reviewId)) throw linkError();
      if (this.linkReviews.size >= 64) this.linkReviews.delete(this.linkReviews.keys().next().value!);
      const expiresAtMs = this.linkRuntime.nowMs() + 10 * 60 * 1000;
      this.linkReviews.set(reviewId, { target: scopedTarget, key: actual.key, editSeq: actual.editSeq, sourceHash: proof.sourceHash, expires: expiresAtMs, token: null });
      return { reviewId, serviceName: selection.serviceName, accountName: selection.accountName, paymentUrl: selection.paymentUrl,
        displayHost: validatePaymentUrl(selection.paymentUrl).displayHost, totalMinor: values.total-prepaid, currency: actual.currency, minorUnitDigits:actual.minorUnitDigits, expiresAtMs };
    }));
  }
  // A3 must call this only from an explicit merchant confirmation action.
  async confirmPaymentLinkReview(reviewId: string) {
    return this.enqueue(async () => {
      const review = this.linkReviews.get(reviewId);
      if (!review || review.token || review.expires < this.linkRuntime.nowMs()) throw linkError();
      const actual = await this.linkTarget(review.target);
      if (actual.key !== review.key || actual.editSeq !== review.editSeq) throw linkError();
      const token = this.linkRuntime.nonce();
      if (!token || [...this.linkReviews.values()].some(r => r.token === token)) throw linkError();
      review.token = token;
      return { confirmationToken: token };
    });
  }
  private consumeLinkToken(token: string | undefined) {
    if (!token) return;
    for (const [id, review] of this.linkReviews) if (review.token === token) this.linkReviews.delete(id);
  }
  async cancelPaymentLinkReview(reviewId: string) {
    return this.enqueue(async () => { this.linkReviews.delete(reviewId); });
  }
  private async readOrderPayment(order: Order): Promise<StagedPaymentSnapshot | null> {
    const row = await this.db.first<{ kind: string; payload: string }>('SELECT kind,payload FROM order_payment_snapshots WHERE order_id=? AND shop_id=?', [order.id, order.shop_id]);
    if (!row) return null;
    if (row.kind !== 'payment_link') {
      const payment = JSON.parse(row.payload) as PaymentSnapshot;
      if (payment.kind !== row.kind || !isPaymentKind(payment.kind)) throw linkError();
      assertPaymentCurrency(payment.kind,currencyContext(order).currency);
      return payment;
    }
    return validateCurrencyPaymentLinkSnapshot(JSON.parse(row.payload), { shopId: order.shop_id, requestId: order.creation_request_id,
      totalMinor: order.total_cents-(order.prepaid_minor??0), ...currencyContext(order) }, this.linkRuntime.sha256);
  }
  private async saveLinkPayment(order: Order, selection: PaymentLinkSnapshotV2, existing: StagedPaymentSnapshot | null, target: LinkReviewTarget, token?: string) {
    const actual = await this.linkTarget(target);
    const context = { shopId: order.shop_id, requestId: order.creation_request_id, totalMinor: order.total_cents-(order.prepaid_minor??0), ...currencyContext(order) };
    // Validate the new data as unconfirmed first; only Store authorization can
    // introduce consent. Exact-field validation still sees every supplied key.
    if (typeof selection.confirmed !== 'boolean' || (!selection.confirmed && (selection.confirmedAt !== null || selection.confirmation !== null)) || (token && selection.confirmed)) throw linkError();
    const pending = await validateCurrencyPaymentLinkSnapshot({ ...selection, confirmed: false, confirmedAt: null, confirmation: null }, context, this.linkRuntime.sha256);
    await this.assertLinkMethod(pending, existing);
    if (pending.paymentUrl && (token || !samePaymentLinkSelection(pending, existing))) validateCurrentPaymentUrl(pending.paymentUrl);
    let saved = pending;
    if (token) {
      const review = [...this.linkReviews.values()].find(r => r.token === token);
      const proof = await buildCurrencyPaymentLinkConfirmation({ ...pending, ...context }, this.linkRuntime.sha256);
      if (!review || review.expires < this.linkRuntime.nowMs() || review.key !== actual.key || review.editSeq !== actual.editSeq || review.sourceHash !== proof.sourceHash) throw linkError();
      saved = { ...pending, confirmed: true, confirmedAt: this.now(), confirmation: proof };
    } else if (selection.confirmed) {
      if (existing?.kind !== 'payment_link' || JSON.stringify(selection) !== JSON.stringify(existing)) throw linkError();
      // A changed total invalidates the old consent, including payment=undefined.
      if (existing.confirmation?.totalMinor === context.totalMinor) saved = await validateCurrencyPaymentLinkSnapshot(existing, context, this.linkRuntime.sha256);
    } else if (selection.confirmedAt !== null || selection.confirmation !== null) throw linkError();
    await this.db.run(`INSERT INTO order_payment_snapshots(order_id,shop_id,kind,payload,qr_asset_id) VALUES(?,?,'payment_link',?,NULL)
      ON CONFLICT(order_id) DO UPDATE SET kind=excluded.kind,payload=excluded.payload,qr_asset_id=NULL`, [order.id, order.shop_id, JSON.stringify(saved)]);
  }
  async inspectPayment(snapshot: PaymentSnapshot): Promise<PaymentChoice> {
    return this.enqueue(async () => {
      const state = await this.state();
      if (snapshot.version !== 1 || snapshot.shopId !== state.active_shop_id || !isPaymentKind(snapshot.kind)) throw new DomainError('payment', '收款資料格式或店舖歸屬不一致，未覆寫原資料。');
      return this.paymentChoice(snapshotOf(snapshot));
    });
  }
  private async saveOrderPayment(orderId: string, shopId: string, selection: PaymentSnapshot | null | undefined) {
    // Undefined is a legacy input: preserve its existing snapshot, if any.
    if (selection === undefined) return;
    if (selection === null) { await this.db.run('DELETE FROM order_payment_snapshots WHERE order_id=? AND shop_id=?', [orderId, shopId]); return; }
    if (selection.version !== 1 || selection.shopId !== shopId || !isPaymentKind(selection.kind) || !Number.isSafeInteger(selection.revision) || selection.revision < 1 ||
      (selection.confirmed && (typeof selection.confirmedAt !== 'string' || !selection.confirmedAt))) throw new DomainError('payment', '所選收款資料不完整，請重新選擇。');
    assertPaymentCurrency(selection.kind,currencyContext(await this.ownedOrder(orderId)).currency);
    const method = await this.db.first<PaymentRow>('SELECT * FROM payment_methods WHERE id=? AND shop_id=? AND kind=?', [selection.methodId, shopId, selection.kind]);
    if (!method || method.revision < selection.revision) throw new DomainError('payment', '找不到所選收款設定，請重新選擇。');
    const snapshot = snapshotOf(selection);
    if (snapshot.qrAssetId && !await this.assetById(snapshot.qrAssetId, shopId, snapshot.kind)) throw new DomainError('asset', '收款圖片歸屬不一致。');
    await this.db.run(`INSERT INTO order_payment_snapshots(order_id,shop_id,kind,payload,qr_asset_id) VALUES(?,?,?,?,?)
      ON CONFLICT(order_id) DO UPDATE SET kind=excluded.kind,payload=excluded.payload,qr_asset_id=excluded.qr_asset_id`,
    [orderId, shopId, snapshot.kind, JSON.stringify(snapshot), snapshot.qrAssetId]);
  }
  private async noticeContext(id: string): Promise<NoticeContext> {
    const order = await this.ownedOrder(id);
    currencyContext(order);
    const payment = await this.readOrderPayment(order);
    const preferences = await this.db.first<{ template: NoticePreferences['template']; locale: 'zh-HK'; output_locale?: NoticePreferences['locale']; include_note: number; note_snapshot: string; revision: number; hide_branding?: number }>('SELECT * FROM notice_preferences WHERE order_id=? AND shop_id=?', [id, order.shop_id]);
    return { ...(this.entitlements.current().unlimited ? { canRemoveBranding: true } : {}), detail: { order, payment, items: await this.db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=? ORDER BY position', [id, order.shop_id]), history: [], financialState: await this.orderFinancialState(order) },
      payment: payment && payment.kind !== 'payment_link' ? await this.paymentChoice(payment) : null,
      preferences: preferences ? { template: preferences.template, locale: preferences.output_locale ?? preferences.locale, includeNote: !!preferences.include_note, noteSnapshot: preferences.note_snapshot, revision: preferences.revision, ...(preferences.hide_branding === 1 ? { removeBranding: true } : {}) } : defaultNoticePreferences() };
  }
  async getNoticeContext(id: string) {
    return this.enqueue(async () => {
      const grant = await this.entitlements.refresh();
      try { const context = await this.noticeContext(id); this.entitlements.assertCurrent(grant); return context; }
      catch (cause) { throw new NoticeStageError('settings-read', cause); }
    });
  }
  // The single formal-request gate. noticeContext validates links using trusted
  // crypto and actual identity/amount; buildNotice adds shared financial rules.
  private async paymentRequest(id: string) { return buildNotice(await this.noticeContext(id)); }
  async getPaymentRequest(id: string) {
    return this.enqueue(async () => {
      const grant = await this.entitlements.refresh(), document = await this.paymentRequest(id);
      this.entitlements.assertCurrent(grant); return document;
    });
  }
  async copyPaymentRequest(id: string, kind: PaymentCopyKind, write: (text: string) => Promise<boolean>, active: () => boolean = () => true) {
    return this.enqueue(async () => {
      if (kind !== 'message' && kind !== 'link') throw new DomainError('payment_copy', '未能複製付款資料，請重試。');
      const document = await this.paymentRequest(id);
      if (!isLinkNotice(document)) throw new DomainError('payment_copy', '此訂單沒有可複製的付款連結。');
      const raw = validatePaymentUrl(document.payment.paymentUrl).original;
      const text = kind === 'link' ? raw : buildPaymentMessage(document);
      if (!active()) throw new DomainError('payment_copy', '請返回此頁後再複製付款資料。');
      // Keep Store's serial gate until native write settles. Later state changes
      // cannot retract text that has already reached the system clipboard.
      try { if (await write(text) !== true) throw new Error(); }
      catch { throw new DomainError('payment_copy', '未能複製付款資料，請重試。'); }
    });
  }
  async handoffNoticeFile(file: NoticeFileRecord, write: () => Promise<void>, active: () => boolean) {
    file = { ...file };
    return this.enqueue(async () => {
      const grant = await this.entitlements.refresh(), document = await this.paymentRequest(file.orderId);
      const hash = await this.linkRuntime.sha256(noticeSourceKey(document));
      const registered = await this.db.first(`SELECT id FROM notice_files WHERE id=? AND order_id=? AND shop_id=? AND order_revision=? AND preferences_revision=? AND template=? AND locale=? AND branding=? AND relative_path=? AND width=? AND height=? AND byte_count=? AND sha256=? AND data_hash=? AND created_at=?`,
        [file.id,file.orderId,file.shopId,file.orderRevision,file.preferencesRevision,file.template,noticeFileLocale(file),noticeFileBranding(file),file.relativePath,file.width,file.height,file.bytes,file.sha256,file.dataHash,file.createdAt]);
      if (!registered || file.shopId !== document.shopId || file.orderId !== document.orderId || file.dataHash !== hash || file.orderRevision !== document.orderRevision || file.preferencesRevision !== document.preferencesRevision || file.template !== document.template || noticeFileLocale(file) !== document.locale || noticeFileBranding(file) !== document.branding) throw new DomainError('notice_export_stale', '此 PNG 的模板或訂單快照已過時，僅供歷史查看。請返回付款通知產生目前版本。');
      this.entitlements.assertCurrent(grant);
      if (!active()) throw new DomainError('notice_export_inactive', '請返回此頁後再匯出圖片。');
      await write();
    });
  }
  async saveNoticePreferences(id: string, orderRevision: number, expected: number, input: Pick<NoticePreferences, 'template' | 'includeNote'> & { locale?: NoticePreferences['locale']; removeBranding?: boolean; confirmedNote?: string }) {
    return this.enqueue(async () => {
      const grant = await this.entitlements.refresh();
      let stage: NoticeStage = 'settings-transaction';
      try { return await this.atomic(async () => {
        stage = 'settings-read';
        const context = await this.noticeContext(id);
        if (context.detail.order.revision !== orderRevision || context.preferences.revision !== expected) throw new DomainError('conflict', '訂單或通知設定已更新，請重新開啟。');
        if (context.detail.financialState === 'inconsistent') throw new DomainError('locked', financialProtectionMessage);
        if (!canSetNoticePreferences(context.detail.order, context.detail.financialState)) throw new DomainError('locked', '對外快照已鎖定，不能改寫通知設定。');
        if (!NOTICE_TEMPLATES.includes(input.template) || !isNoticeLocale(input.locale ?? context.preferences.locale) || typeof input.includeNote !== 'boolean') throw new DomainError('notice', '通知設定無效。');
        if (input.confirmedNote !== undefined && (!input.includeNote || input.confirmedNote !== context.detail.order.note)) throw new DomainError('conflict', '備註已改變，請重新核對是否提供給客人。');
        if (input.includeNote && !context.preferences.includeNote && input.confirmedNote === undefined) throw new DomainError('notice', '請先明確確認客戶可見備註。');
        if (input.removeBranding !== undefined && typeof input.removeBranding !== 'boolean') throw new DomainError('notice', '通知設定無效。');
        if (input.removeBranding && !context.preferences.removeBranding && !grant.unlimited) throw new DomainError('pro_required', '請先透過 Apple 解鎖 Pro，才可移除新圖片的品牌署名。');
        const noteSnapshot = input.includeNote ? input.confirmedNote ?? context.preferences.noteSnapshot : '';
        stage = 'settings-write';
        // Legacy callers omit locale; preserve the existing output language.
        const setLocale = input.locale !== undefined;
        await this.db.run(`INSERT INTO notice_preferences(order_id,shop_id,template,locale,include_note,note_snapshot,revision${setLocale ? ',output_locale' : ''}) VALUES(?,?,?,'zh-HK',?,?,?${setLocale ? ',?' : ''})
          ON CONFLICT(order_id) DO UPDATE SET template=excluded.template,include_note=excluded.include_note,note_snapshot=excluded.note_snapshot,revision=excluded.revision${setLocale ? ',output_locale=excluded.output_locale' : ''}`,
        [id, context.detail.order.shop_id, input.template, input.includeNote ? 1 : 0, noteSnapshot, expected + 1, ...(setLocale ? [input.locale!] : [])]);
        if (input.removeBranding !== undefined) await this.db.run('UPDATE notice_preferences SET hide_branding=? WHERE order_id=?', [input.removeBranding ? 1 : 0, id]);
        this.entitlements.assertCurrent(grant);
        stage = 'settings-commit';
      }); } catch (cause) {
        const schema = await noticeSchemaDiagnostic(this.db).catch(() => undefined);
        throw noticeFailure(stage, input.template, cause, schema);
      }
    });
  }
  async completeNoticeShopSnapshot(id: string, expected: number, confirmed: Pick<Shop, 'name' | 'description'>) {
    return this.enqueue(async () => {
      await this.atomic(async () => {
        const order = await this.ownedOrder(id); currencyContext(order); const shop = await this.db.first<Shop>('SELECT * FROM shops WHERE id=?', [order.shop_id]);
        const protection = await this.orderFinancialState(order);
        if (protection === 'inconsistent') throw new DomainError('locked', financialProtectionMessage);
        if (!editable(order, protection) || order.revision !== expected || order.shop_name_snapshot.trim()) throw new DomainError('locked', '只可明確補齊仍可編輯、且缺少名稱的訂單；原有快照未變更。');
        if (!shop?.name.trim()) throw new DomainError('notice', '請先到我的店舖儲存名稱。');
        if (shop.name !== confirmed.name || shop.description !== confirmed.description) throw new DomainError('conflict', '店舖資料已改變，請重新核對後再補齊快照。');
        await this.db.run('UPDATE orders SET shop_name_snapshot=?,shop_description_snapshot=?,updated_at=?,revision=revision+1 WHERE id=?', [shop.name, shop.description, this.now(), id]);
      }); this.emit();
    });
  }
  async recordNoticeFile(file: NoticeFileRecord, sourceKey: string, active: () => boolean = () => true) {
    file = { ...file };
    return this.enqueue(async () => { const grant = await this.entitlements.refresh(); return this.atomic(async () => {
      const document = await this.paymentRequest(file.orderId);
      if (!active()) throw new DomainError('notice', '已離開頁面或 App 不在前景，未保存此次輸出。');
      if (noticeSourceKey(document) !== sourceKey || file.shopId !== document.shopId || file.orderRevision !== document.orderRevision || file.preferencesRevision !== document.preferencesRevision || file.template !== document.template || noticeFileLocale(file) !== document.locale || noticeFileBranding(file) !== document.branding) throw new DomainError('conflict', '產生期間訂單或通知設定已改變，未保存過期圖片。');
      if (!isNoticeLocale(noticeFileLocale(file)) || !/^[a-f0-9-]{36}$/.test(file.id) || file.relativePath !== `payment-notices/${file.id}.png` || file.width !== 1080 || !Number.isSafeInteger(file.height) || file.height <= 0 || file.width * file.height * 12 > 256 * 1024 * 1024 || !Number.isSafeInteger(file.bytes) || file.bytes <= 0 || !/^[a-f0-9]{64}$/.test(file.sha256) || !/^[a-f0-9]{64}$/.test(file.dataHash) || !Number.isFinite(Date.parse(file.createdAt))) throw new DomainError('notice', '付款通知檔案資料無效。');
      if (document.version !== 1 && file.dataHash !== await this.linkRuntime.sha256(sourceKey)) throw new DomainError('notice', '付款通知檔案資料無效。');
      if (!active()) throw new DomainError('notice', '已離開頁面或 App 不在前景，未保存此次輸出。');
      await this.db.run(`INSERT INTO notice_files(id,order_id,shop_id,order_revision,preferences_revision,template,relative_path,width,height,byte_count,sha256,data_hash,created_at,locale${file.branding !== undefined ? ",branding" : ""}) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?${file.branding !== undefined ? ",?" : ""})`,
        [file.id, file.orderId, file.shopId, file.orderRevision, file.preferencesRevision, file.template, file.relativePath, file.width, file.height, file.bytes, file.sha256, file.dataHash, file.createdAt, noticeFileLocale(file), ...(file.branding !== undefined ? [file.branding] : [])]);
      this.entitlements.assertCurrent(grant);
      if (!active()) throw new DomainError('notice', '已離開頁面或 App 不在前景，未保存此次輸出。');
    }); });
  }
  async listNoticeFiles(id: string): Promise<NoticeFileRecord[]> {
    return this.enqueue(async () => {
      const order = await this.ownedOrder(id);
      const rows = await this.db.all<{ id: string; order_id: string; shop_id: string; order_revision: number; preferences_revision: number; template: NoticeFileRecord['template']; branding?: NoticeFileRecord['branding']; locale?: NoticePreferences['locale']; relative_path: string; width: number; height: number; byte_count: number; sha256: string; data_hash: string; created_at: string }>('SELECT * FROM notice_files WHERE order_id=? AND shop_id=? ORDER BY created_at DESC,rowid DESC', [id, order.shop_id]);
      return rows.map((r) => ({ id: r.id, orderId: r.order_id, shopId: r.shop_id, orderRevision: r.order_revision, preferencesRevision: r.preferences_revision, template: r.template, locale: r.locale ?? 'zh-HK', ...(r.branding === '' ? { branding: '' as const } : {}), relativePath: r.relative_path, width: r.width, height: r.height, bytes: r.byte_count, sha256: r.sha256, dataHash: r.data_hash, createdAt: r.created_at }));
    });
  }
  async removeNoticeFile(id: string, fileId: string) {
    return this.enqueue(async () => { const order = await this.ownedOrder(id); await this.db.run('DELETE FROM notice_files WHERE id=? AND order_id=? AND shop_id=?', [fileId, id, order.shop_id]); });
  }
  async getHome(search = '', filter: Filter = 'all'): Promise<HomeData> {
    return this.readHome(search,filter,false);
  }
  async getCurrencyHome(search = '', filter: Filter = 'all'):Promise<CurrencyHomeData> {
    const home=await this.readHome(search,filter,true);
    return {...home,orders:home.orders.map(order=>{
      const context=currencyContext(order);
      return {...order,currency:context.currency,minor_unit_digits:context.minorUnitDigits};
    })};
  }
  private async readHome(search:string,filter:Filter,multi:boolean):Promise<HomeData> {
    return this.enqueue(async () => {
      const state = await this.state();
      const quota = await this.atomic(() => monthlyQuota(this.db, this.now()));
      const clauses: Record<Filter, string> = {
        all: '1=1', unpaid: "order_status='active' AND payment_status='unpaid' AND fulfillment_status='pending'",
        fulfillment: "order_status='active' AND payment_status='paid' AND fulfillment_status='pending'",
        completed: "order_status='active' AND payment_status='paid' AND fulfillment_status!='pending'",
        refunded: "payment_status='refunded'", cancelled: "order_status='cancelled'",
      };
      if (!multi && await this.db.first(`SELECT id FROM orders WHERE shop_id=? AND ${visibleOrder('orders.id')} AND currency!='HKD' LIMIT 1`,[state.active_shop_id])) throw currencyUnavailable();
      const escaped = search.trim().replace(/[\\%_]/g, '\\$&');
      const schema=(await this.db.first<{user_version:number}>('PRAGMA user_version'))!.user_version;
      const includeTracking=!!escaped && schema>=LOGISTICS_MIGRATION.version;
      const batchName=multi && schema>=ORDER_BATCH_MIGRATION.version ? `,(SELECT b.name FROM order_batches l
        JOIN purchase_batches b ON b.id=l.batch_id AND b.shop_id=l.shop_id
        WHERE l.order_id=orders.id AND l.shop_id=orders.shop_id) AS batch_name` : '';
      const tracking=includeTracking ? `OR EXISTS (SELECT 1 FROM order_logistics l
        WHERE l.order_id=orders.id AND l.shop_id=orders.shop_id AND instr(lower(l.tracking),lower(?))>0)` : '';
      const orders = await this.db.all<Order>(`SELECT orders.*${batchName} FROM orders WHERE shop_id=? AND ${visibleOrder('orders.id')} AND (${clauses[filter]})
        AND (buyer_identifier LIKE ? ESCAPE '\\' OR order_number LIKE ? ESCAPE '\\' ${tracking})
        ORDER BY created_at DESC,order_number DESC`,
        [state.active_shop_id, `%${escaped}%`, `%${escaped}%`, ...(includeTracking?[search.trim()]:[])]);
      if(!multi) orders.forEach(assertHkdRecord);
      const counts = await this.db.first<{ unpaid: number; fulfillment: number }>(`SELECT
        COALESCE(SUM(CASE WHEN order_status='active' AND payment_status='unpaid' AND fulfillment_status='pending' THEN 1 ELSE 0 END),0) AS unpaid,
        COALESCE(SUM(CASE WHEN order_status='active' AND payment_status='paid' AND fulfillment_status='pending' THEN 1 ELSE 0 END),0) AS fulfillment
        FROM orders WHERE shop_id=? AND ${visibleOrder('orders.id')}`, [state.active_shop_id]);
      return { orders, unpaid: counts!.unpaid, fulfillment: counts!.fulfillment, createdCount: state.created_count, quota: { ...quota, canCreate: this.entitlements.current().unlimited && !quota.clockRollback || quota.canCreate },
        hasDraft: !!await this.db.first('SELECT id FROM drafts WHERE is_active=1 AND shop_id=? ORDER BY updated_at DESC,id DESC LIMIT 1', [state.active_shop_id]),
        shop: (await this.db.first<Shop>('SELECT * FROM shops WHERE id=?', [state.active_shop_id]))! };
    });
  }
  async getQuota() {
    return this.enqueue(async () => { const quota = await this.atomic(() => monthlyQuota(this.db, this.now())); return { ...quota, canCreate: this.entitlements.current().unlimited && !quota.clockRollback || quota.canCreate }; });
  }
  async getCurrencyDraftInput():Promise<CurrencyDraftEnvelope['input']|null> {
    return this.enqueue(async()=>{
      const state=await this.state();
      const row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND shop_id=? ORDER BY updated_at DESC,id DESC LIMIT 1',[state.active_shop_id]);
      return row?this.currencyDraftRow(row).input:null;
    });
  }
  // Read-only homepage projection; never opens, creates or updates a draft.
  async getDraftInput(): Promise<DataDraft['input'] | null> {
    return this.enqueue(async () => {
      const state = await this.state();
      const row = await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND shop_id=? ORDER BY updated_at DESC,id DESC LIMIT 1', [state.active_shop_id]);
      if (!row) return null;
      const parsed = JSON.parse(row.payload) as { version: number; input: OrderInput };
      if(parsed.version!==3) assertLegacyCurrency(parsed.input);
      if (parsed.version===3) { const draft=this.currencyDraftRow(row); assertHkdRecord({currency:draft.currency,minor_unit_digits:draft.minorUnitDigits}); return draft.input as DataDraft['input']; }
      if (parsed.version === 2) {
        if (Object.keys(parsed).length !== 2) throw linkError();
        return validateLinkDraft(parsed.input, state.active_shop_id);
      }
      if (parsed.input?.payment && !isPaymentKind(parsed.input.payment.kind)) throw linkError();
      if (parsed.version !== 1 || !Array.isArray(parsed.input?.items)) throw new DomainError('draft', '草稿格式不支援，未覆寫原資料。');
      return parsed.input;
    });
  }
  async openDraft(): Promise<DataDraft> {
    return this.openDataDraft();
  }
  async openDataDraft(): Promise<DataDraft> {
    return this.enqueue(async () => this.atomic(async () => {
      const state = await this.state();
      const row = await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND shop_id=? ORDER BY updated_at DESC,id DESC LIMIT 1',[state.active_shop_id]);
      if (row) {
        if (row.shop_id !== state.active_shop_id) throw new DomainError('shop', '草稿店舖歸屬不一致。');
        for (const [id, review] of this.linkReviews) if ('requestId' in review.target && review.target.requestId === row.request_id) this.linkReviews.delete(id);
        if (JSON.parse(row.payload).version===3) { const draft=this.currencyDraftRow(row); assertHkdRecord({currency:draft.currency,minor_unit_digits:draft.minorUnitDigits}); return {requestId:draft.requestId,shopId:draft.shopId,editSeq:draft.editSeq,input:draft.input as DataDraft['input']}; }
        const parsed = JSON.parse(row.payload) as { version: number; input: OrderInput };
        if(parsed.version!==3) assertLegacyCurrency(parsed.input);
        if (parsed.version === 2) {
          if (Object.keys(parsed).length !== 2) throw linkError();
          return { requestId: row.request_id, shopId: row.shop_id, editSeq: row.edit_seq, input: validateLinkDraft(parsed.input, row.shop_id) };
        }
        if (parsed.version !== 1 || !Array.isArray(parsed.input?.items)) throw new DomainError('draft', '草稿格式不支援，未覆寫原資料。');
        if (parsed.input.payment && !isPaymentKind(parsed.input.payment.kind)) throw linkError();
        return { requestId: row.request_id, shopId: row.shop_id, editSeq: row.edit_seq, input: parsed.input };
      }
      const shop=await this.db.first<{default_currency?:string}>('SELECT * FROM shops WHERE id=?',[state.active_shop_id]);
      if (shop?.default_currency && shop.default_currency!=='HKD') throw currencyUnavailable();
      const draft = { requestId: this.newId(), shopId: state.active_shop_id, editSeq: 0, input: blankInput(this.newId()) };
      const defaultRow = await this.db.first<PaymentRow>('SELECT m.* FROM payment_methods m JOIN shop_payment_defaults d ON d.method_id=m.id AND d.shop_id=m.shop_id WHERE m.shop_id=?', [state.active_shop_id]);
      const defaultChoice = defaultRow ? await this.paymentChoice(this.paymentFromRow(defaultRow)) : null;
      draft.input.payment = defaultChoice?.status === 'ready' ? defaultChoice.snapshot : null;
      await this.db.run(`INSERT INTO drafts(id,shop_id,request_id,edit_seq,payload,is_active,updated_at) VALUES((SELECT id FROM drafts WHERE is_active=0 LIMIT 1),?,?,0,?,1,?)
        ON CONFLICT(id) DO UPDATE SET shop_id=excluded.shop_id,request_id=excluded.request_id,edit_seq=0,payload=excluded.payload,is_active=1,updated_at=excluded.updated_at`,
      [draft.shopId, draft.requestId, JSON.stringify({ version: 1, input: draft.input }), this.now()]);
      this.emit(); return draft;
    }));
  }
  async saveDraft(requestId: string, editSeq: number, input: OrderInput) {
    assertLegacyCurrency(input);
    if (input.payment && !isPaymentKind(input.payment.kind)) throw linkError();
    return this.enqueue(async () => {
      const state = await this.state();
      const row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE request_id=?',[requestId]);
      const envelope=row && JSON.parse(row.payload).version===3 ? this.currencyDraftRow(row) : null;
      if(envelope) assertHkdRecord({currency:envelope.currency,minor_unit_digits:envelope.minorUnitDigits});
      const result = await this.db.run('UPDATE drafts SET payload=?,edit_seq=?,updated_at=? WHERE request_id=? AND shop_id=? AND is_active=1 AND edit_seq<=?',
        [JSON.stringify(envelope ? {version:3,currency:envelope.currency,minorUnitDigits:envelope.minorUnitDigits,input} : { version: 1, input }), editSeq, this.now(), requestId, state.active_shop_id, editSeq]);
      if (result.changes) this.emit();
      return result.changes > 0;
    });
  }
  async savePaymentLinkDraft(requestId: string, editSeq: number, input: LinkDraftInput) {
    assertLegacyCurrency(input);
    const serialized = JSON.stringify(input);
    return this.enqueue(async () => {
      const state = await this.state(), captured = validateLinkDraft(JSON.parse(serialized), state.active_shop_id);
      const row=await this.db.first<DraftRow>('SELECT * FROM drafts WHERE request_id=?',[requestId]);
      const envelope=row && JSON.parse(row.payload).version===3 ? this.currencyDraftRow(row) : null;
      if(envelope) assertHkdRecord({currency:envelope.currency,minor_unit_digits:envelope.minorUnitDigits});
      if (!isPaypalSource(captured.payment)) {
        const method = await this.linkMethod();
        if (!method || method.methodId !== captured.payment.methodId || method.revision < captured.payment.revision) throw linkError();
      }
      const result = await this.db.run('UPDATE drafts SET payload=?,edit_seq=?,updated_at=? WHERE request_id=? AND shop_id=? AND is_active=1 AND edit_seq<=?',
        [JSON.stringify(envelope ? {version:3,currency:envelope.currency,minorUnitDigits:envelope.minorUnitDigits,input:captured} : { version: 2, input: captured }), editSeq, this.now(), requestId, state.active_shop_id, editSeq]);
      if (result.changes) this.emit();
      return result.changes > 0;
    });
  }
  async discardDraft(requestId:string,expectedEditSeq?:number) {
    return this.manage(async()=>{
      const shop=(await this.state()).active_shop_id;
      const result=await this.db.run(`UPDATE drafts SET is_active=0 WHERE request_id=? AND shop_id=? AND is_active=1
        AND edit_seq=COALESCE(?,edit_seq)`,[requestId,shop,expectedEditSeq??null]);
      if(!result.changes && expectedEditSeq!==undefined) conflict();
    });
  }
  private async manage<T>(work: () => Promise<T>) {
    return this.enqueue(async () => {
      const result = await this.atomic(work);
      this.emit();
      return result;
    });
  }
  async getOrderCosts(id:string) {
    return this.enqueue(()=>this.atomic(async()=>readCosts(this.db,await this.ownedOrder(id))));
  }
  async saveOrderCosts(value:CostInput) {
    const input={...value,items:value.items.map(({id,unit})=>({id,unit}))};
    return this.manage(async()=>{
      const order=await this.ownedOrder(input.orderId);
      await assertOrderEvidence(this.db,order);
      if(order.order_status==='cancelled' && order.payment_status!=='refunded')
        throw new DomainError('locked','已取消的未付款訂單成本只供查閱。');
      return writeCosts(this.db,order,input,this.now());
    });
  }
  async getBatchBusiness(id:string) {
    return this.enqueue(()=>this.atomic(async()=>batchBusiness(this.db,(await this.state()).active_shop_id,id)));
  }
  async getBusinessOverview(currency:CurrencyCode,range:BusinessRange|string) {
    return this.enqueue(()=>this.atomic(async()=>overview(this.db,(await this.state()).active_shop_id,currency,range,this.now())));
  }
  async getShopArrivalSettings() {
    return this.enqueue(async () => settings(this.db,(await this.state()).active_shop_id));
  }
  async saveShopArrivalSettings(shopId: string, expectedRevision: number, enabled: boolean) {
    return this.manage(async () => {
      if ((await this.state()).active_shop_id !== shopId || typeof enabled !== 'boolean') conflict();
      const current = await settings(this.db,shopId);
      if (current.revision !== expectedRevision) conflict();
      await this.db.run(`INSERT INTO shop_arrival_settings(shop_id,enabled,revision,updated_at) VALUES(?,?,?,?)
        ON CONFLICT(shop_id) DO UPDATE SET enabled=excluded.enabled,revision=excluded.revision,updated_at=excluded.updated_at`,
        [shopId,Number(enabled),expectedRevision+1,this.now()]);
      return settings(this.db,shopId);
    });
  }
  async getArrivalSummaries(verifyReady=false) {
    return this.enqueue(async () => {
      const shopId = (await this.state()).active_shop_id;
      if (!(await settings(this.db,shopId)).enabled) return null;
      const rows = await this.db.all<ArrivalSummary & { order_id:string }>(`
        SELECT i.order_id,count(*) AS total,count(*)-count(a.item_id) AS untracked,
          count(CASE WHEN a.status='arrived' THEN 1 END) AS arrived,
          count(CASE WHEN a.status='out_of_stock' THEN 1 END) AS out_of_stock
        FROM order_items i LEFT JOIN order_item_arrivals a
          ON a.item_id=i.id AND a.order_id=i.order_id AND a.shop_id=i.shop_id
        WHERE i.shop_id=? AND ${visibleOrder('i.order_id')} GROUP BY i.order_id`, [shopId]);
      if(verifyReady){
        const arrived=rows.filter(row=>row.total>0 && row.arrived===row.total).map(row=>row.order_id);
        const ready=await verifiedReadyOrders(this.db,shopId,arrived);
        for(const row of rows)row.ready=ready.has(row.order_id);
      }
      return new Map(rows.map(row => [row.order_id,row]));
    });
  }
  async getOrderArrivals(id: string) {
    return this.enqueue(() => this.atomic(async () => {
      const order = await this.ownedOrder(id);
      let evidenceValid = true;
      try { await assertOrderEvidence(this.db,order); }
      catch (cause) {
        if (!(cause instanceof DomainError && cause.code === 'locked')) throw cause;
        evidenceValid = false;
      }
      const canManageCancelled = !order.prepaid_minor && evidenceValid && order.order_status === 'cancelled' &&
        eligibleCancellation(order,await this.lifecycleHistory(id));
      return { canManageCancelled, evidenceValid, orderId:id, orderRevision:order.revision, settings:await settings(this.db,order.shop_id),
        ...await arrivalItems(this.db,order) };
    }));
  }
  private lifecycleHistory(id: string) {
    return this.db.all<History>('SELECT * FROM status_history WHERE order_id=? ORDER BY rowid',[id]);
  }
  async manageCancelledOrder(id: string, revision: number, action: 'restore'|'remove') {
    return this.manage(async () => {
      const order = await this.ownedOrder(id);
      if (revision !== order.revision || (action !== 'restore' && action !== 'remove')) conflict();
      currencyContext(order);
      const schema = await this.db.first<{user_version:number}>('PRAGMA user_version');
      if (!schema || schema.user_version < REMOVAL_MIGRATION.version || schema.user_version > SCHEMA_VERSION || order.prepaid_minor || !eligibleCancellation(order,await this.lifecycleHistory(id)))
        throw new DomainError('locked','此訂單不可恢復或移除。');
      await assertOrderEvidence(this.db,order);
      const now = this.now(), restore = action === 'restore';
      const result = await this.db.run(`UPDATE orders SET order_status=?,cancelled_at=?,updated_at=?,revision=revision+1
        WHERE id=? AND shop_id=? AND revision=? AND order_status='cancelled'`,
        [restore?'active':'cancelled',restore?null:order.cancelled_at,now,id,order.shop_id,revision]);
      if (result.changes !== 1) conflict();
      const event = await this.db.run(`INSERT INTO status_history(id,order_id,shop_id,axis,from_value,to_value,reason,recorded_at)
        VALUES(?,?,?,'order','cancelled',?,'',?)`,[this.newId(),id,order.shop_id,restore?'active':'removed',now]);
      if (event.changes !== 1) conflict();
    });
  }
  private async managementOrder(id: string, revision: number) {
    const order = await this.ownedOrder(id);
    if (order.revision !== revision) conflict();
    if (order.order_status !== 'active') throw new DomainError('locked','已取消訂單只供查看。');
    currencyContext(order);
    await assertOrderEvidence(this.db,order);
    return order;
  }
  private async arrivalOrder(target: ArrivalTarget) {
    const order = await this.managementOrder(target.orderId,target.orderRevision);
    const config = await settings(this.db,order.shop_id);
    if (!config.enabled || order.payment_status === 'refunded') throw new DomainError('locked','此訂單目前不可修改到貨資料。');
    if (config.revision !== target.settingsRevision) conflict();
    if (order.fulfillment_status !== 'pending' && target.confirmCompleted !== true)
      throw new DomainError('arrival_completed','請確認要更正已完成訂單的到貨資料。');
    return order;
  }
  async startOrderArrivalTracking(target: ArrivalTarget) {
    const captured = { ...target };
    return this.manage(async () => {
      const order = await this.arrivalOrder(captured);
      await initializeItems(this.db,order.id,order.shop_id,this.now());
      return arrivalItems(this.db,order);
    });
  }
  async markPendingArrived(target: ArrivalTarget, expected: readonly ArrivalItem[]) {
    const captured = {...target};
    const snapshot = expected.map(item => ({...item}));
    return this.manage(async () => {
      const order = await this.arrivalOrder(captured);
      const live = await arrivalItems(this.db,order);
      if (!live.pending || live.items.length !== snapshot.length || live.items.some((item,index) => {
        const previous = snapshot[index];
        return !previous || previous.id !== item.id || previous.status !== item.status || previous.revision !== item.revision;
      })) conflict();
      const now = this.now();
      for (const item of live.items) {
        if (item.status !== 'pending') continue;
        const result = await this.db.run(`UPDATE order_item_arrivals SET status='arrived',revision=revision+1,updated_at=?
          WHERE order_id=? AND shop_id=? AND item_id=? AND revision=? AND status='pending'`,
          [now,order.id,order.shop_id,item.id,item.revision]);
        if (result.changes !== 1) conflict();
      }
      return arrivalItems(this.db,order);
    });
  }
  async setItemArrivalStatus(target: ArrivalTarget, itemId: string, expectedRevision: number, status: ArrivalStatus) {
    const captured = { ...target };
    return this.manage(async () => {
      const order = await this.arrivalOrder(captured);
      if (typeof itemId !== 'string' || !arrivalStatuses.includes(status) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) conflict();
      const result = await this.db.run(`UPDATE order_item_arrivals SET status=?,revision=revision+1,updated_at=?
        WHERE item_id=? AND order_id=? AND shop_id=? AND revision=?
        AND EXISTS(SELECT 1 FROM order_items WHERE id=? AND order_id=? AND shop_id=?)`,
        [status,this.now(),itemId,order.id,order.shop_id,expectedRevision,itemId,order.id,order.shop_id]);
      if (result.changes !== 1) conflict();
      return arrivalItems(this.db,order);
    });
  }
  private async logistics(order:Order) {
    const row=await this.db.first<LogisticsFields & {revision:number}>(
      'SELECT carrier,tracking,recipient,phone,address,revision FROM order_logistics WHERE order_id=? AND shop_id=?',
      [order.id,order.shop_id]);
    return {orderRevision:order.revision,...(row??{...emptyLogistics,revision:0})};
  }
  async getOrderLogistics(id:string) {
    return this.enqueue(async()=>this.logistics(await this.ownedOrder(id)));
  }
  // Preview and export use the same live eligibility and revision checks.
  async getOrderConfirmation(id:string,revision:number,options:ConfirmationOptions) {
    const selected={...options};
    return this.enqueue(async()=>{
      const grant=await this.entitlements.refresh();
      return this.atomic(async()=>{
        const order=await this.managementOrder(id,revision);
        const items=await this.db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=? ORDER BY position',[id,order.shop_id]);
        const result=buildConfirmation(order,items,await this.orderFinancialState(order),selected,grant.unlimited);
        this.entitlements.assertCurrent(grant);
        return result;
      });
    });
  }
  async getArrivalNotice(target:ArrivalTarget,expected:readonly ArrivalItem[]):Promise<ArrivalNotice>{
    const {orderId:id,orderRevision,settingsRevision}=target;
    const snapshot=expected.map(item=>({...item}));
    return this.enqueue(()=>this.atomic(async()=>{
      const order=await this.managementOrder(id,orderRevision);
      const config=await settings(this.db,order.shop_id);
      const live=await arrivalItems(this.db,order);
      if(!config.enabled || !canNotifyArrival(order,live))
        throw new DomainError('state','目前沒有可發送的到貨通知。');
      if(config.revision!==settingsRevision || live.items.length!==snapshot.length || live.items.some((item,i)=>
        item.id!==snapshot[i].id || item.status!==snapshot[i].status || item.revision!==snapshot[i].revision))conflict();
      const history=await this.lifecycleHistory(id);
      if(!validOrderHistory(order,history,'active') || history.some(event=>event.axis==='fulfillment'))
        throw new DomainError('locked',financialProtectionMessage);
      const items=await this.db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=? ORDER BY position',[id,order.shop_id]);
      const prefs=await this.db.first<{output_locale:string}>(
        'SELECT output_locale FROM notice_preferences WHERE order_id=? AND shop_id=?',[id,order.shop_id]);
      return {
        shop:order.shop_name_snapshot,number:order.order_number,pickup:order.shipping_method==='pickup',
        preferredLocale:isNoticeLocale(prefs?.output_locale)?prefs.output_locale:null,
        currency:currencyContext(order).currency,
        due:order.payment_status==='paid'?null:order.total_cents-(order.prepaid_minor??0),
        lines:items.map((item,i)=>({
          label:itemLabel(item.name_snapshot,item.variant_snapshot),quantity:item.quantity,status:live.items[i].status,
        })),
      };
    }));
  }
  // Recheck eligibility and logistics before sharing shipment details.
  async getShippingNotice(id:string,orderRevision:number,logisticsRevision:number):Promise<ShippingNotice> {
    return this.enqueue(()=>this.atomic(async()=>{
      const order=await this.managementOrder(id,orderRevision);
      const history=await this.db.all<Pick<History,'from_value'|'to_value'|'recorded_at'>>(
        "SELECT from_value,to_value,recorded_at FROM status_history WHERE order_id=? AND shop_id=? AND axis='fulfillment'",
        [id,order.shop_id]);
      if(!canNotifyShipment(order) || !order.fulfilled_at || history.length!==1 ||
        history[0].from_value!=='pending' || history[0].to_value!=='shipped' || history[0].recorded_at!==order.fulfilled_at)
        throw new DomainError('state','只有已登記發貨的有效訂單可以製作發貨通知。');
      const shipment=await this.logistics(order);
      if(shipment.revision!==logisticsRevision) conflict();
      if(!validLogistics(shipment)) throw new DomainError('validation','請檢查物流資料的長度及格式。');
      const prefs=await this.db.first<{output_locale:string}>(
        'SELECT output_locale FROM notice_preferences WHERE order_id=? AND shop_id=?',[id,order.shop_id]);
      return {
        shop:order.shop_name_snapshot,number:order.order_number,day:hongKongDay(new Date(order.fulfilled_at)),
        carrier:shipment.carrier,tracking:shipment.tracking,
        preferredLocale:isNoticeLocale(prefs?.output_locale)?prefs.output_locale:null,
      };
    }));
  }
  async saveOrderLogistics(id:string,orderRevision:number,revision:number,input:LogisticsFields) {
    const fields={...input};
    return this.manage(async()=>{
      const order=await this.managementOrder(id,orderRevision);
      if(!validLogistics(fields)) throw new DomainError('validation','請檢查物流資料的長度及格式。');
      const previous=await this.logistics(order);
      if(previous.revision!==revision) conflict();
      // If delivery changed to pickup, allow removal of old private details only.
      if(order.payment_status==='refunded' || (order.shipping_method==='pickup' && hasLogistics(fields)))
        throw new DomainError('locked','目前無法編輯物流資料。');
      if(!hasLogistics(fields) && !hasLogistics(previous)) return previous;
      // Keep a revision even after clearing to reject stale editors.
      const result=await this.db.run(`INSERT INTO order_logistics
        (order_id,shop_id,carrier,tracking,recipient,phone,address,revision,updated_at) VALUES(?,?,?,?,?,?,?,?,?)
        ON CONFLICT(order_id) DO UPDATE SET carrier=excluded.carrier,tracking=excluded.tracking,
          recipient=excluded.recipient,phone=excluded.phone,address=excluded.address,
          revision=excluded.revision,updated_at=excluded.updated_at
        WHERE order_logistics.shop_id=excluded.shop_id AND order_logistics.revision=excluded.revision-1`,
        [id,order.shop_id,fields.carrier,fields.tracking,fields.recipient,fields.phone,fields.address,revision+1,this.now()]);
      if(result.changes!==1) conflict();
      return this.logistics(order);
    });
  }
  private async internalNote(order: Order) {
    const row = await this.db.first<{content:string; revision:number; updated_at:string}>(
      'SELECT content,revision,updated_at FROM order_internal_notes WHERE order_id=? AND shop_id=?',[order.id,order.shop_id]);
    return { orderRevision:order.revision, content:row?.content ?? '', revision:row?.revision ?? 0, updatedAt:row?.updated_at ?? null };
  }
  async getOrderInternalNote(id: string) {
    return this.enqueue(async () => this.internalNote(await this.ownedOrder(id)));
  }
  async saveOrderInternalNote(id: string, orderRevision: number, expectedRevision: number, content: string) {
    return this.manage(async () => {
      const order = await this.managementOrder(id,orderRevision);
      if (!validInternalNote(content)) throw new DomainError('validation','內部備註最多 500 個字符。');
      if ((await this.internalNote(order)).revision !== expectedRevision) conflict();
      const result = await this.db.run(`INSERT INTO order_internal_notes(order_id,shop_id,content,revision,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(order_id) DO UPDATE SET content=excluded.content,revision=excluded.revision,updated_at=excluded.updated_at
        WHERE order_internal_notes.shop_id=excluded.shop_id`, [id,order.shop_id,content,expectedRevision+1,this.now()]);
      if (result.changes !== 1) conflict();
      return this.internalNote(order);
    });
  }
  async createOrder(requestId: string, input: OrderWriteInput, options: CreateOptions = {}): Promise<string> {
    assertLegacyCurrency(input);
    return this.createOrderCore(requestId,input,options);
  }
  async createCurrencyOrder(requestId: string, value: CurrencyOrderInput, options: CreateOptions = {}): Promise<string> {
    const captured=captureCurrencyInput(value);
    return this.createOrderCore(requestId,captured.input,options,captured);
  }
  private async createOrderCore(requestId: string, input: OrderWriteInput, options: CreateOptions, currencyInput?: CurrencyOrderInput): Promise<string> {
    input = copyOrderWriteInput(input);
    const {paymentLinkConfirmationToken:token,expectedDraftEditSeq,customerId}=options;
    const selected=options.batch && batchRef(options.batch);
    const credit=options.credit && {...options.credit};
    return this.enqueue(async () => {
      const grant = await this.entitlements.refresh();
      let usedLinkToken = false;
      const id = await this.atomic(async () => {
        const state = await this.state();
        const existing = await this.db.first<Order>(`SELECT * FROM orders WHERE creation_request_id=? AND shop_id=? AND ${visibleOrder('orders.id')}`, [requestId, state.active_shop_id]);
        if (existing) {
          if (!currencyInput) assertHkdRecord(existing);
          else if (currencyInput.currency!==currencyContext(existing).currency || currencyInput.minorUnitDigits!==currencyContext(existing).minorUnitDigits) throw currencyError();
          // Retry the same request idempotently, but never report a different
          // payment allocation as saved or apply credit to a historical order.
          if(selected!==undefined && ((await this.batchLink(existing.id,existing.shop_id))?.batch_id??null)!==(selected?.id??null)) batchConflict();
          const debit=await readCredit(this.db,existing);
          if(credit || debit) {
            if(!credit || !debit || credit.customerId!==debit.customer_id ||
              (customerId!==undefined && customerId!==debit.customer_id) ||
              credit.currency!==debit.currency || credit.amount!==-debit.delta ||
              credit.revision!==debit.position-1) throw creditError();
          }
          return existing.id;
        }
        const active = await this.db.first<DraftRow>('SELECT * FROM drafts WHERE is_active=1 AND request_id=? AND shop_id=?', [requestId, state.active_shop_id]);
        if (!active) throw new DomainError('draft', '草稿已轉換或關閉，請返回訂單列表。');
        if (await this.db.first('SELECT request_id FROM quota_events WHERE request_id=?', [requestId])) throw new DomainError('request_created', '這份草稿已曾建立正式訂單；還原不會重發建立次數，請另開新草稿。');
        if(currencyInput && expectedDraftEditSeq!==undefined && active.edit_seq!==expectedDraftEditSeq) throw currencyError();
        const draft=this.currencyDraftRow(active);
        const linkedId=customerId===undefined ? draft.customerId : customerId;
        if(linkedId!=null) await this.ownedCustomer(linkedId,state.active_shop_id);
        if (!currencyInput) assertHkdRecord({currency:draft.currency,minor_unit_digits:draft.minorUnitDigits});
        else if(currencyInput.currency!==draft.currency || currencyInput.minorUnitDigits!==draft.minorUnitDigits) throw currencyError();
        const values = currencyInput ? evaluateCurrencyOrder({...currencyInput,input}) : evaluate({ ...input, payment: undefined });
        if(credit) {
          if('order_id' in credit || !currencyInput || !linkedId || credit.customerId!==linkedId || credit.currency!==draft.currency ||
             !Number.isSafeInteger(credit.amount)||credit.amount<=0||credit.amount>values.total ||
             (await this.ownedCustomer(linkedId,state.active_shop_id)).revision!==credit.customerRevision) throw creditError();
          if(credit.amount===values.total) input={...input,payment:null};
          else if(input.payment?.kind==='payment_link' && !token) throw new DomainError('payment_link_data','抵扣後請先核對餘款的付款連結。');
        }
        assertPaymentCurrency(input.payment?.kind,draft.currency);
        const now = this.now();
        const batch=selected===undefined?draft.batch:selected;
        if(batch)await this.openBatch(state.active_shop_id,batch,now);
        const quota = await monthlyQuota(this.db, now);
        const permission = freeOrderPermission(quota.used, quota.clockRollback);
        if (!permission.allowed && (!grant.unlimited || quota.clockRollback)) throw new DomainError(quota.clockRollback ? 'quota_clock' : 'quota', permission.reason!);
        const ordinal = state.order_number_seq + 1;
        if (!Number.isSafeInteger(ordinal)) throw new DomainError('number', '訂單編號已超出安全範圍。');
        const orderId = this.newId();
        const shop = (await this.db.first<Shop>('SELECT * FROM shops WHERE id=?', [state.active_shop_id]))!;
        await this.db.run(`INSERT INTO orders(id,shop_id,order_number,creation_request_id,buyer_identifier,shop_name_snapshot,shop_description_snapshot,
          order_status,payment_status,fulfillment_status,shipping_method,subtotal_cents,discount_cents,shipping_cents,total_cents,note,created_at,updated_at${currencyInput ? ",currency,minor_unit_digits" : ""})
          VALUES(?,?,?,?,?,?,?,'active','unpaid','pending',?,?,?,?,?,?,?,?${currencyInput ? ',?,?' : ''})`,
        [orderId, shop.id, `OM-${String(ordinal).padStart(6, '0')}`, requestId, values.buyer, shop.name, shop.description,
          values.shippingMethod, values.subtotal, values.discount, values.shipping, values.total, values.note, now, now, ...(currencyInput ? [draft.currency,draft.minorUnitDigits] : [])]);
        if(batch) await this.db.run('INSERT INTO order_batches(order_id,shop_id,batch_id,revision) VALUES(?,?,?,1)',[orderId,shop.id,batch.id]);
        if (linkedId!=null) await this.db.run('INSERT INTO order_customers(order_id,shop_id,customer_id) VALUES(?,?,?)',[orderId,shop.id,linkedId]);
        for (const [position,item] of values.items.entries()) await insertLine(this.db,this.newId(),orderId,shop.id,position,item);
        if (await hasManagement(this.db) && (await settings(this.db,shop.id)).enabled)
          await initializeItems(this.db,orderId,shop.id,now);
        if (input.payment?.kind === 'payment_link') {
          await this.saveLinkPayment({...await this.ownedOrder(orderId),prepaid_minor:credit?.amount}, input.payment, null, { requestId }, token);
          usedLinkToken = !!token;
        }
        else {
          if (token) throw linkError();
          await this.saveOrderPayment(orderId, shop.id, input.payment);
        }
        await this.db.run('INSERT INTO creation_ledger(event_id,order_id,allocated_number,created_at) VALUES(?,?,?,?)', [this.newId(), orderId, ordinal, now]);
        await this.db.run('INSERT INTO quota_events(request_id,order_id,period,recorded_at) VALUES(?,?,?,?)', [requestId, orderId, quota.period, now]);
        await this.db.run("INSERT INTO status_history(id,order_id,shop_id,axis,from_value,to_value,reason,recorded_at) VALUES(?,?,?,'order','draft','active','明確儲存建立訂單',?)", [this.newId(), orderId, shop.id, now]);
        if(credit) {
          const order=await this.ownedOrder(orderId);
          await postCredit(this.db,order,credit,this.newId(),now);
          if(credit.amount===values.total) await this.applyStatus({...order,prepaid_minor:credit.amount},'mark_paid','預付款抵扣');
        }
        await this.db.run('UPDATE app_state SET created_count=created_count+1,order_number_seq=? WHERE id=1', [ordinal]);
        await this.db.run('UPDATE drafts SET is_active=0 WHERE request_id=?', [requestId]);
        this.entitlements.assertCurrent(grant);
        return orderId;
      });
      if (usedLinkToken) this.consumeLinkToken(token);
      this.emit(); return id;
    }).catch(error => { throw input?.payment?.kind === 'payment_link' && !(error instanceof DomainError) ? linkError() : error; });
  }
  private async ownedOrder(id: string) {
    const state = await this.state();
    const order = await this.db.first<Order>(`SELECT * FROM orders WHERE id=? AND shop_id=? AND ${visibleOrder('orders.id')}`, [id, state.active_shop_id]);
    if (!order) throw new DomainError('missing', '找不到此訂單，未變更任何資料。');
    const debit=await readCredit(this.db,order);
    return debit ? {...order,prepaid_minor:-debit.delta} : order;
  }
  private async orderFinancialState(order: Order) {
    const history = await this.db.all<History>("SELECT * FROM status_history WHERE order_id=? AND shop_id=? AND axis='payment' ORDER BY rowid", [order.id, order.shop_id]);
    return financialState(order, history);
  }
  async getOrder(id: string): Promise<StoredOrderDetail> {
    return this.getStoredOrder(id);
  }
  async getCurrencyOrder(id: string): Promise<CurrencyOrderDetail> {
    const detail=await this.getStoredOrderCore(id,true),context=currencyContext(detail.order);
    return {...detail,order:{...detail.order,currency:context.currency,minor_unit_digits:context.minorUnitDigits}};
  }
  async getStoredOrder(id: string): Promise<StoredOrderDetail> { return this.getStoredOrderCore(id,false); }
  private async getStoredOrderCore(id: string, multi: boolean): Promise<StoredOrderDetail> {
    return this.enqueue(async () => {
      const order = await this.ownedOrder(id);
      if (!multi) assertHkdRecord(order); else currencyContext(order);
      const payment = await this.readOrderPayment(order);
      const history = await this.db.all<History>('SELECT * FROM status_history WHERE order_id=? AND shop_id=? ORDER BY rowid', [id, order.shop_id]);
      const protection = financialState(order, history.filter(event => event.axis === 'payment'));
      history.sort((a, b) => a.recorded_at < b.recorded_at ? -1 : a.recorded_at > b.recorded_at ? 1 : 0);
      return { order, payment, items: await this.db.all<OrderItem>('SELECT * FROM order_items WHERE order_id=? AND shop_id=? ORDER BY position', [id, order.shop_id]),
        history, financialState: protection };
    });
  }
  async updateOrder(id: string, revision: number, input: OrderWriteInput, options: OrderEditOptions = {}) {
    assertLegacyCurrency(input); return this.updateOrderCore(id,revision,input,options);
  }
  async updateCurrencyOrder(id: string, revision: number, value: CurrencyOrderInput, options: OrderEditOptions = {}) {
    const captured=captureCurrencyInput(value); return this.updateOrderCore(id,revision,captured.input,options,captured);
  }
  private async updateOrderCore(id: string, revision: number, input: OrderWriteInput, options: OrderEditOptions, currencyInput?: CurrencyOrderInput) {
    input = copyOrderWriteInput(input);
    const token = options.paymentLinkConfirmationToken;
    const confirmation = options.arrivalConfirmation && { settingsRevision:options.arrivalConfirmation.settingsRevision,
      deletions:options.arrivalConfirmation.deletions?.map(row => ({ ...row })),
      resets:options.arrivalConfirmation.resets.map(row => ({ ...row })) };
    let linkWrite = input?.payment?.kind === 'payment_link';
    return this.enqueue(async () => {
      await this.atomic(async () => {
        const old = await this.ownedOrder(id);
        if (old.revision !== revision) throw new DomainError('conflict', '訂單已更新，請返回詳情重新開啟。');
        const protection = await this.orderFinancialState(old);
        if (protection === 'inconsistent') throw new DomainError('locked', financialProtectionMessage);
        if (!editable(old, protection)) throw new DomainError('locked', '此訂單金額及對外資料已鎖定，不能覆寫。');
        if (await hasManagement(this.db)) await assertOrderEvidence(this.db,old);
        const context=currencyContext(old);
        if(!currencyInput) assertHkdRecord(old);
        else if(currencyInput.currency!==context.currency || currencyInput.minorUnitDigits!==context.minorUnitDigits) throw currencyError();
        const v = currencyInput ? evaluateCurrencyOrder({...currencyInput,input}) : evaluate({ ...input, payment: undefined });
        const existing = await this.readOrderPayment(old);
        linkWrite ||= existing?.kind === 'payment_link';
        const selected = input.payment === undefined ? existing : input.payment;
        assertPaymentCurrency(selected?.kind,context.currency);
        if (selected?.kind === 'payment_link') await this.saveLinkPayment({ ...old, total_cents: v.total }, selected, existing, { orderId: id, revision }, token);
        else if (token) throw linkError();
        await this.db.run(`UPDATE orders SET buyer_identifier=?,shipping_method=?,subtotal_cents=?,discount_cents=?,shipping_cents=?,total_cents=?,note=?,updated_at=?,revision=revision+1 WHERE id=?`,
          [v.buyer, v.shippingMethod, v.subtotal, v.discount, v.shipping, v.total, v.note, this.now(), id]);
        await reconcileItems(this.db,old,input.items,v.items,this.newId,this.now(),confirmation);
        if (selected?.kind !== 'payment_link') await this.saveOrderPayment(id, old.shop_id, input.payment?.kind === 'payment_link' ? undefined : input.payment);
      });
      this.consumeLinkToken(token); this.emit();
    }).catch(error => { throw linkWrite && !(error instanceof DomainError) ? linkError() : error; });
  }
  async changeStatus(id: string, revision: number, action: Action, reason: string) { return this.changeStatusCore(id,revision,action,reason,false); }
  async changeCurrencyOrderStatus(id: string, revision: number, action: Action, reason: string) { return this.changeStatusCore(id,revision,action,reason,true); }
  private async changeStatusCore(id: string, revision: number, action: Action, reason: string, multi: boolean) {
    return this.enqueue(async () => {
      await this.atomic(async () => {
        const order = await this.ownedOrder(id);
        if(!multi) assertHkdRecord(order); else currencyContext(order);
        if (order.revision !== revision) throw new DomainError('conflict', '訂單已更新，請重新核對狀態。');
        if (await this.orderFinancialState(order) === 'inconsistent') throw new DomainError('locked', financialProtectionMessage);
        if(order.prepaid_minor) {
          await assertOrderEvidence(this.db,order);
          const debit=await readCredit(this.db,order);
          if(!debit) throw creditError();
          if(action==='refund'||(action==='cancel'&&order.payment_status==='unpaid')) {
            await postCredit(this.db,order,debit,this.newId(),this.now());
          } else await readAccounts(this.db,order.shop_id,debit.customer_id);
        }
        await this.applyStatus(order,action,reason);
      });
      this.emit();
    });
  }
  private async applyStatus(order:Order,action:Action,reason:string) {
    const id=order.id;
    const event = transition(order, action, reason, this.now()); const n = event.next;
    await this.db.run(`UPDATE orders SET order_status=?,payment_status=?,fulfillment_status=?,financial_locked_at=?,paid_at=?,refunded_at=?,refunded_amount_cents=?,fulfilled_at=?,cancelled_at=?,updated_at=?,revision=? WHERE id=?`,
      [n.order_status, n.payment_status, n.fulfillment_status, n.financial_locked_at, n.paid_at, n.refunded_at, n.refunded_amount_cents, n.fulfilled_at, n.cancelled_at, n.updated_at, n.revision, id]);
    await this.db.run('INSERT INTO status_history(id,order_id,shop_id,axis,from_value,to_value,reason,recorded_at) VALUES(?,?,?,?,?,?,?,?)',
      [this.newId(), id, order.shop_id, event.axis, event.from, event.to, reason.trim(), n.updated_at]);
    if (event.axis === 'payment') {
      const version = (await this.db.first<{ user_version: number }>('PRAGMA user_version'))!.user_version;
      if (version >= FINANCIAL_LOCK_MIGRATION.version) await recordFinancialEvidence(this.db, { ...n });
    }
  }
}
