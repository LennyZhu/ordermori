import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Buffer } from 'node:buffer';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { OrderStore } from '../src/data/store.ts';
import { blankInput } from '../src/domain/model.ts';
import { getMinorUnitDigits } from '../src/domain/staged/currency.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { linkDraftSelection } from '../src/data/paymentLinkData.ts';
import { readBackupData, validateDataAsync, checkSchema, migrateInspected, replaceData, replaceCurrencyData, assertProductionRestoreData, TABLES } from '../src/backup/data.ts';
import { MIGRATIONS } from '../src/data/migrations.ts';
import { writeArchive, inspectArchive, copyEntry } from '../src/backup/archive.ts';
import { parseManifest, verifySummary } from '../src/backup/manifest.ts';
import * as archive from '../src/backup/archive.ts';
import * as schemaDiagnostics from '../src/backup/schemaDiagnostics.ts';
import * as model from '../src/domain/model.ts';
import { port, fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { assertLegacyValues } from './helpers/v13-legacy.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),sha256=async text=>hash(text);
const reference=async()=>{const db=new DatabaseSync(':memory:');return {db:port(db),close:async()=>db.close()};};
const source=bytes=>({size:bytes.length,read:async(o,n)=>new Uint8Array(bytes.subarray(o,o+n))});
const rows=db=>Object.fromEntries(TABLES.map(t=>[t,db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
async function setup(currency='HKD') {
  const dir=mkdtempSync(join(tmpdir(),'ordermori-b1b-')),db=new DatabaseSync(join(dir,'live.sqlite')),adapter=port(db);
  const store=new OrderStore(adapter,randomUUID,()=>DATE,undefined,undefined,{nonce:randomUUID,nowMs:()=>0,sha256});await store.initialize();
  const shop=await store.getShopCurrency();await store.saveShopCurrency(shop.shopId,shop.revision,currency);
  return {dir,db,adapter,store,close(){db.close();rmSync(dir,{recursive:true,force:true});}};
}
async function seed(f,currency) {
  const method=await f.store.savePaymentLinkMethod({serviceName:'Synthetic checkout',accountName:'',confirmed:true},null),d=await f.store.openCurrencyDraft();
  const input={version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...blankInput('a'),buyer:'Synthetic',items:[{id:'a',name:'A',quantity:'2',price:currency==='JPY'||currency==='KRW'?'3000':'30.00'}],
    payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/pay?sig=synthetic+%2B&n=1&n=2#token'}}};
  const review=await f.store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},input),confirmed=await f.store.confirmPaymentLinkReview(review.reviewId);
  await f.store.createCurrencyOrder(d.requestId,input,{paymentLinkConfirmationToken:confirmed.confirmationToken});
  const draft=await f.store.openCurrencyDraft();await f.store.saveCurrencyDraft(draft.requestId,1,{version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...draft.input,payment:linkDraftSelection(method,'https://')}});
  await f.store.saveCurrencyProduct({version:1,currency,minorUnitDigits:getMinorUnitDigits(currency),name:'Synthetic product',price:'100'});
}
async function pack(f,version=13,extraFiles=[]) {
  const snapshot=join(f.dir,randomUUID()+'.sqlite');f.db.prepare('VACUUM INTO ?').run(snapshot);
  const data=await readBackupData(f.adapter,sha256),summary=await validateDataAsync(data,sha256);
  const files=[['data.sqlite',readFileSync(snapshot)],...extraFiles];
  const manifest={format:'OrderMori',version:1,createdAt:DATE,schemaVersion:version,summary:{...summary,schemaVersion:version},files:files.map(([path,b])=>({path,size:b.length,sha256:hash(b)}))};
  const chunks=[];await writeArchive([['manifest.json',Buffer.from(JSON.stringify(manifest))],...files].map(([path,b])=>({path,source:source(b)})),{write:async b=>chunks.push(Buffer.from(b))});
  return Buffer.concat(chunks);
}
async function inspect(bytes,dir) {
  const src=source(bytes),entries=await inspectArchive(src),out={};
  for(const entry of entries){const chunks=[];await copyEntry(src,entry,{write:async b=>chunks.push(Buffer.from(b))});out[entry.path]=Buffer.concat(chunks);}
  const manifest=parseManifest(out['manifest.json'].toString(),entries);
  for(const file of manifest.files) assert.equal(hash(out[file.path]),file.sha256);
  const path=join(dir,randomUUID()+'.sqlite');writeFileSync(path,out['data.sqlite']);const db=new DatabaseSync(path);
  try { assert.equal(await checkSchema(port(db),reference),manifest.schemaVersion);await migrateInspected(port(db));const data=await readBackupData(port(db),sha256);verifySummary(manifest,await validateDataAsync(data,sha256));return data; }
  finally{db.close();}
}
for(const currency of ['HKD','TWD','JPY','KRW']) test(`[B1B real ZIP] ${currency} v13 archive and controlled replacement preserve all monetary rows, raw URL and draft text`,async()=>{
  const f=await setup(currency),target=await setup();try{
    await seed(f,currency);const before=await readBackupData(f.adapter,sha256),bytes=await pack(f),data=await inspect(bytes,target.dir);
    assert.deepEqual(data,before);await replaceCurrencyData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256);
    const after=await readBackupData(target.adapter,sha256);
    for(const table of ['orders','order_items','order_payment_snapshots','catalog_products','drafts','notice_files']) assert.deepEqual(after[table],before[table]);
    assert.equal(after.orders[0].currency,currency);assert.equal(JSON.parse(after.drafts[0].payload).input.payment.paymentUrl,'https://');
    if(currency==='HKD') assert.doesNotThrow(()=>assertProductionRestoreData(data));
    else {
      const untouched=rows(target.db);await assert.rejects(replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256));assert.deepEqual(rows(target.db),untouched);
    }
  }finally{f.close();target.close();}
});
for(const version of [10,11,12]) test(`[B1B real old ZIP] v${version} -> v13 preserves original values and V1 payment snapshot bytes`,async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ordermori-b1b-old-')),f=await fixture(version,false,join(dir,'live.sqlite')),target=await setup();
  try {
    f.dir=dir;await order(f);const before=rows(f.db),bytes=await pack(f,version),data=await inspect(bytes,target.dir);
    for(const table of TABLES) assertLegacyValues(data[table],before[table]);
    await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256);
    assert.deepEqual(rows(target.db).order_payment_snapshots,before.order_payment_snapshots);
    assert.equal(target.db.prepare('PRAGMA user_version').get().user_version,13);
  }finally{f.db.close();rmSync(dir,{recursive:true,force:true});target.close();}
});
for(const defect of ['precision','bindingCurrency','bindingAmount','productCurrency','unsafe','financial']) test(`[B1B real ZIP rejection] ${defect} passes ZIP hashes but cannot change target data/root`,async()=>{
  const f=await setup('JPY'),target=await setup();try{
    await seed(f,'JPY');const before=rows(target.db);
    f.db.exec('PRAGMA ignore_check_constraints=ON');
    if(defect==='precision') {
      const sql=f.db.prepare("SELECT sql FROM sqlite_schema WHERE name='order_currency_immutable'").get().sql;
      f.db.exec('DROP TRIGGER order_currency_immutable; UPDATE orders SET minor_unit_digits=2;');f.db.exec(sql);
    }
    if(defect==='bindingCurrency'||defect==='bindingAmount') {
      const row=f.db.prepare('SELECT * FROM order_payment_snapshots').get(),p=JSON.parse(row.payload);
      if(defect==='bindingCurrency') {p.confirmation.currency='KRW';} else p.confirmation.totalMinor++;
      f.db.prepare('UPDATE order_payment_snapshots SET payload=?').run(JSON.stringify(p));
    }
    if(defect==='productCurrency') f.db.exec("UPDATE catalog_products SET currency='USD'");
    if(defect==='unsafe') f.db.exec('UPDATE catalog_products SET unit_price_cents=9007199254740992');
    if(defect==='financial') f.db.prepare("INSERT INTO status_history VALUES(?,?,?,'payment','unpaid','paid','Synthetic',?)").run(randomUUID(),f.db.prepare('SELECT id FROM orders').get().id,f.db.prepare('SELECT id FROM shops').get().id,DATE);
    f.db.exec('PRAGMA ignore_check_constraints=OFF');
    // Build a malicious but correctly hashed archive without trusting its data.
    const snapshot=join(f.dir,'malicious.sqlite');f.db.prepare('VACUUM INTO ?').run(snapshot);const b=readFileSync(snapshot),manifest={format:'OrderMori',version:1,createdAt:DATE,schemaVersion:13,summary:{orders:1,items:1,media:0,createdCount:1,profileId:'synthetic',schemaVersion:13},files:[{path:'data.sqlite',size:b.length,sha256:hash(b)}]};
    const chunks=[];await writeArchive([['manifest.json',Buffer.from(JSON.stringify(manifest))],['data.sqlite',b]].map(([path,bytes])=>({path,source:source(bytes)})),{write:async b=>chunks.push(Buffer.from(b))});
    await assert.rejects(inspect(Buffer.concat(chunks),target.dir));assert.deepEqual(rows(target.db),before);
  }finally{f.close();target.close();}
});
test('[B1B restore] failure after replacement rows restores target schema, business rows and media root',async()=>{
  const f=await setup('JPY'),target=await setup();try{
    await seed(f,'JPY');const data=await inspect(await pack(f),target.dir),before=rows(target.db),schema=target.db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all();
    await assert.rejects(replaceCurrencyData(target.adapter,data,randomUUID(),randomUUID(),DATE,async()=>{throw Error('Synthetic media activation failure');},sha256));
    assert.deepEqual(rows(target.db),before);assert.deepEqual(target.db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all(),schema);
  }finally{f.close();target.close();}
});
test('[B1B historical source, host SQLite] committed B1A backup checker rejects v13 before executing backup SQL',async()=>{
  const old=execFileSync('git',['show','697631697011d763a7ccdb084f3e68ea8cab2bdc:src/backup/data.ts'],{encoding:'utf8'});
  const exported={};runInNewContext(ts.transpileModule(old,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ESNext}}).outputText,{exports:exported,require:name=>{
    if(name.endsWith('/archive.ts'))return archive;
    if(name.endsWith('/migrations.ts'))return {MIGRATIONS:MIGRATIONS.filter(m=>m.version<=12),SCHEMA_VERSION:12};
    if(name.endsWith('/model.ts'))return model;
    if(name.endsWith('/schemaDiagnostics.ts'))return schemaDiagnostics;
    return {};
  }});
  const f=await setup();try{await assert.rejects(exported.checkSchema(f.adapter,reference),error=>error.code==='backup'&&/版本不支援/.test(error.message));}
  finally{f.close();}
});
test('[B1B native restore static boundary] non-HKD guard runs before target media directory creation',()=>{
  const source=readFileSync(new URL('../src/data/backupNative.ts',import.meta.url),'utf8').split('export async function restoreBackup')[1];
  assert.ok(source.indexOf('assertProductionRestoreData(data)')>=0);assert.ok(source.indexOf('assertProductionRestoreData(data)')<source.indexOf('await target.create'));
});
