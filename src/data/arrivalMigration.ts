const auditColumns = `
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 updated_at TEXT NOT NULL CHECK(length(updated_at) BETWEEN 1 AND 64)`;

export const ARRIVAL_MIGRATION = { version: 16, sql: `
CREATE UNIQUE INDEX item_order_shop_identity ON order_items(id,order_id,shop_id);
CREATE TABLE order_item_arrivals (
 item_id TEXT PRIMARY KEY NOT NULL,
 order_id TEXT NOT NULL,
 shop_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','arrived','out_of_stock')),
 ${auditColumns},
 FOREIGN KEY(item_id,order_id,shop_id) REFERENCES order_items(id,order_id,shop_id) ON DELETE CASCADE
);
CREATE INDEX arrivals_by_order ON order_item_arrivals(shop_id,order_id,status);
CREATE TABLE order_internal_notes (
 order_id TEXT PRIMARY KEY NOT NULL,
 shop_id TEXT NOT NULL,
 content TEXT NOT NULL CHECK(instr(content,char(0))=0 AND length(content)<=500),
 ${auditColumns},
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id) ON DELETE CASCADE
);
CREATE TABLE shop_arrival_settings (
 shop_id TEXT PRIMARY KEY NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 ${auditColumns}
);
` };
