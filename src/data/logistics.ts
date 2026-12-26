import { countChars } from '../domain/model.ts';

export const LOGISTICS_MIGRATION = { version:23, sql:`
CREATE TABLE order_logistics (
 order_id TEXT PRIMARY KEY NOT NULL,
 shop_id TEXT NOT NULL,
 carrier TEXT NOT NULL CHECK(length(carrier)<=60),
 tracking TEXT NOT NULL CHECK(length(tracking)<=100),
 recipient TEXT NOT NULL CHECK(length(recipient)<=80),
 phone TEXT NOT NULL CHECK(length(phone)<=40),
 address TEXT NOT NULL CHECK(length(address)<=500),
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 9007199254740991),
 updated_at TEXT NOT NULL CHECK(length(updated_at) BETWEEN 1 AND 64),
 FOREIGN KEY(order_id,shop_id) REFERENCES orders(id,shop_id) ON DELETE CASCADE
);
` };

export const logisticsLimits={carrier:60,tracking:100,recipient:80,phone:40,address:500};
export type LogisticsFields=Record<keyof typeof logisticsLimits,string>;
export const logisticsKeys=Object.keys(logisticsLimits) as (keyof LogisticsFields)[];
export const emptyLogistics:LogisticsFields={carrier:'',tracking:'',recipient:'',phone:'',address:''};

export function validLogistics(fields:Partial<Record<keyof LogisticsFields,unknown>>) {
  return logisticsKeys.every(key=>{
    const text=fields[key];
    if(typeof text!=='string' || text.trim()!==text || countChars(text)>logisticsLimits[key]) return false;
    return !Array.from(text).some(c=>(c.charCodeAt(0)<32 && !(key==='address' && c==='\n')) ||
      /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/u.test(c));
  });
}
export const hasLogistics=(fields:LogisticsFields)=>logisticsKeys.some(key=>!!fields[key].trim());
