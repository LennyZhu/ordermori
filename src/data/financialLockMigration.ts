import { recordFinancialEvidence } from './financialLockLedger.ts';
import type { DatabasePort } from './store.ts';

const DDL = `
CREATE TABLE financial_locks (
 request_id TEXT PRIMARY KEY NOT NULL CHECK(length(trim(request_id)) BETWEEN 1 AND 500),
 order_id TEXT NOT NULL UNIQUE CHECK(length(trim(order_id)) BETWEEN 1 AND 500),
 shop_id TEXT NOT NULL CHECK(length(trim(shop_id)) BETWEEN 1 AND 500),
 locked_at TEXT NOT NULL CHECK(length(locked_at) BETWEEN 1 AND 64),
 snapshot_hash TEXT NOT NULL CHECK(length(snapshot_hash)=64 AND snapshot_hash NOT GLOB '*[^a-f0-9]*')
);
CREATE TABLE financial_lock_events (
 request_id TEXT NOT NULL REFERENCES financial_locks(request_id),
 position INTEGER NOT NULL CHECK(typeof(position)='integer' AND position BETWEEN 0 AND 9007199254740991),
 event_id TEXT NOT NULL UNIQUE CHECK(length(trim(event_id)) BETWEEN 1 AND 500),
 from_value TEXT NOT NULL, to_value TEXT NOT NULL,
 recorded_at TEXT NOT NULL CHECK(length(recorded_at) BETWEEN 1 AND 64),
 event_hash TEXT NOT NULL CHECK(length(event_hash)=64 AND event_hash NOT GLOB '*[^a-f0-9]*'),
 PRIMARY KEY(request_id,position),
 CHECK((from_value='unpaid' AND to_value='paid') OR (from_value='paid' AND to_value IN ('unpaid','refunded')))
);
CREATE TRIGGER financial_evidence_lock_insert BEFORE INSERT ON financial_locks
 WHEN EXISTS(SELECT 1 FROM financial_locks WHERE request_id=NEW.request_id OR order_id=NEW.order_id)
 BEGIN SELECT RAISE(ABORT,'financial evidence already exists'); END;
CREATE TRIGGER financial_evidence_lock_update BEFORE UPDATE ON financial_locks
 BEGIN SELECT RAISE(ABORT,'financial evidence is permanent'); END;
CREATE TRIGGER financial_evidence_lock_delete BEFORE DELETE ON financial_locks
 BEGIN SELECT RAISE(ABORT,'financial evidence is permanent'); END;
CREATE TRIGGER financial_evidence_event_insert BEFORE INSERT ON financial_lock_events
 WHEN EXISTS(SELECT 1 FROM financial_lock_events WHERE event_id=NEW.event_id OR (request_id=NEW.request_id AND position=NEW.position))
 BEGIN SELECT RAISE(ABORT,'financial evidence already exists'); END;
CREATE TRIGGER financial_evidence_event_update BEFORE UPDATE ON financial_lock_events
 BEGIN SELECT RAISE(ABORT,'financial evidence is permanent'); END;
CREATE TRIGGER financial_evidence_event_delete BEFORE DELETE ON financial_lock_events
 BEGIN SELECT RAISE(ABORT,'financial evidence is permanent'); END;
CREATE TRIGGER order_financial_identity_insert BEFORE INSERT ON orders
 WHEN EXISTS(SELECT 1 FROM financial_locks WHERE request_id=NEW.creation_request_id OR order_id=NEW.id)
 BEGIN SELECT RAISE(ABORT,'order identity is already financially locked'); END;
`;

export const FINANCIAL_LOCK_MIGRATION = {
  version: 15,
  sql: '',
  async prepare(db: DatabasePort) {
    await db.exec(DDL);
    const orders = await db.all<Record<string, string | number | null>>('SELECT * FROM orders WHERE financial_locked_at IS NOT NULL');
    for (const order of orders) await recordFinancialEvidence(db, order, true);
  },
};
