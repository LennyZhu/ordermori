import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Buffer } from 'node:buffer';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { deflateSync } from 'node:zlib';
import ts from 'typescript';
import { OrderStore } from '../src/data/store.ts';
import { blankInput } from '../src/domain/model.ts';
import { getMinorUnitDigits } from '../src/domain/staged/currency.ts';
import { currencyOrderInput, currencyOrderToInput } from '../src/domain/currencyOrder.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { noticeSourceKey } from '../src/domain/notice.ts';
import { NOTICE_V3_RECEIPT_OFFSET, noticeV3ReceiptChunk } from '../src/domain/noticeV3Receipt.ts';
import { inspectNoticePixels, pngCrc } from '../src/domain/noticePixels.ts';
import { readNoticePngHeader } from '../src/domain/noticePng.ts';
import { linkDraftSelection } from '../src/data/paymentLinkData.ts';
import { readBackupData, validateDataAsync, checkSchema, migrateInspected, replaceData, mediaReferences, BASE_TABLES as TABLES } from '../src/backup/data.ts';
import { MIGRATIONS } from '../src/data/migrations.ts';
import { writeArchive, inspectArchive, copyEntry } from '../src/backup/archive.ts';
import { parseManifest, verifySummary } from '../src/backup/manifest.ts';
import { verifyBackupMedia } from '../src/backup/media.ts';
import * as archive from '../src/backup/archive.ts';
import * as schemaDiagnostics from '../src/backup/schemaDiagnostics.ts';
import * as model from '../src/domain/model.ts';
import { port, fixture, order, DATE } from './helpers/notice-bilingual.mjs';
import { assertLegacyValues } from './helpers/v13-legacy.mjs';
import { nativeBackupNode } from './helpers/backup-native-node.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),sha256=async text=>hash(text);
const B3_SHA = 'c550263102800016ccbb44b1ee75c00b89c2fcc7';
function committedExports(sha, file, resolveModule) {
  const old = execFileSync('git', ['show', `${sha}:${file}`], { encoding: 'utf8' }), exports = {};
  runInNewContext(ts.transpileModule(old, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } }).outputText,
    { exports, require: resolveModule });
  return exports;
}
const reference=async()=>{const db=new DatabaseSync(':memory:');return {db:port(db),close:async()=>db.close()};};
const source=bytes=>({size:bytes.length,read:async(o,n)=>new Uint8Array(bytes.subarray(o,o+n))});
const rows=db=>Object.fromEntries(TABLES.map(t=>[t,db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
async function setup(currency='HKD', version=26) {
  const dir=mkdtempSync(join(tmpdir(),'ordermori-b1b-')),path=join(dir,'live.sqlite');
  const db=version<26?(await fixture(version,false,path)).db:new DatabaseSync(path),adapter=port(db);
  const store=new OrderStore(adapter,randomUUID,()=>DATE,undefined,undefined,{nonce:randomUUID,nowMs:()=>0,sha256});if(version===26) await store.initialize();
  const shop=await store.getShopCurrency();await store.saveShopCurrency(shop.shopId,shop.revision,currency);
  return {dir,db,adapter,store,close(){db.close();rmSync(dir,{recursive:true,force:true});}};
}
async function seed(f,currency,options={}) {
  const method=await f.store.getPaymentLinkMethod() ?? await f.store.savePaymentLinkMethod({serviceName:'Synthetic checkout',accountName:'',confirmed:true},null),d=await f.store.openCurrencyDraft();
  const input={version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...blankInput('a'),buyer:'Synthetic',items:[{id:'a',name:'A',...options,quantity:'2',price:currency==='JPY'||currency==='KRW'?'3000':'30.00'}],
    payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/pay?sig=synthetic+%2B&n=1&n=2#token'}}};
  const review=await f.store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},input),confirmed=await f.store.confirmPaymentLinkReview(review.reviewId);
  const id = await f.store.createCurrencyOrder(d.requestId,input,{paymentLinkConfirmationToken:confirmed.confirmationToken});
  const draft=await f.store.openCurrencyDraft();await f.store.saveCurrencyDraft(draft.requestId,1,{version:3,currency,minorUnitDigits:getMinorUnitDigits(currency),input:{...draft.input,items:draft.input.items.map(row=>({...row,...options})),payment:linkDraftSelection(method,'https://')}});
  await f.store.saveCurrencyProduct({version:1,currency,minorUnitDigits:getMinorUnitDigits(currency),name:'Synthetic product',...options,price:'100'});
  return id;
}
async function pack(f,version=26,extraFiles=[]) {
  const snapshot=join(f.dir,randomUUID()+'.sqlite');f.db.prepare('VACUUM INTO ?').run(snapshot);
  const data=await readBackupData(f.adapter,sha256),summary=await validateDataAsync(data,sha256);
  const files=[['data.sqlite',readFileSync(snapshot)],...extraFiles];
  const manifest={format:'OrderMori',version:1,createdAt:DATE,schemaVersion:version,summary:{...summary,schemaVersion:version},files:files.map(([path,b])=>({path,size:b.length,sha256:hash(b)}))};
  const chunks=[];await writeArchive([['manifest.json',Buffer.from(JSON.stringify(manifest))],...files].map(([path,b])=>({path,source:source(b)})),{write:async b=>chunks.push(Buffer.from(b))});
  return Buffer.concat(chunks);
}
async function inspect(bytes,dir,files) {
  const src=source(bytes),entries=await inspectArchive(src),out={};
  for(const entry of entries){const chunks=[];await copyEntry(src,entry,{write:async b=>chunks.push(Buffer.from(b))});out[entry.path]=Buffer.concat(chunks);}
  const manifest=parseManifest(out['manifest.json'].toString(),entries);
  for(const file of manifest.files) assert.equal(hash(out[file.path]),file.sha256);
  const path=join(dir,randomUUID()+'.sqlite');writeFileSync(path,out['data.sqlite']);const db=new DatabaseSync(path);
  try {
    assert.equal(await checkSchema(port(db),reference),manifest.schemaVersion);
    await migrateInspected(port(db));
    const data=await readBackupData(port(db),sha256), refs=mediaReferences(data);
    verifySummary(manifest,await validateDataAsync(data,sha256));
    assert.equal(refs.length + 1, manifest.files.length);
    const media = path => out['media/' + path];
    await verifyBackupMedia(refs, {
      size: async path => media(path)?.length ?? null, hash: async path => hash(media(path)),
      header: async path => media(path).subarray(0, 41), dimensions: async path => readNoticePngHeader(media(path)),
      read: async (path, offset, length) => media(path).subarray(offset, offset + length),
    }, sha256);
    for (const ref of refs) files?.set(ref.path, media(ref.path));
    return data;
  }
  finally{db.close();}
}

function pngChunk(type, bytes) {
  const chunk = Buffer.alloc(bytes.length + 12);
  chunk.writeUInt32BE(bytes.length);
  chunk.write(type, 4);
  bytes.copy(chunk, 8);
  chunk.writeUInt32BE((pngCrc(chunk.subarray(4, -4)) ^ 0xffffffff) >>> 0, bytes.length + 8);
  return chunk;
}
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const ihdr = Buffer.from([0, 0, 4, 56, 0, 0, 0, 16, 8, 6, 0, 0, 0]);
const pixels = Buffer.alloc((1080 * 4 + 1) * 16);
for (let row = 0; row < 16; row++) for (let pixel = 0; pixel < 1080; pixel++) pixels[row * (1080 * 4 + 1) + pixel * 4 + 4] = 255;
const png = Buffer.concat([pngHeader, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(pixels)),
  pngChunk('IEND', Buffer.alloc(0))]);
function pngWithReceipt(sourceKey) {
  return Buffer.concat([png.subarray(0, NOTICE_V3_RECEIPT_OFFSET), noticeV3ReceiptChunk(sourceKey), png.subarray(NOTICE_V3_RECEIPT_OFFSET)]);
}
async function record(f, orderId) {
  const d = await f.store.getPaymentRequest(orderId), sourceKey = noticeSourceKey(d);
  const bytes = d.version === 3 ? pngWithReceipt(sourceKey) : png;
  const id = randomUUID(), relativePath = `payment-notices/${id}.png`;
  const file = { id, orderId, shopId: d.shopId, orderRevision: d.orderRevision, preferencesRevision: d.preferencesRevision, template: d.template,
    locale: d.locale, relativePath, width: 1080, height: 16, bytes: bytes.length, sha256: hash(bytes), dataHash: hash(sourceKey), createdAt: DATE };
  await f.store.recordNoticeFile(file, sourceKey);
  return { file, bytes, sourceKey, version: d.version };
}

for(const version of [13,14,15,16,17,18,19,20,21,22,23,24,25,26]) test(`[B3D real mixed SQLite + ZIP + PNG] v${version} archive preserves V1/V2/V3 including superseded history`, async () => {
  const f = await setup('HKD',version), target = await setup();
  try {
    await f.store.saveShop('Synthetic archive shop', '');
    const saved = [await record(f, await order(f))], ids = [];
    const currencies = version === 13 ? ['HKD', 'TWD', 'JPY', 'KRW'] : ['HKD', 'CNY', 'TWD', 'JPY', 'KRW'];
    for (const code of currencies) {
      const settings = await f.store.getShopCurrency();
      if (settings.currency !== code) await f.store.saveShopCurrency(settings.shopId, settings.revision, code);
      const id = await seed(f, code);
      saved.push(await record(f, id)); ids.push(id);
      if (code !== 'KRW') await f.store.discardDraft((await f.store.openCurrencyDraft()).requestId);
    }
    assert.deepEqual(saved.map(file => file.version), [1, 2, ...Array(currencies.length - 1).fill(3)]);
    const jpyIndex = currencies.indexOf('JPY');
    const jpy = await f.store.getCurrencyOrder(ids[jpyIndex]), oldFile = saved[jpyIndex+1].file;
    const value = currencyOrderToInput(jpy);
    const write = currencyOrderInput({ ...value, items: [{ ...value.items[0], price: '3100' }],
      payment: { ...paymentLinkSnapshotOfMethod(await f.store.getPaymentLinkMethod()), paymentUrl: value.payment.paymentUrl } }, 'JPY');
    const review = await f.store.prepareCurrencyPaymentLinkReview({ orderId: jpy.order.id, revision: jpy.order.revision }, write);
    const { confirmationToken } = await f.store.confirmPaymentLinkReview(review.reviewId);
    await f.store.updateCurrencyOrder(jpy.order.id, jpy.order.revision, write, { paymentLinkConfirmationToken: confirmationToken });
    saved.push(await record(f, jpy.order.id));
    assert.notEqual(saved.at(-1).file.dataHash, oldFile.dataHash);

    const files = new Map(), archive = await pack(f, version, saved.map(({ file, bytes }) => ['media/' + file.relativePath, bytes]));
    const oldRoot = await readBackupData(target.adapter, sha256);
    const data = await inspect(archive, target.dir, files);
    if (version === 13) {
      const frozen = committedExports(B3_SHA, 'src/domain/notice.ts', createRequire(new URL('../src/domain/notice.ts', import.meta.url)));
      for (const id of [saved[0].file.orderId, ...ids]) {
        const context = await f.store.getNoticeContext(id), old = frozen.noticeSourceKey(frozen.buildNotice(context));
        assert.equal(noticeSourceKey(await f.store.getPaymentRequest(id)), old);
        assert.equal(saved.findLast(record => record.file.orderId === id).file.dataHash, hash(old));
      }
    }
    for (const { file, bytes, version } of saved) {
      assert.deepEqual(files.get(file.relativePath), bytes);
      assert.equal(hash(files.get(file.relativePath)), file.sha256);
      if (version === 3) {
        assert.doesNotMatch(bytes.toString('latin1'), /sig=|#token|https:\/\//);
        await inspectNoticePixels(source(bytes).read, bytes.length, []);
      }
    }
    const generation = randomUUID();
    await target.store.maintenance(db => replaceData(db, data, generation, randomUUID(), DATE, undefined, sha256));
    const after = await readBackupData(target.adapter, sha256);
    assert.notEqual(after.backup_state[0].media_generation, oldRoot.backup_state[0].media_generation);
    assert.equal(after.backup_state[0].media_generation, generation);
    for (const table of ['orders', 'order_items', 'order_payment_snapshots', 'notice_files', 'drafts', 'catalog_products']) assert.deepEqual(after[table], data[table]);
    const reopened = new OrderStore(target.adapter, randomUUID, () => DATE, undefined, undefined, { nonce: randomUUID, nowMs: () => 0, sha256 });
    await reopened.initialize();
    assert.equal((await reopened.getCurrencyHome()).orders.length, currencies.length+1);
    assert.equal((await reopened.openCurrencyDraft()).currency, 'KRW');
    assert.equal((await reopened.getCurrencyOrder(jpy.order.id)).order.total_cents, 6200);
    assert.equal((await reopened.listCurrencyProducts('all')).length, currencies.length);
    assert.equal((await reopened.listNoticeFiles(jpy.order.id)).find(file => file.id === oldFile.id).dataHash, oldFile.dataHash);
    assert.equal((await reopened.getPaymentRequest(jpy.order.id)).payment.confirmation.totalMinor, 6200);
  } finally { f.close(); target.close(); }
});

test('[B3C real ZIP] source version, source SHA, currency and PNG SHA tampering reject before replacement', async () => {
  const f = await setup('JPY'), target = await setup();
  try {
    await f.store.saveShop('Synthetic archive shop', '');
    const { file, bytes, sourceKey } = await record(f, await seed(f, 'JPY'));
    const unchanged = rows(target.db);
    const trigger = f.db.prepare("SELECT sql FROM sqlite_schema WHERE name='notice_file_immutable'").get().sql;
    for (const change of ['version', 'currency', 'source hash', 'asset hash', 'missing receipt']) {
      const edited = JSON.parse(sourceKey);
      if (change === 'version') edited.version = 2;
      if (change === 'currency') edited.currency = 'KRW';
      const patched = ['version', 'currency'].includes(change) ? pngWithReceipt(JSON.stringify(edited)) : change === 'missing receipt' ? png : bytes;
      f.db.exec('DROP TRIGGER notice_file_immutable');
      f.db.prepare('UPDATE notice_files SET data_hash=?,sha256=?,byte_count=?').run(
        change === 'source hash' ? 'a'.repeat(64) : hash(JSON.stringify(edited)),
        change === 'asset hash' ? 'b'.repeat(64) : hash(patched), patched.length);
      f.db.exec(trigger);
      const archive = await pack(f, 26, [['media/' + file.relativePath, patched]]);
      await assert.rejects(inspect(archive, target.dir), { code: 'backup' });
      assert.deepEqual(rows(target.db), unchanged);
    }
  } finally { f.close(); target.close(); }
});

test('[B3C production JS with Expo mocks] native PNG save, actual ZIP build/choose/restore and failed activation preserve media and root', async () => {
  const f = await setup('CNY'), target = await setup();
  try {
    await f.store.saveShop('Synthetic native-path shop', '');
    const orderId = await seed(f, 'CNY'), d = await f.store.getPaymentRequest(orderId);
    const incoming = nativeBackupNode(f), existing = nativeBackupNode(target);
    const temp = join(f.dir, 'capture.png');
    writeFileSync(temp, png);
    const saved = await incoming.notices.persistNoticePng(f.store, d, pathToFileURL(temp).href);
    const actualMedia = readFileSync(join(incoming.business, saved.relativePath));
    assert.deepEqual(actualMedia, pngWithReceipt(noticeSourceKey(d)));
    assert.equal(hash(actualMedia), saved.sha256);
    assert.deepEqual(readFileSync(temp), png);
    const backup = await incoming.backup.createBackup(f.store);
    assert.equal(backup.summary.media, 1);
    const root = join(incoming.work, readdirSync(incoming.work)[0]);
    const archive = join(root, readdirSync(root).find(name => name.endsWith('.ordermori.zip')));
    existing.choose(archive);

    mkdirSync(existing.business, { recursive: true });
    const oldMedia = join(existing.business, 'existing.png');
    writeFileSync(oldMedia, png);
    await order(target);
    const before = rows(target.db);
    const assertUntouched = () => {
      assert.deepEqual(rows(target.db), before);
      assert.deepEqual(readFileSync(oldMedia), png);
    };
    const invalidArchive = join(f.dir, 'invalid.ordermori.zip');
    writeFileSync(invalidArchive, Buffer.from('invalid ZIP'));
    existing.choose(invalidArchive);
    await assert.rejects(existing.backup.chooseBackup(target.store), { code: 'backup' });
    assertUntouched();
    existing.choose(archive);
    existing.failAt('migration');
    await assert.rejects(existing.backup.chooseBackup(target.store), { code: 'backup' });
    assertUntouched();
    existing.failAt(undefined);
    const preview = await existing.backup.chooseBackup(target.store);
    existing.failAt('restore media write');
    await assert.rejects(existing.backup.restoreBackup(target.store, preview), { code: 'backup' });
    assertUntouched();
    existing.failAt(undefined);
    const run = target.adapter.run.bind(target.adapter);
    target.adapter.run = async (sql, args) => {
      if (sql.startsWith('INSERT INTO order_items(')) throw Error('Synthetic transaction failure');
      return run(sql, args);
    };
    await assert.rejects(existing.backup.restoreBackup(target.store, preview), { code: 'backup' });
    assertUntouched();
    target.adapter.run = run;
    await existing.backup.restoreBackup(target.store, preview);
    await assert.rejects(target.store.getCurrencyHome(), { code: 'maintenance' });
    const generation = target.db.prepare('SELECT media_generation FROM backup_state WHERE id=1').get().media_generation;
    assert.deepEqual(readFileSync(join(existing.documents, 'ordermori', 'restored', generation, saved.relativePath)), actualMedia);
    assert.deepEqual(readFileSync(oldMedia), png);
    const reopened = new DatabaseSync(join(target.dir, 'live.sqlite'));
    try {
      const store = new OrderStore(port(reopened), randomUUID, () => DATE, undefined, undefined, { nonce: randomUUID, nowMs: () => 0, sha256 });
      await store.initialize();
      assert.equal((await store.getCurrencyOrder(orderId)).order.currency, 'CNY');
      assert.equal((await store.getPaymentRequest(orderId)).payment.paymentUrl, d.payment.paymentUrl);
      assert.equal((await store.listNoticeFiles(orderId))[0].dataHash, saved.dataHash);
    } finally { reopened.close(); }
  } finally { f.close(); target.close(); }
});
for(const currency of ['HKD','CNY','TWD','JPY','KRW']) test(`[B3 real ZIP] ${currency} v26 archive and production replacement preserve monetary rows, raw URL and draft text`,async()=>{
  const f=await setup(currency),target=await setup();try{
    await seed(f,currency,{variant:'紅 / M'});const before=await readBackupData(f.adapter,sha256),bytes=await pack(f),data=await inspect(bytes,target.dir);
    assert.deepEqual(data,before);await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256);
    const after=await readBackupData(target.adapter,sha256);
    for(const table of ['orders','order_items','order_payment_snapshots','catalog_products','drafts','notice_files']) assert.deepEqual(after[table],before[table]);
    assert.equal(after.order_items[0].variant_snapshot,'紅 / M');
    assert.equal(after.catalog_products[0].variant,'紅 / M');
    assert.equal(JSON.parse(after.drafts[0].payload).input.items[0].variant,'紅 / M');
    assert.equal(after.orders[0].currency,currency);assert.equal(JSON.parse(after.drafts[0].payload).input.payment.paymentUrl,'https://');
  }finally{f.close();target.close();}
});
for(const version of [10,11,12]) test(`[B1B real old ZIP] v${version} -> v26 preserves original values and V1 payment snapshot bytes`,async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ordermori-b1b-old-')),f=await fixture(version,false,join(dir,'live.sqlite')),target=await setup();
  try {
    f.dir=dir;await order(f);const before=rows(f.db),bytes=await pack(f,version),data=await inspect(bytes,target.dir);
    for(const table of TABLES) assertLegacyValues(data[table],before[table]);
    await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256);
    assert.deepEqual(rows(target.db).order_payment_snapshots,before.order_payment_snapshots);
    assert.equal(target.db.prepare('PRAGMA user_version').get().user_version,26);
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
    const snapshot=join(f.dir,'malicious.sqlite');f.db.prepare('VACUUM INTO ?').run(snapshot);const b=readFileSync(snapshot),manifest={format:'OrderMori',version:1,createdAt:DATE,schemaVersion:26,summary:{orders:1,items:1,media:0,createdCount:1,profileId:'synthetic',schemaVersion:26},files:[{path:'data.sqlite',size:b.length,sha256:hash(b)}]};
    const chunks=[];await writeArchive([['manifest.json',Buffer.from(JSON.stringify(manifest))],['data.sqlite',b]].map(([path,bytes])=>({path,source:source(bytes)})),{write:async b=>chunks.push(Buffer.from(b))});
    await assert.rejects(inspect(Buffer.concat(chunks),target.dir));assert.deepEqual(rows(target.db),before);
  }finally{f.close();target.close();}
});
test('[B1B restore] failure after replacement rows restores target schema, business rows and media root',async()=>{
  const f=await setup('JPY'),target=await setup();try{
    await seed(f,'JPY');const data=await inspect(await pack(f),target.dir),before=rows(target.db),schema=target.db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all();
    await assert.rejects(replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,async()=>{throw Error('Synthetic media activation failure');},sha256));
    assert.deepEqual(rows(target.db),before);assert.deepEqual(target.db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all(),schema);
  }finally{f.close();target.close();}
});
for (const [version, sha] of [[13, '697631697011d763a7ccdb084f3e68ea8cab2bdc'], [14, B3_SHA], [15, '508a016519da3b78585fdc1ed887da7b9f7c477e']]) {
  test(`[B3D historical source, host SQLite] committed v${version-1} backup checker rejects actual v${version}`,async()=>{
  const exported=committedExports(sha, 'src/backup/data.ts', name=>{
    if(name.endsWith('/archive.ts'))return archive;
    if(name.endsWith('/migrations.ts'))return {MIGRATIONS:MIGRATIONS.filter(m=>m.version<version),SCHEMA_VERSION:version-1};
    if(name.endsWith('/model.ts'))return model;
    if(name.endsWith('/schemaDiagnostics.ts'))return schemaDiagnostics;
    return {};
  });
  const f=await setup(version===14?'CNY':'HKD',version);try{await assert.rejects(exported.checkSchema(f.adapter,reference),error=>error.code==='backup'&&/版本不支援/.test(error.message));}
  finally{f.close();}
});
}
test('[B3 native restore static boundary] validate staging and target media before replacing business data',()=>{
  const source=readFileSync(new URL('../src/data/backupNative.ts',import.meta.url),'utf8').split('export async function restoreBackup')[1];
  const stages=['await loadData','await target.create','await checkMedia(target,refs)','await replaceData','store.retire()'].map(s=>source.indexOf(s));
  assert.ok(stages[0]>=0 && stages.every((stage,i)=>i===0||stage>stages[i-1]));
});

