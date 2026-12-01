// Forward-only v12. Caller owns the migration transaction; foreign keys stay ON.
// Preserve payload bytes and reinstall guards only after copying locked history.
export const PAYMENT_LINK_MIGRATION = { version: 12, sql: `
CREATE TEMP TABLE v12_payment_methods AS SELECT * FROM main.payment_methods;
CREATE TEMP TABLE v12_order_payment_snapshots AS SELECT * FROM main.order_payment_snapshots;
CREATE TEMP TABLE v12_shop_payment_defaults AS SELECT * FROM main.shop_payment_defaults;
DROP TABLE main.shop_payment_defaults;
DROP TABLE main.order_payment_snapshots;
DROP TABLE main.payment_methods;
CREATE TABLE payment_methods (
 id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL REFERENCES shops(id), kind TEXT NOT NULL CHECK(kind IN ('fps','payme','alipayhk','wechat_pay_hk','bank','payment_link')),
 payload TEXT NOT NULL CHECK(json_valid(payload)), qr_asset_id TEXT, revision INTEGER NOT NULL CHECK(revision>0), updated_at TEXT NOT NULL,
 UNIQUE(shop_id,kind), UNIQUE(id,shop_id),
 CHECK(kind NOT IN ('bank','payment_link') OR qr_asset_id IS NULL),
 CHECK(kind!='payment_link' OR (json_type(payload)='object' AND json_type(payload,'$.paymentUrl') IS NULL)),
 FOREIGN KEY(qr_asset_id,shop_id,kind) REFERENCES payment_assets(id,shop_id,kind)
);
CREATE TABLE shop_payment_defaults (
 shop_id TEXT PRIMARY KEY NOT NULL REFERENCES shops(id), method_id TEXT NOT NULL,
 FOREIGN KEY(method_id,shop_id) REFERENCES payment_methods(id,shop_id)
);
CREATE TABLE order_payment_snapshots (
 order_id TEXT PRIMARY KEY NOT NULL, shop_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('fps','payme','alipayhk','wechat_pay_hk','bank','payment_link')),
 payload TEXT NOT NULL CHECK(json_valid(payload)), qr_asset_id TEXT,
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id),
 FOREIGN KEY(qr_asset_id,shop_id,kind) REFERENCES payment_assets(id,shop_id,kind),
 CHECK(kind NOT IN ('bank','payment_link') OR qr_asset_id IS NULL),
 CHECK(kind!='payment_link' OR (json_type(payload)='object' AND json_extract(payload,'$.version') IS 2 AND json_extract(payload,'$.kind') IS 'payment_link'))
);
INSERT INTO payment_methods SELECT * FROM temp.v12_payment_methods;
INSERT INTO order_payment_snapshots SELECT * FROM temp.v12_order_payment_snapshots;
INSERT INTO shop_payment_defaults SELECT * FROM temp.v12_shop_payment_defaults;
CREATE TEMP TABLE v12_data_guard (violations INTEGER CHECK(violations=0));
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM main.payment_methods EXCEPT SELECT * FROM temp.v12_payment_methods);
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM temp.v12_payment_methods EXCEPT SELECT * FROM main.payment_methods);
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM main.order_payment_snapshots EXCEPT SELECT * FROM temp.v12_order_payment_snapshots);
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM temp.v12_order_payment_snapshots EXCEPT SELECT * FROM main.order_payment_snapshots);
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM main.shop_payment_defaults EXCEPT SELECT * FROM temp.v12_shop_payment_defaults);
INSERT INTO temp.v12_data_guard SELECT count(*) FROM (SELECT * FROM temp.v12_shop_payment_defaults EXCEPT SELECT * FROM main.shop_payment_defaults);
DROP TABLE temp.v12_data_guard;
DROP TABLE temp.v12_payment_methods;
DROP TABLE temp.v12_order_payment_snapshots;
DROP TABLE temp.v12_shop_payment_defaults;
CREATE TRIGGER locked_payment_insert BEFORE INSERT ON order_payment_snapshots
 WHEN EXISTS(SELECT 1 FROM orders WHERE id=NEW.order_id AND (financial_locked_at IS NOT NULL OR order_status!='active' OR payment_status!='unpaid' OR fulfillment_status!='pending'))
 BEGIN SELECT RAISE(ABORT,'payment snapshot is locked'); END;
CREATE TRIGGER locked_payment_update BEFORE UPDATE ON order_payment_snapshots
 WHEN EXISTS(SELECT 1 FROM orders WHERE id IN (OLD.order_id,NEW.order_id) AND (financial_locked_at IS NOT NULL OR order_status!='active' OR payment_status!='unpaid' OR fulfillment_status!='pending'))
 BEGIN SELECT RAISE(ABORT,'payment snapshot is locked'); END;
CREATE TRIGGER locked_payment_delete BEFORE DELETE ON order_payment_snapshots
 WHEN EXISTS(SELECT 1 FROM orders WHERE id=OLD.order_id AND (financial_locked_at IS NOT NULL OR order_status!='active' OR payment_status!='unpaid' OR fulfillment_status!='pending'))
 BEGIN SELECT RAISE(ABORT,'payment snapshot is locked'); END;
CREATE TRIGGER payment_link_default_insert BEFORE INSERT ON shop_payment_defaults
 WHEN EXISTS(SELECT 1 FROM payment_methods WHERE id=NEW.method_id AND shop_id=NEW.shop_id AND kind='payment_link')
 BEGIN SELECT RAISE(ABORT,'payment link cannot be default'); END;
CREATE TRIGGER payment_link_default_update BEFORE UPDATE ON shop_payment_defaults
 WHEN EXISTS(SELECT 1 FROM payment_methods WHERE id=NEW.method_id AND shop_id=NEW.shop_id AND kind='payment_link')
 BEGIN SELECT RAISE(ABORT,'payment link cannot be default'); END;
CREATE TRIGGER payment_link_default_method BEFORE UPDATE OF kind ON payment_methods
 WHEN NEW.kind='payment_link' AND EXISTS(SELECT 1 FROM shop_payment_defaults WHERE method_id=OLD.id AND shop_id=OLD.shop_id)
 BEGIN SELECT RAISE(ABORT,'payment link cannot be default'); END;
CREATE TEMP TABLE v12_foreign_key_guard (violations INTEGER CHECK(violations=0));
INSERT INTO temp.v12_foreign_key_guard SELECT count(*) FROM pragma_foreign_key_check;
DROP TABLE temp.v12_foreign_key_guard;
` };
