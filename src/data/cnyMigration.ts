import { DomainError } from '../domain/model.ts';
import type { SchemaPort } from './noticeCompatibility.ts';

// Frozen v13 table definitions with only the CNY checks extended. The
// associated indexes and triggers come from the same trusted v13 schema.
const TABLES = {
  shops: `CREATE TABLE shops (
 id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
 default_currency TEXT NOT NULL DEFAULT 'HKD' CHECK(default_currency IN ('HKD','CNY','TWD','JPY','KRW')), currency_revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(currency_revision)='integer' AND currency_revision>0));`,
  orders: `CREATE TABLE orders (
 id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL REFERENCES shops(id),
 order_number TEXT NOT NULL UNIQUE, creation_request_id TEXT NOT NULL UNIQUE,
 buyer_identifier TEXT NOT NULL CHECK(length(trim(buyer_identifier))>0),
 shop_name_snapshot TEXT NOT NULL, shop_description_snapshot TEXT NOT NULL,
 order_status TEXT NOT NULL CHECK(order_status IN ('active','cancelled')),
 payment_status TEXT NOT NULL CHECK(payment_status IN ('unpaid','paid','refunded')),
 fulfillment_status TEXT NOT NULL CHECK(fulfillment_status IN ('pending','shipped','handed_over')),
 currency TEXT NOT NULL DEFAULT 'HKD' CHECK(currency IN ('HKD','CNY','TWD','JPY','KRW')),
 minor_unit_digits INTEGER NOT NULL DEFAULT 2 CHECK(typeof(minor_unit_digits)='integer' AND ((currency IN ('HKD','CNY','TWD') AND minor_unit_digits=2) OR (currency IN ('JPY','KRW') AND minor_unit_digits=0))),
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
);`,
  catalog_products: `CREATE TABLE catalog_products (
 id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL REFERENCES shops(id),
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 unit_price_cents INTEGER NOT NULL CHECK(typeof(unit_price_cents)='integer' AND unit_price_cents BETWEEN 0 AND 9007199254740991),
 currency TEXT NOT NULL DEFAULT 'HKD' CHECK(currency IN ('HKD','CNY','TWD','JPY','KRW')),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);`,
} as const;
const INDEXES_AND_TRIGGERS = `
CREATE INDEX orders_shop_created ON orders(shop_id,created_at DESC,order_number DESC);
CREATE INDEX orders_shop_status ON orders(shop_id,order_status,payment_status,fulfillment_status);
CREATE INDEX catalog_products_shop_name ON catalog_products(shop_id,name COLLATE NOCASE,id);
CREATE INDEX catalog_products_shop_currency ON catalog_products(shop_id,currency,name COLLATE NOCASE,id);
CREATE TRIGGER financial_lock_permanent BEFORE UPDATE ON orders
 WHEN OLD.financial_locked_at IS NOT NULL AND NEW.financial_locked_at IS NOT OLD.financial_locked_at
 BEGIN SELECT RAISE(ABORT,'financial lock is permanent'); END;
CREATE TRIGGER locked_order_snapshot BEFORE UPDATE ON orders
 WHEN (OLD.financial_locked_at IS NOT NULL OR OLD.order_status='cancelled' OR OLD.payment_status='refunded')
 AND (NEW.buyer_identifier!=OLD.buyer_identifier OR NEW.subtotal_cents!=OLD.subtotal_cents
 OR NEW.discount_cents!=OLD.discount_cents OR NEW.shipping_cents!=OLD.shipping_cents OR NEW.total_cents!=OLD.total_cents
 OR NEW.shipping_method!=OLD.shipping_method OR NEW.note!=OLD.note
 OR NEW.shop_name_snapshot!=OLD.shop_name_snapshot OR NEW.shop_description_snapshot!=OLD.shop_description_snapshot)
 BEGIN SELECT RAISE(ABORT,'order snapshot is locked'); END;
CREATE TRIGGER order_currency_immutable BEFORE UPDATE OF currency,minor_unit_digits ON orders
 WHEN NEW.currency IS NOT OLD.currency OR NEW.minor_unit_digits IS NOT OLD.minor_unit_digits
 BEGIN SELECT RAISE(ABORT,'order currency is immutable'); END;
`;