test('[A3] CNY net payment notice survives ZIP and PNG receipt verification in English',async()=>{
  const f=await setup('CNY'),s=f.store;
  try {
    await s.saveShop('Synthetic archive shop','');
    const customer=await s.saveCustomer({name:'Buyer'}),customerId=customer.id;
    const identity={customerId,currency:'CNY',customerRevision:1};
    await s.recordPrepayment({...identity,shopId:customer.shop_id,requestId:randomUUID(),kind:'deposit',amount:'45.18',revision:0,date:'2026-10-01',note:'PRIVATE'});
    const method=await s.savePaymentLinkMethod({serviceName:'Checkout',accountName:'',confirmed:true},null);
    const draft=await s.openCurrencyDraft();
    const input=currencyOrderInput({...draft.input,buyer:'Buyer',items:[{id:'i',name:'Item',quantity:'1',price:'100'}],
      payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:'https://checkout.example.invalid/pay'}},'CNY');
    const review=await s.prepareCurrencyPaymentLinkReview({requestId:draft.requestId},input,4001);
    const {confirmationToken}=await s.confirmPaymentLinkReview(review.reviewId);
    const id=await s.createCurrencyOrder(draft.requestId,input,{customerId,credit:{...identity,revision:1,amount:4001},paymentLinkConfirmationToken:confirmationToken});
    await s.saveNoticePreferences(id,1,0,{template:'soft',includeNote:false,locale:'en'});
    const {file,bytes,sourceKey}=await record(f,id);
    assert.equal(JSON.parse(sourceKey).payment.confirmation.totalMinor,5999);
    assert.doesNotMatch(sourceKey,/PRIVATE|customerId|balance_after/);
    const zip=await pack(f,26,[['media/'+file.relativePath,bytes]]);
    const data=await inspect(zip,f.dir);
    assert.equal(data.prepayment_accounts[0].balance,517);
    data.order_items[0].name_snapshot='Changed';
    await assert.rejects(validateDataAsync(data,sha256),{code:'backup_financial_conflict'});
  } finally {f.close();}
});

test('v26 ZIP restores archived batches with dates, ID and revision intact',async()=>{
  const f=await setup(),target=await setup();
  try{
    const {shopId}=await f.store.listBatches();
    const id=await f.store.saveBatch(shopId,{name:'冬季團',cutoff:'2026-12-31',expected_arrival:'2027-01-05'});
    const orderId=await seed(f,'HKD');
    const draft=await f.store.openCurrencyDraft(null,{id,revision:1});
    await f.store.assignBatch(orderId,1,0,null,{id,revision:1});
    await f.store.changeBatch(id,1,'archive');
    const data=await inspect(await pack(f),target.dir);
    await replaceData(target.adapter,data,randomUUID(),randomUUID(),DATE,undefined,sha256);
    assert.deepEqual(await target.store.listBatches(),await f.store.listBatches());
    assert.equal((await target.store.orderBatch(orderId)).batch.id,id);
    assert.deepEqual((await target.store.openCurrencyDraft(draft.requestId)).batch,draft.batch);
  }finally{f.close();target.close();}
});
