import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { OrderStore } from '../src/data/store.ts';
import { CURRENCY_MIGRATION } from '../src/data/currencyMigration.ts';
import { CNY_MIGRATION } from '../src/data/cnyMigration.ts';
import { MIGRATIONS } from '../src/data/migrations.ts';
import { checkSchema } from '../src/backup/data.ts';
import { fixture, order, port, DATE } from './helpers/notice-bilingual.mjs';

const rows = db => Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(({name}) => [name, (() => { const statement=db.prepare(`SELECT rowid AS evidence_rowid,* FROM ${name} ORDER BY rowid`); statement.setReadBigInts(true); return statement.all(); })()]));
const schema = db => db.prepare('SELECT * FROM sqlite_schema ORDER BY name').all();
const reference = async () => { const db = new DatabaseSync(':memory:'); return { db: port(db), close: async () => db.close() }; };
test('[B1B-1] empty Store initializes v23 with trusted schema, foreign keys and all permanent guards', async () => {
  const db = new DatabaseSync(':memory:'), adapter = port(db);
  try {
    let n = 0; await new OrderStore(adapter, () => `synthetic-${++n}`, () => DATE).initialize();
    assert.equal(await checkSchema(adapter, reference), 23);
    const names = schema(db).filter(row => row.type === 'trigger').map(row => row.name);
    for (const name of ['order_currency_immutable','financial_lock_permanent','locked_order_snapshot','locked_items_insert','locked_items_update','locked_items_delete',
      'locked_payment_insert','locked_payment_update','locked_payment_delete','payment_link_default_insert','notice_file_immutable','locked_notice_preferences',
      'locked_notice_preferences_insert','locked_notice_preferences_delete','quota_events_no_delete','counter_no_rewind']) assert.ok(names.includes(name), name);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { db.close(); }
});
for (const version of [10, 11, 12]) {
  test(`[B1B-1] real v${version} -> v23 preserves every legacy field, row order, locked snapshots and events`, async () => {
    const f = await fixture(version);
    try {
      const id = await order(f); await f.store.changeStatus(id, 1, 'mark_paid', '');
      await f.store.changeStatus(id, 2, 'correct_payment', 'Synthetic correction');
      await f.store.saveProduct({ name: 'Synthetic product', price: '90071992547409.91' });
      const before = rows(f.db); await f.store.initialize();
      const after = rows(f.db);
      for (const [table, values] of Object.entries(before)) assert.deepEqual(after[table].map(row => Object.fromEntries(Object.keys(values[0] ?? {}).map(key => [key, row[key]]))), values.map(row => ({...row})), table);
      assert.equal(f.db.prepare('SELECT currency,minor_unit_digits FROM orders').get().minor_unit_digits, 2);
      assert.equal(f.db.prepare('SELECT currency FROM catalog_products').get().currency, 'HKD');
      assert.equal(f.db.prepare('SELECT default_currency FROM shops').get().default_currency, 'HKD');
      assert.equal((await f.store.getOrder(id)).financialState, 'locked');
      assert.equal(await checkSchema(f.adapter, reference), 23);
    } finally { f.db.close(); }
  });
}
test('[B1B-1] order currency and precision are immutable before and after payment; direct SQL is guarded', async () => {
  const f = await fixture(12);
  try {
    const id = await order(f); await f.store.initialize();
    for (const state of ['unpaid', 'paid', 'corrected']) {
      if (state === 'paid') await f.store.changeStatus(id, 1, 'mark_paid', '');
      if (state === 'corrected') await f.store.changeStatus(id, 2, 'correct_payment', 'Synthetic correction');
      for (const [currency, digits] of [['CNY',2],['TWD',2],['JPY',0],['KRW',0]]) assert.throws(() => f.db.prepare('UPDATE orders SET currency=?,minor_unit_digits=? WHERE id=?').run(currency,digits,id), /currency is immutable/);
      assert.throws(() => f.db.prepare('UPDATE orders SET minor_unit_digits=0 WHERE id=?').run(id), /currency is immutable/);
    }
    assert.throws(() => f.db.prepare('UPDATE orders SET total_cents=total_cents+1,shipping_cents=shipping_cents+1 WHERE id=?').run(id), /snapshot is locked/);
  } finally { f.db.close(); }
});
test('[B1B-1] SQL currency/precision and safe integer constraints reject malformed new rows', async () => {
  const f = await fixture(12);
  try {
    const id = await order(f); await f.store.initialize();
    const original = f.db.prepare('SELECT * FROM orders WHERE id=?').get(id);
    const insert = patch => { const value = {...original,id:'new-synthetic',creation_request_id:'new-request',order_number:'OM-NEW',...patch};
      const columns=Object.keys(value); return f.db.prepare(`INSERT INTO orders(${columns}) VALUES(${columns.map(()=>'?')})`).run(...columns.map(c=>value[c])); };
    for (const patch of [{currency:'USD'}, {currency:'CNH'}, {currency:'CNY',minor_unit_digits:0}, {currency:'JPY',minor_unit_digits:2},{currency:'KRW',minor_unit_digits:2}, {subtotal_cents:9007199254740992,total_cents:9007199254740992}, {refunded_amount_cents:9007199254740992}]) assert.throws(()=>insert(patch), /CHECK/);
    insert({currency:'JPY',minor_unit_digits:0});
    assert.throws(()=>f.db.prepare("INSERT INTO catalog_products(id,shop_id,name,unit_price_cents,created_at,updated_at) VALUES('unsafe','synthetic-shop','Synthetic',9007199254740992,'x','x')").run(), /CHECK/);
  } finally { f.db.close(); }
});
for (const point of ['DROP TABLE main.orders;', 'INSERT INTO main.orders', 'ALTER TABLE shops ADD COLUMN default_currency', 'CREATE TRIGGER order_currency_immutable']) {
  test(`[B1B-1] failure injection at ${point} rolls back all tables/schema/temp objects/version`, async () => {
    const f = await fixture(12);
    try {
      await order(f); const before = rows(f.db), beforeSchema=schema(f.db);
      let injected=false;
      const broken = { ...f.adapter, exec: async sql => { await f.adapter.exec(sql); if(sql.includes(point)) {injected=true;throw Error('Synthetic migration failure');} } };
      await assert.rejects(new OrderStore(broken,f.newId,()=>DATE).initialize(), {code:'currency_migration'});
      assert.equal(injected,true);
      assert.deepEqual(rows(f.db),before); assert.deepEqual(schema(f.db),beforeSchema);
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,12);
      assert.deepEqual(f.db.prepare('SELECT name FROM sqlite_temp_schema').all(),[]);
    } finally { f.db.close(); }
  });
}
test('[B1B-1] unsafe historical integers and inconsistent item sum fail atomically without repairing data', async () => {
  for (const defect of ['unsafe','sum']) {
    const f = await fixture(12);
    try {
      await order(f);
      if(defect==='unsafe') f.db.exec("INSERT INTO catalog_products VALUES('unsafe','synthetic-shop','Synthetic',9007199254740992,1,'x','x')");
      else f.db.exec('UPDATE order_items SET unit_price_cents=unit_price_cents+1,line_total_cents=line_total_cents+1');
      const before=rows(f.db),beforeSchema=schema(f.db);
      await assert.rejects(f.store.initialize(),{code:'currency_migration'});
      assert.deepEqual(rows(f.db),before);assert.deepEqual(schema(f.db),beforeSchema);
    } finally { f.db.close(); }
  }
});
test('[B1B-1] missing-lock historical evidence is preserved and stays read-only after v13', async () => {
  const f=await fixture(12);
  try {
    const id=await order(f),o=(await f.store.getOrder(id)).order;
    for(const [from,to] of [['unpaid','paid'],['paid','unpaid']]) f.db.prepare("INSERT INTO status_history VALUES(?,?,?,'payment',?,?,?,?)").run(f.newId(),id,o.shop_id,from,to,'Synthetic',DATE);
    await f.store.initialize();assert.equal((await f.store.getOrder(id)).financialState,'inconsistent');
    await assert.rejects(f.store.changeStatus(id,1,'mark_paid',''),{code:'locked'});
  } finally { f.db.close(); }
});
test('[B1B-1] v13 is a separate migration after all twelve historical migrations', () => {
  assert.equal(MIGRATIONS.length,23); assert.equal(MIGRATIONS.at(-11),CURRENCY_MIGRATION);
});