export const CNY_MIGRATION = { version: 14, sql: '', async prepare(db: SchemaPort) {
  // This trusted table rebuild needs its own connection-scoped transaction.
  // No data is written by the caller while foreign key checks are paused.
  const enabled = (await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0]?.foreign_keys === 1;
  try {
    await db.exec('PRAGMA foreign_keys=OFF;');
    if ((await db.all<{ foreign_keys: number }>('PRAGMA foreign_keys'))[0]?.foreign_keys !== 0) throw new Error('Foreign key mode did not change');
    await db.exec('BEGIN IMMEDIATE;');
    try {
      const version = (await db.all<{ user_version: number }>('PRAGMA user_version'))[0]?.user_version;
      if (version === 13) {
        const [integrity] = await db.all<{ integrity_check: string }>('PRAGMA integrity_check(1)');
        if (integrity?.integrity_check !== 'ok' || (await db.all(
          "SELECT 1 FROM drafts WHERE json_extract(payload,'$.version')=3 AND json_extract(payload,'$.currency')='CNY' LIMIT 1",
        )).length) throw new Error('Invalid v13 currency evidence');
        for (const name of Object.keys(TABLES) as (keyof typeof TABLES)[]) {
          const names = COLUMN_NAMES[name];
          const columns = await db.all<{ name: string }>(`PRAGMA main.table_info(${name})`);
          if (columns.map(column => column.name).join(',') !== names) throw new Error('Unexpected v13 table columns');
          await db.exec(`CREATE TEMP TABLE v14_${name} AS SELECT rowid AS saved_rowid,${names} FROM main.${name};
DROP TABLE main.${name};
${TABLES[name]}
INSERT INTO main.${name}(rowid,${names}) SELECT saved_rowid,${names} FROM temp.v14_${name} ORDER BY saved_rowid;`);
          const original = `SELECT * FROM temp.v14_${name}`, copy = `SELECT rowid,${names} FROM main.${name}`;
          if ((await db.all(`SELECT 1 FROM (${original} EXCEPT ${copy}) LIMIT 1`)).length ||
            (await db.all(`SELECT 1 FROM (${copy} EXCEPT ${original}) LIMIT 1`)).length) throw new Error('Currency table copy changed rows');
          await db.exec(`DROP TABLE temp.v14_${name};`);
        }
        await db.exec(INDEXES_AND_TRIGGERS);
        if ((await db.all('PRAGMA foreign_key_check')).length) throw new Error('Foreign key check failed');
        await db.exec('PRAGMA user_version=14;');
      } else if (version !== 14) throw new Error('Invalid currency schema version');
      await db.exec('COMMIT;');
    } catch (cause) {
      await db.exec('ROLLBACK;');
      throw cause;
    }
  } catch {
    throw new DomainError('currency_migration', '資料無法安全升級，原有資料未變更。請保留備份並聯絡支援。');
  } finally {
    if (enabled) await db.exec('PRAGMA foreign_keys=ON;');
  }
} };

const COLUMN_NAMES = {
  shops: 'id,name,description,updated_at,default_currency,currency_revision',
  orders: 'id,shop_id,order_number,creation_request_id,buyer_identifier,shop_name_snapshot,shop_description_snapshot,order_status,payment_status,fulfillment_status,currency,minor_unit_digits,shipping_method,subtotal_cents,discount_cents,shipping_cents,total_cents,note,financial_locked_at,paid_at,refunded_at,refunded_amount_cents,fulfilled_at,cancelled_at,created_at,updated_at,revision',
  catalog_products: 'id,shop_id,name,unit_price_cents,currency,revision,created_at,updated_at',
} as const;
