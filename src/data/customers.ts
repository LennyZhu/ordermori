import { countChars, DomainError } from '../domain/model.ts';

export const CUSTOMER_MIGRATION = {version:18,sql:`
CREATE TABLE customers (
 id TEXT NOT NULL PRIMARY KEY, shop_id TEXT NOT NULL REFERENCES shops(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 contact TEXT NOT NULL CHECK(length(contact)<=200),
 note TEXT NOT NULL CHECK(length(note)<=500),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
 UNIQUE(id,shop_id)
);
CREATE TABLE order_customers (
 order_id TEXT NOT NULL PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL,
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id),
 FOREIGN KEY(customer_id,shop_id) REFERENCES customers(id,shop_id) ON DELETE RESTRICT
);
CREATE INDEX customer_orders ON order_customers(shop_id,customer_id);
`};

export interface CustomerInput {name:string; contact:string; note:string}
export interface Customer extends CustomerInput {
  id:string; shop_id:string; revision:number; created_at:string; updated_at:string;
}
export function validateCustomer({name,contact,note}:CustomerInput) {
  if (typeof name!=='string' || !name.trim() || name!==name.trim() || countChars(name)>120 ||
      typeof contact!=='string' || countChars(contact)>200 || typeof note!=='string' || countChars(note)>500 ||
      [name,contact,note].some(value=>value.includes('\0'))) {
    throw new DomainError('validation','請填寫客戶姓名（最多 120 字），聯絡資料限 200 字，內部備註限 500 字。');
  }
}
