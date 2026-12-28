import { validDay } from '../domain/businessDates.ts';
import { DomainError, countChars } from '../domain/model.ts';

export const BATCH_MIGRATION={version:25,sql:`
CREATE TABLE purchase_batches (
 id TEXT PRIMARY KEY NOT NULL,
 shop_id TEXT NOT NULL REFERENCES shops(id),
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),
 cutoff TEXT, expected_arrival TEXT,
 closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0,1)),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(revision)='integer' AND revision>=1),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 UNIQUE(id,shop_id),
 CHECK(cutoff IS NULL OR expected_arrival IS NULL OR cutoff<=expected_arrival)
);
CREATE INDEX batches_by_shop ON purchase_batches(shop_id,archived,updated_at DESC);
`};

export type BatchInput={name:string;cutoff:string|null;expected_arrival:string|null};
export type Batch=BatchInput & {id:string;shop_id:string;closed:0|1;archived:0|1;revision:number;created_at:string;updated_at:string};
export type BatchAction='close'|'reopen'|'archive'|'restore';

export function batchStatus(batch:Batch,today:string) {
  if(batch.archived)return 'archived';
  return batch.closed || (batch.cutoff && batch.cutoff<today)?'closed':'open';
}
export function validateBatch(input:BatchInput) {
  if(typeof input.name!=='string'||!input.name.trim()||countChars(input.name)>80||/[\x00-\x1f\x7f]/.test(input.name))
    throw new DomainError('validation','請填寫 1 至 80 個字符的批次名稱。');
  if((input.cutoff!==null&&!validDay(input.cutoff))||(input.expected_arrival!==null&&!validDay(input.expected_arrival)))
    throw new DomainError('validation','請選擇有效日期。');
  if(input.cutoff && input.expected_arrival && input.cutoff>input.expected_arrival)
    throw new DomainError('validation','預計到貨日期不能早於截單日期。');
}
export function batchConflict():never {
  throw new DomainError('conflict','批次已變更或不存在，請返回批次列表重新開啟。');
}

// Keep the link revision after unlinking to reject stale reassignments.
export const ORDER_BATCH_MIGRATION={version:26,sql:`
CREATE TABLE order_batches (
 order_id TEXT NOT NULL PRIMARY KEY,
 shop_id TEXT NOT NULL,
 batch_id TEXT,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id),
 FOREIGN KEY(batch_id,shop_id) REFERENCES purchase_batches(id,shop_id)
);
CREATE INDEX batch_orders ON order_batches(shop_id,batch_id);
`};
export type BatchRef=Pick<Batch,'id'|'revision'>;
export function batchRef({id,revision}:BatchRef):BatchRef {return {id,revision};}
export function unavailableBatch():never {
  throw new DomainError('conflict','批次已變更或已停止接單，請重新選擇。');
}