test('[B3D SQLite] v13 to v14 preserves every row and all unaffected schema objects', async () => {
  const f = await fixture(13);
  try {
    const id = await order(f);
    await f.store.changeStatus(id, 1, 'mark_paid', '');
    await f.store.saveCurrencyProduct({ version: 1, currency: 'TWD', minorUnitDigits: 2, name: 'Synthetic', price: '289.50' });
    const before = rows(f.db);
    const objects = db => schema(db).map(({ rootpage: _root, ...row }) => row);
    const oldSchema = objects(f.db);
    await CNY_MIGRATION.prepare(f.adapter);
    assert.deepEqual(rows(f.db), before);
    assert.deepEqual(objects(f.db).filter(row => row.type !== 'table'), oldSchema.filter(row => row.type !== 'table'));
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(), []);
    assert.equal(f.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    await assert.rejects(f.store.updateOrder(id, 2, {}), { code: 'locked' });
    assert.equal(await checkSchema(f.adapter, reference), 14);
  } finally { f.db.close(); }
});

for (const point of ['DROP TABLE main.shops', 'INSERT INTO main.orders', 'CREATE TRIGGER order_currency_immutable', 'PRAGMA user_version=14']) {
  test(`[B3D SQLite] v14 failure after ${point} rolls back v13 rows, schema and FK mode`, async () => {
    const f = await fixture(13);
    try {
      await order(f);
      const before = rows(f.db), beforeSchema = schema(f.db);
      let injected = false;
      const adapter = { ...f.adapter, async exec(sql) {
        await f.adapter.exec(sql);
        if (sql.includes(point)) { injected = true; throw Error('Synthetic v14 failure'); }
      } };
      await assert.rejects(new OrderStore(adapter, f.newId, () => DATE).initialize(), { code: 'currency_migration' });
      assert.equal(injected, true);
      assert.deepEqual(rows(f.db), before);
      assert.deepEqual(schema(f.db), beforeSchema);
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version, 13);
      assert.equal(f.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
      assert.deepEqual(f.db.prepare('SELECT name FROM sqlite_temp_schema').all(), []);
      await f.store.initialize();
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version, 23);
    } finally { f.db.close(); }
  });
}
