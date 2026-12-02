import { DomainError } from '../domain/model.ts';
import type { SchemaPort } from './noticeCompatibility.ts';
import { PAYMENT_LINK_MIGRATION } from './paymentLinkMigration.ts';
import { NOTICE_MIGRATION } from './noticeMigration.ts';
import { CATALOG_MIGRATION } from './catalogMigration.ts';

// Trusted source DDL only; never execute SQL read from the database/backup.
const ddl = (source: string, name: string) => {
  const match = source.match(new RegExp(`CREATE TABLE ${name} \\([\\s\\S]*?\\n\\);`));
  if (!match) throw new Error('Missing trusted v13 table definition');
  return match[0];
};
const CHILDREN = ['order_items', 'status_history', 'creation_ledger', 'order_payment_snapshots', 'notice_preferences', 'notice_files'] as const;
const COPIED = ['orders', ...CHILDREN, 'catalog_products'] as const;
const ORDER_DDL = `CREATE TABLE orders (
 id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL REFERENCES shops(id),
 order_number TEXT NOT NULL UNIQUE, creation_request_id TEXT NOT NULL UNIQUE,
 buyer_identifier TEXT NOT NULL CHECK(length(trim(buyer_identifier))>0),
 shop_name_snapshot TEXT NOT NULL, shop_description_snapshot TEXT NOT NULL,
 order_status TEXT NOT NULL CHECK(order_status IN ('active','cancelled')),
 payment_status TEXT NOT NULL CHECK(payment_status IN ('unpaid','paid','refunded')),
 fulfillment_status TEXT NOT NULL CHECK(fulfillment_status IN ('pending','shipped','handed_over')),
 currency TEXT NOT NULL DEFAULT 'HKD' CHECK(currency IN ('HKD','TWD','JPY','KRW')),
 minor_unit_digits INTEGER NOT NULL DEFAULT 2 CHECK(typeof(minor_unit_digits)='integer' AND ((currency IN ('HKD','TWD') AND minor_unit_digits=2) OR (currency IN ('JPY','KRW') AND minor_unit_digits=0))),
 shipping_method TEXT NOT NULL CHECK(shipping_method IN ('included','sf_collect','pickup','custom')),
 subtotal_cents INTEGER NOT NULL CHECK(typeof(subtotal_cents)='integer' AND subtotal_cents<=9007199254740991 AND subtotal_cents>=0),
 discount_cents INTEGER NOT NULL CHECK(typeof(discount_cents)='integer' AND discount_cents<=9007199254740991 AND discount_cents>=0 AND discount_cents<=subtotal_cents),
 shipping_cents INTEGER NOT NULL CHECK(typeof(shipping_cents)='integer' AND shipping_cents<=9007199254740991 AND shipping_cents>=0),
 total_cents INTEGER NOT NULL CHECK(typeof(total_cents)='integer' AND total_cents<=9007199254740991 AND total_cents>0 AND total_cents=subtotal_cents-discount_cents+shipping_cents),
 note TEXT NOT NULL, financial_locked_at TEXT, paid_at TEXT, refunded_at TEXT, refunded_amount_cents INTEGER CHECK(refunded_amount_cents IS NULL OR (typeof(refunded_amount_cents)='integer' AND refunded_amount_cents BETWEEN 0 AND 9007199254740991)),
 fulfilled_at TEXT, cancelled_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 UNIQUE(id,shop_id),
 CHECK(shipping_method='custom' OR shipping_cents=0),
 CHECK(payment_status='unpaid' OR financial_locked_at IS NOT NULL),
 CHECK(payment_status!='refunded' OR (refunded_at IS NOT NULL AND refunded_amount_cents=total_cents)),
 CHECK(order_status!='cancelled' OR (fulfillment_status='pending' AND payment_status IN ('unpaid','refunded'))),
 CHECK(fulfillment_status='pending' OR (financial_locked_at IS NOT NULL AND payment_status IN ('paid','refunded'))),
 CHECK(fulfillment_status!='handed_over' OR shipping_method='pickup'),
 CHECK(fulfillment_status!='shipped' OR shipping_method!='pickup')
);
CREATE TABLE order_items (
 id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL, shop_id TEXT NOT NULL,
 position INTEGER NOT NULL CHECK(position>=0), name_snapshot TEXT NOT NULL CHECK(length(trim(name_snapshot))>0),
 quantity INTEGER NOT NULL CHECK(typeof(quantity)='integer' AND quantity BETWEEN 1 AND 999),
 unit_price_cents INTEGER NOT NULL CHECK(typeof(unit_price_cents)='integer' AND unit_price_cents BETWEEN 0 AND 9007199254740991 AND unit_price_cents>=0),
 line_total_cents INTEGER NOT NULL CHECK(typeof(line_total_cents)='integer' AND line_total_cents BETWEEN 0 AND 9007199254740991 AND line_total_cents=unit_price_cents*quantity),
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id), UNIQUE(order_id,position)
);
CREATE TABLE status_history (
 id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL, shop_id TEXT NOT NULL,
 axis TEXT NOT NULL CHECK(axis IN ('order','payment','fulfillment')),
 from_value TEXT NOT NULL, to_value TEXT NOT NULL, reason TEXT NOT NULL, recorded_at TEXT NOT NULL,
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id)
);
CREATE TABLE creation_ledger (
 event_id TEXT PRIMARY KEY NOT NULL, order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
 allocated_number INTEGER NOT NULL UNIQUE, created_at TEXT NOT NULL
);`;
const GUARDS = `CREATE TRIGGER financial_lock_permanent BEFORE UPDATE ON orders
 WHEN OLD.financial_locked_at IS NOT NULL AND NEW.financial_locked_at IS NOT OLD.financial_locked_at
 BEGIN SELECT RAISE(ABORT,'financial lock is permanent'); END;
CREATE TRIGGER locked_order_snapshot BEFORE UPDATE ON orders
 WHEN (OLD.financial_locked_at IS NOT NULL OR OLD.order_status='cancelled' OR OLD.payment_status='refunded')
 AND (NEW.buyer_identifier!=OLD.buyer_identifier OR NEW.subtotal_cents!=OLD.subtotal_cents
 OR NEW.discount_cents!=OLD.discount_cents OR NEW.shipping_cents!=OLD.shipping_cents OR NEW.total_cents!=OLD.total_cents
 OR NEW.shipping_method!=OLD.shipping_method OR NEW.note!=OLD.note
 OR NEW.shop_name_snapshot!=OLD.shop_name_snapshot OR NEW.shop_description_snapshot!=OLD.shop_description_snapshot)
 BEGIN SELECT RAISE(ABORT,'order snapshot is locked'); END;
CREATE TRIGGER locked_items_insert BEFORE INSERT ON order_items
 WHEN EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND (financial_locked_at IS NOT NULL OR order_status='cancelled' OR payment_status='refunded'))
 BEGIN SELECT RAISE(ABORT,'items are locked'); END;
CREATE TRIGGER locked_items_update BEFORE UPDATE ON order_items
 WHEN EXISTS(SELECT 1 FROM orders WHERE id=OLD.order_id AND (financial_locked_at IS NOT NULL OR order_status='cancelled' OR payment_status='refunded'))
 OR EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND (financial_locked_at IS NOT NULL OR order_status='cancelled' OR payment_status='refunded'))
 BEGIN SELECT RAISE(ABORT,'items are locked'); END;
CREATE TRIGGER locked_items_delete BEFORE DELETE ON order_items
 WHEN EXISTS(SELECT 1 FROM orders WHERE id=OLD.order_id AND (financial_locked_at IS NOT NULL OR order_status='cancelled' OR payment_status='refunded'))
 BEGIN SELECT RAISE(ABORT,'items are locked'); END;

CREATE TRIGGER order_currency_immutable BEFORE UPDATE OF currency,minor_unit_digits ON orders
 WHEN NEW.currency IS NOT OLD.currency OR NEW.minor_unit_digits IS NOT OLD.minor_unit_digits
 BEGIN SELECT RAISE(ABORT,'order currency is immutable'); END;
CREATE TRIGGER payment_currency_insert BEFORE INSERT ON order_payment_snapshots
 WHEN NEW.kind NOT IN ('bank','payment_link') AND EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND currency!='HKD')
 BEGIN SELECT RAISE(ABORT,'payment currency mismatch'); END;
CREATE TRIGGER payment_currency_update BEFORE UPDATE ON order_payment_snapshots
 WHEN NEW.kind NOT IN ('bank','payment_link') AND EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND currency!='HKD')
 BEGIN SELECT RAISE(ABORT,'payment currency mismatch'); END;
CREATE TRIGGER item_sum_safe_insert BEFORE INSERT ON order_items
 WHEN NEW.line_total_cents>9007199254740991-coalesce((SELECT sum(line_total_cents) FROM order_items WHERE order_id=NEW.order_id),0)
 BEGIN SELECT RAISE(ABORT,'item sum exceeds safe range'); END;
CREATE TRIGGER item_sum_safe_update BEFORE UPDATE ON order_items
 WHEN NEW.line_total_cents>9007199254740991-coalesce((SELECT sum(line_total_cents) FROM order_items WHERE order_id=NEW.order_id AND id!=OLD.id),0)
 BEGIN SELECT RAISE(ABORT,'item sum exceeds safe range'); END;
`;
export const CURRENCY_MIGRATION = { version: 13, sql: '', async prepare(db: SchemaPort) {
  try {
    // SQLite evaluates the original 64-bit integers before the JS adapter can
    // round them. Any inconsistency aborts the caller's migration transaction.
    await db.exec(`CREATE TEMP TABLE v13_guard (violations INTEGER CHECK(violations=0));
INSERT INTO v13_guard SELECT count(*) FROM orders o WHERE
 subtotal_cents>9007199254740991 OR discount_cents>9007199254740991 OR shipping_cents>9007199254740991 OR total_cents>9007199254740991
 OR refunded_amount_cents>9007199254740991
 OR subtotal_cents!=(SELECT coalesce(sum(line_total_cents),0) FROM order_items WHERE order_id=o.id)
 OR (SELECT count(*) FROM order_items WHERE order_id=o.id) NOT BETWEEN 1 AND 20;
INSERT INTO v13_guard SELECT count(*) FROM order_items WHERE unit_price_cents>9007199254740991 OR line_total_cents>9007199254740991;
INSERT INTO v13_guard SELECT count(*) FROM catalog_products WHERE unit_price_cents>9007199254740991;
DROP TABLE v13_guard;`);
    for (const name of COPIED) await db.exec(`CREATE TEMP TABLE v13_${name} AS SELECT rowid AS v13_rowid,* FROM main.${name};`);
    // Remove only tables whose FK points to orders. Parents are dropped last,
    // with foreign_keys still enabled throughout the transaction.
    for (const name of [...CHILDREN].reverse()) await db.exec(`DROP TABLE main.${name};`);
    await db.exec('DROP TABLE main.orders; DROP TABLE main.catalog_products;');
    await db.exec(ORDER_DDL);
    await db.exec(ddl(PAYMENT_LINK_MIGRATION.sql, 'order_payment_snapshots'));
    await db.exec(ddl(NOTICE_MIGRATION.sql, 'notice_preferences') + `
ALTER TABLE notice_preferences ADD COLUMN output_locale TEXT NOT NULL DEFAULT 'zh-HK' CHECK(output_locale IN ('zh-HK','en'));
ALTER TABLE notice_preferences ADD COLUMN hide_branding INTEGER NOT NULL DEFAULT 0 CHECK(hide_branding IN (0,1));`);
    await db.exec(ddl(NOTICE_MIGRATION.sql, 'notice_files') + `
ALTER TABLE notice_files ADD COLUMN locale TEXT NOT NULL DEFAULT 'zh-HK' CHECK(locale IN ('zh-HK','en'));
ALTER TABLE notice_files ADD COLUMN branding TEXT NOT NULL DEFAULT 'Made with OrderMori' CHECK(branding IN ('','Made with OrderMori'));`);
    await db.exec(ddl(CATALOG_MIGRATION.sql, 'catalog_products').replace("unit_price_cents>=0", "unit_price_cents BETWEEN 0 AND 9007199254740991").replace('revision INTEGER', "currency TEXT NOT NULL DEFAULT 'HKD' CHECK(currency IN ('HKD','TWD','JPY','KRW')),\n revision INTEGER"));
    for (const name of COPIED) {
      const columns = (await db.all<{ name: string }>(`PRAGMA temp.table_info(v13_${name})`)).map(c => c.name).filter(c => c !== 'v13_rowid');
      if (columns.some(c => !/^[a-z_][a-z0-9_]*$/.test(c))) throw new Error('Invalid historical columns');
      const names = columns.join(',');
      await db.exec(`INSERT INTO main.${name}(rowid,${names}) SELECT v13_rowid,${names} FROM temp.v13_${name} ORDER BY v13_rowid;`);
      await db.exec(`CREATE TEMP TABLE v13_guard (violations INTEGER CHECK(violations=0));
INSERT INTO v13_guard SELECT count(*) FROM (SELECT ${names} FROM main.${name} EXCEPT SELECT ${names} FROM temp.v13_${name});
INSERT INTO v13_guard SELECT count(*) FROM (SELECT ${names} FROM temp.v13_${name} EXCEPT SELECT ${names} FROM main.${name});
DROP TABLE v13_guard; DROP TABLE temp.v13_${name};`);
    }
    await db.exec(`ALTER TABLE shops ADD COLUMN default_currency TEXT NOT NULL DEFAULT 'HKD' CHECK(default_currency IN ('HKD','TWD','JPY','KRW'));
ALTER TABLE shops ADD COLUMN currency_revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(currency_revision)='integer' AND currency_revision>0);
CREATE INDEX orders_shop_created ON orders(shop_id,created_at DESC,order_number DESC);
CREATE INDEX orders_shop_status ON orders(shop_id,order_status,payment_status,fulfillment_status);
CREATE INDEX history_order_time ON status_history(order_id,recorded_at);
CREATE INDEX notice_files_order ON notice_files(order_id,created_at DESC);
CREATE INDEX catalog_products_shop_name ON catalog_products(shop_id,name COLLATE NOCASE,id);
CREATE INDEX catalog_products_shop_currency ON catalog_products(shop_id,currency,name COLLATE NOCASE,id);`);
    await db.exec(GUARDS);
    // Reinstall the shipped guards from trusted source, after copying locked rows.
    await db.exec(PAYMENT_LINK_MIGRATION.sql.slice(PAYMENT_LINK_MIGRATION.sql.indexOf('CREATE TRIGGER locked_payment_insert'), PAYMENT_LINK_MIGRATION.sql.indexOf('CREATE TRIGGER payment_link_default_insert')));
    await db.exec(NOTICE_MIGRATION.sql.slice(NOTICE_MIGRATION.sql.indexOf('CREATE TRIGGER notice_file_immutable')));
    await db.exec(`CREATE TEMP TABLE v13_guard (violations INTEGER CHECK(violations=0));
INSERT INTO v13_guard SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE v13_guard;`);
  } catch {
    // No business values, URLs or failing SQL in diagnostics.
    throw new DomainError('currency_migration', '資料無法安全升級，原有資料未變更。請保留備份並聯絡支援。');
  }
} };
