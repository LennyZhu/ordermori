import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { OrderStore } from '../src/data/store.ts';
import { blankInput } from '../src/domain/model.ts';
import { appendCatalogProduct } from '../src/domain/catalog.ts';
import * as currencies from '../src/domain/staged/currency.ts';
import { SUPPORTED_CURRENCIES, getCurrencyDefinition } from '../src/domain/staged/currency.ts';
import * as i18n from '../src/i18n/index.ts';
import { catalog } from '../src/i18n/catalog.ts';
import { currencyProductPrice, currencyName } from '../src/ui/currencyPresentation.ts';
import { productCurrencyDraft, productCurrencyDecision, applyProductCurrency } from '../src/ui/productCurrencyEditor.ts';
import { ShopCurrencySettingsController } from '../src/ui/shopCurrencySettings.ts';
import { fixture, order, port, DATE } from './helpers/notice-bilingual.mjs';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const envelope=(code,name='Synthetic item',price='100')=>({version:1,currency:code,minorUnitDigits:getCurrencyDefinition(code).minorUnitDigits,name,price});
const rows=db=>Object.fromEntries(['orders','order_items','drafts','status_history','payment_methods','shop_payment_defaults','order_payment_snapshots','notice_preferences','notice_files','quota_events'].map(t=>[t,db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()]));
const setCurrency=async(store,code)=>{const s=await store.getShopCurrency();return store.saveShopCurrency(s.shopId,s.revision,code);};
async function diskStore(path){const db=new DatabaseSync(path),store=new OrderStore(port(db),randomUUID,()=>DATE);await store.initialize();return {db,store};}

for(const code of SUPPORTED_CURRENCIES) {
  test(`[B2A SQLite + form logic] ${code} actual default initializes a new form, same-currency edit and display stay exact`,async()=>{
    const f=await fixture();try{
      await setCurrency(f.store,code);const settings=await f.store.getShopCurrency(),form=productCurrencyDraft(settings.currency);
      assert.equal(form.currency,code);assert.equal(form.fixed,false);assert.equal(form.price,'');
      const input=envelope(form.currency,'Synthetic '+code,getCurrencyDefinition(code).minorUnitDigits===0?'3000':'128.50');
      const id=await f.store.saveCurrencyProduct(input),actual=await f.store.getCurrencyProduct(id),edit=productCurrencyDraft(settings.currency,actual);
      assert.equal(edit.fixed,true);assert.equal(edit.currency,code);assert.equal(edit.price,input.price);
      const expected={HKD:'HKD · HK$128.50',CNY:'CNY · CN¥128.50',TWD:'TWD · NT$128.50',JPY:'JPY · ¥3,000',KRW:'KRW · ₩3,000'};
      assert.equal(currencyProductPrice(actual),expected[code]);
      await f.store.saveCurrencyProduct(envelope(code,'Edited '+code,'2500'),{id,revision:actual.revision});
      const updated=await f.store.getCurrencyProduct(id);assert.equal(updated.currency,code);assert.equal(updated.revision,2);assert.equal(updated.name,'Edited '+code);
      await assert.rejects(f.store.saveCurrencyProduct(envelope(code,'Stale','1'),{id,revision:1}),{code:'conflict'});
    }finally{f.db.close();}
  });
  test(`[B2A SQLite] ${code} saved product cannot change currency, even to one with equal precision`,async()=>{
    const f=await fixture();try{
      const id=await f.store.saveCurrencyProduct(envelope(code)),before=await f.store.getCurrencyProduct(id);
      for(const other of SUPPORTED_CURRENCIES.filter(c=>c!==code)) {
        await assert.rejects(f.store.saveCurrencyProduct(envelope(other),{id,revision:before.revision}),{code:'product_currency'});
        assert.deepEqual(await f.store.getCurrencyProduct(id),before);
      }
    }finally{f.db.close();}
  });
  test(`[B2A SQLite + settings controller] ${code} saves through real revisioned transaction without rewriting business data`,async()=>{
    const f=await fixture();try{
      await order(f);await f.store.openDraft();await f.store.saveProduct({name:'Existing',price:'117.00'});
      const before=rows(f.db),products=f.db.prepare('SELECT * FROM catalog_products').all();
      const controller=new ShopCurrencySettingsController(f.store);await controller.start();controller.choose(code);
      assert.equal(await controller.save(),true);assert.equal(controller.getSnapshot().saved,true);assert.equal((await f.store.getShopCurrency()).currency,code);
      assert.deepEqual(rows(f.db),before);assert.deepEqual(f.db.prepare('SELECT * FROM catalog_products').all(),products);controller.stop();
    }finally{f.db.close();}
  });
  test(`[B2A disk SQLite] ${code} default and product survive connection close and App-equivalent Store reinitialization`,async()=>{
    const dir=mkdtempSync(join(tmpdir(),'ordermori-b2a-'));let f;
    try{
      const path=join(dir,'business.sqlite');f=await diskStore(path);await setCurrency(f.store,code);const id=await f.store.saveCurrencyProduct(envelope(code));
      f.db.close();f=await diskStore(path);assert.equal((await f.store.getShopCurrency()).currency,code);assert.equal((await f.store.getCurrencyProduct(id)).currency,code);
      assert.equal(f.db.prepare('PRAGMA user_version').get().user_version,14);
    }finally{f?.db.close();rmSync(dir,{recursive:true,force:true});}
  });
}
test('[B2A SQLite] all/currency filter combines with literal name search, ordering and existing HKD picker isolation',async()=>{
  const f=await fixture();try{
    for(const code of SUPPORTED_CURRENCIES){await f.store.saveCurrencyProduct(envelope(code,'Zed candle'));await f.store.saveCurrencyProduct(envelope(code,'Alpha bag'));}
    assert.equal((await f.store.listCurrencyProducts('all')).length,10);
    assert.equal((await f.store.listCurrencyProducts('all','CANDLE')).length,5);
    for(const code of SUPPORTED_CURRENCIES){const list=await f.store.listCurrencyProducts(code,'candle');assert.equal(list.length,1);assert.equal(list[0].currency,code);}
    assert.deepEqual((await f.store.listCurrencyProducts('JPY')).map(p=>p.name),['Alpha bag','Zed candle']);
    assert.deepEqual(await f.store.listCurrencyProducts('JPY','%'),[]);
    assert.equal((await f.store.listProducts()).length,2);assert.ok((await f.store.listProducts()).every(p=>p.currency==='HKD'));
    const foreign=(await f.store.listCurrencyProducts('JPY'))[0];await assert.rejects(f.store.getProduct(foreign.id,foreign.revision));
    assert.throws(()=>appendCatalogProduct(blankInput('a'),foreign,'new-row'));
  }finally{f.db.close();}
});
test('[B2A SQLite] existing name/price validation and duplicate confirmation work per currency without overwriting a product',async()=>{
  const f=await fixture();try{
    const id=await f.store.saveCurrencyProduct(envelope('JPY','Name','100'));
    await assert.rejects(f.store.saveCurrencyProduct(envelope('JPY','Name','200')),{code:'product_duplicate'});
    const second=await f.store.saveCurrencyProduct(envelope('JPY','Name','200'),undefined,true);assert.notEqual(second,id);
    await f.store.saveCurrencyProduct(envelope('HKD','Name','100'));
    for(const code of SUPPORTED_CURRENCIES) {
      for(const name of ['', ' ', 'x'.repeat(121), 'line\nbreak']) await assert.rejects(f.store.saveCurrencyProduct(envelope(code,name)),e=>e.code==='product_validation'&&!!e.fields.name);
      for(const price of ['-1','1e3','NaN','Infinity','1,000','1.001','9007199254740992',...(getCurrencyDefinition(code).minorUnitDigits===0?['100.00','0.00','1.1']:[])]) {
        await assert.rejects(f.store.saveCurrencyProduct(envelope(code,'Invalid price',price)),e=>e.code==='product_validation'&&!!e.fields.price);
      }
    }
    assert.equal((await f.store.getCurrencyProduct(id)).unit_price_cents,100);
  }finally{f.db.close();}
});
test('[B2A actual form decisions] new price text always needs explicit confirmation; cancel preserves it and confirm clears without conversion',()=>{
  for(const code of SUPPORTED_CURRENCIES) for(const next of SUPPORTED_CURRENCIES.filter(c=>c!==code)) for(const price of ['100.00','100','12.','0',' ']) {
    const form={...productCurrencyDraft(code),name:'Preserved',price};assert.equal(productCurrencyDecision(form,next),'confirm');
    assert.equal(applyProductCurrency(form,form,next,false),form);
    assert.deepEqual(applyProductCurrency(form,form,next,true),{...form,currency:next,price:''});
    const changed={...form,price:price+'1'};assert.equal(applyProductCurrency(changed,form,next,true),changed);
  }
  const empty=productCurrencyDraft('HKD');assert.equal(productCurrencyDecision(empty,'JPY'),'switch');assert.equal(applyProductCurrency(empty,empty,'JPY',true).price,'');
  const fixed={...empty,fixed:true,price:'128.50'};assert.equal(productCurrencyDecision(fixed,'JPY'),'fixed');assert.equal(applyProductCurrency(fixed,fixed,'JPY',true),fixed);
});
test('[B2A SQLite + legacy star] HKD order snapshot keeps original price when shop default is JPY, and deletion never changes history',async()=>{
  const f=await fixture();try{
    const id=await order(f),detail=await f.store.getOrder(id);await setCurrency(f.store,'JPY');const before=rows(f.db);
    const line=detail.items[0],form=productCurrencyDraft('JPY',undefined,{name:line.name_snapshot,price:'117.00'});
    assert.equal(form.currency,'HKD');assert.equal(form.price,'117.00');assert.equal(form.fixed,true);
    const productId=await f.store.saveCurrencyProduct(envelope(form.currency,form.name,form.price));
    const p=await f.store.getProduct(productId),input=appendCatalogProduct(blankInput('placeholder'),p,'selected');assert.equal(input.items[0].price,'117.00');
    await f.store.deleteCurrencyProduct(productId,p.revision);assert.deepEqual(rows(f.db),before);assert.equal((await f.store.getOrder(id)).items[0].unit_price_cents,11700);
  }finally{f.db.close();}
});
test('[B2A SQLite + entry decision] non-HKD default blocks old new-order path before inserting any draft; existing HKD draft/edits continue',async()=>{
  for(const code of ['CNY','TWD','JPY','KRW']) {
    const f=await fixture();try{
      await setCurrency(f.store,code);const before=rows(f.db);
      let cause;try{await f.store.openDataDraft();}catch(error){cause=error;}
      assert.equal(cause.code,'currency_unavailable');assert.deepEqual(rows(f.db),before);
      await setCurrency(f.store,'HKD');const id=await order(f),draft=await f.store.openDraft();await f.store.saveDraft(draft.requestId,1,{...draft.input,buyer:'Keep draft',items:[{id:'keep',name:'A',price:'12.34',quantity:'1'}]});
      await setCurrency(f.store,code);const saved=rows(f.db);assert.equal((await f.store.openDataDraft()).requestId,draft.requestId);assert.equal((await f.store.openDataDraft()).input.items[0].price,'12.34');
      assert.equal((await f.store.getOrder(id)).order.currency,'HKD');assert.deepEqual(rows(f.db),saved);
    }finally{f.db.close();}
  }
});
test('[B2A controller + real SQLite] revision conflict keeps the merchant choice; reload uses new revision and requires another explicit save',async()=>{
  const f=await fixture();try{
    const a=new ShopCurrencySettingsController(f.store),b=new ShopCurrencySettingsController(f.store);await Promise.all([a.start(),b.start()]);
    a.choose('JPY');b.choose('TWD');await b.save();assert.equal(await a.save(),false);assert.ok(a.getSnapshot().error);assert.equal(a.getSnapshot().choice,'JPY');assert.equal(a.getSnapshot().saved,false);
    assert.equal((await f.store.getShopCurrency()).currency,'TWD');await a.load(true);assert.equal(a.getSnapshot().choice,'JPY');assert.equal(await a.save(),true);assert.equal((await f.store.getShopCurrency()).currency,'JPY');
    a.stop();b.stop();
  }finally{f.db.close();}
});
test('[B2A controller + injected failure] failed read/save never reports success, restores action state and permits retry',async()=>{
  const f=await fixture();try{
    let failRead=true,failWrite=true;
    const controller=new ShopCurrencySettingsController({getShopCurrency:async()=>{if(failRead)throw Error('Synthetic read failure');return f.store.getShopCurrency();},saveShopCurrency:async(...args)=>{if(failWrite)throw Error('Synthetic write failure');return f.store.saveShopCurrency(...args);}});
    await controller.start();assert.equal(controller.getSnapshot().phase,'ready');assert.ok(controller.getSnapshot().error);assert.equal(await controller.save(),false);
    failRead=false;await controller.load();controller.choose('KRW');assert.equal(await controller.save(),false);assert.equal(controller.getSnapshot().phase,'ready');assert.equal(controller.getSnapshot().choice,'KRW');assert.equal(controller.getSnapshot().saved,false);
    failWrite=false;await controller.load(true);assert.equal(await controller.save(),true);controller.stop();
  }finally{f.db.close();}
});
test('[B2A controller + deferred real write] repeated taps write once, no optimistic success, and late completion after leaving is ignored',async()=>{
  const f=await fixture();try{
    let calls=0;const wait=deferred(),controller=new ShopCurrencySettingsController({getShopCurrency:()=>f.store.getShopCurrency(),saveShopCurrency:async(...args)=>{calls++;await wait.promise;return f.store.saveShopCurrency(...args);}});
    await controller.start();controller.choose('JPY');const a=controller.save(),b=controller.save();assert.equal(calls,1);assert.equal(controller.getSnapshot().phase,'saving');assert.equal(controller.getSnapshot().saved,false);
    controller.stop();wait.resolve();assert.equal(await a,false);assert.equal(await b,false);assert.equal(controller.getSnapshot().saved,false);
    await controller.start();assert.equal(controller.getSnapshot().phase,'ready');assert.equal(controller.getSnapshot().choice,'JPY');controller.stop();
  }finally{f.db.close();}
});
test('[B2A controller mock timing] an older load cannot overwrite a newer result or a screen that has left',async()=>{
  const a=deferred(),b=deferred();let calls=0;
  const controller=new ShopCurrencySettingsController({getShopCurrency:()=>++calls===1?a.promise:b.promise,saveShopCurrency:async()=>{throw Error('Not invoked');}});
  const old=controller.start(),current=controller.load();b.resolve({shopId:'synthetic',currency:'KRW',revision:2});await current;
  a.resolve({shopId:'synthetic',currency:'HKD',revision:1});await old;assert.equal(controller.getSnapshot().choice,'KRW');
  controller.stop();controller.choose('JPY');assert.equal(controller.getSnapshot().choice,'KRW');
});

// Native primitives are HTML adapters. SSR checks text/semantics, never iOS pixels.
const native=tag=>function NativeAdapter({children,style,accessibilityRole,accessibilityState,...props}){return React.createElement(tag,{role:accessibilityRole,'aria-checked':accessibilityState?.checked,'aria-disabled':accessibilityState?.disabled,'aria-label':props.accessibilityLabel},children);};
const choicesModule={exports:{}};
runInNewContext(ts.transpileModule(readFileSync('src/ui/CurrencyChoices.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ESNext,esModuleInterop:true}}).outputText,{
  exports:choicesModule.exports,module:choicesModule,React,require:name=>{
    if(name==='react')return React;
    if(name==='react-native')return {Pressable:native('button'),Text:native('span'),View:native('div')};
    if(name==='@expo/vector-icons/Ionicons')return {__esModule:true,default:()=>null};
    if(name==='../domain/staged/currency')return currencies;
    if(name==='../i18n/react')return {useLanguage:()=>({locale:i18n.language.locale})};
    if(name==='../i18n')return i18n;
    if(name==='./currencyPresentation')return {currencyName};
    if(name==='./editorial')return {e:{}};
    if(name==='./common')return {color:{ink:'#181818',line:'#eee'}};
    throw Error('Unexpected SSR import '+name);
  },
});
for(const locale of ['zh-HK','en']) test(`[B2A SSR/native adapters] ${locale} currency names, codes, symbols and one selected radio`,async()=>{
  await i18n.language.initialize({getItem:async()=>locale,setItem:async()=>{}},[locale]);
  const html=renderToStaticMarkup(React.createElement(choicesModule.exports.CurrencyChoices,{value:'JPY',onChange:()=>{}}));
  for(const code of SUPPORTED_CURRENCIES){assert.ok(html.includes(code));assert.ok(html.includes(currencyName(code)));assert.ok(html.includes(getCurrencyDefinition(code).symbol));}
  assert.equal((html.match(/aria-checked="true"/g)??[]).length,1);assert.match(html,/role="radiogroup"/);
  const messages=['預設貨幣','預設貨幣適用於之後新增的訂單，不會變更已有訂單及商品價格。','更改預設貨幣不會進行匯率換算。','儲存設定','請輸入非負整數單價，並保持在安全金額範圍內。'];
  for(const text of messages){const entry=catalog.find(m=>m.zh===text);assert.ok(entry?.en);if(locale==='en')assert.notEqual(i18n.trMessage(text),text);}
});
test('[B2A static wiring] approved shop/catalog paths use the real currency APIs while order picker and editor use the B2B currency APIs',()=>{
  const settings=readFileSync('app/shop/currency.tsx','utf8'),controller=readFileSync('src/ui/shopCurrencySettings.ts','utf8'),products=readFileSync('app/shop/products.tsx','utf8'),editor=readFileSync('src/ui/ProductEditorModal.tsx','utf8'),orderEditor=readFileSync('src/ui/OrderEditor.tsx','utf8');
  assert.match(settings,/ShopCurrencySettingsController/);assert.match(controller,/getShopCurrency\(/);assert.match(controller,/saveShopCurrency\(/);
  assert.match(products,/e\.rowWrap[^\n]+SUPPORTED_CURRENCIES/);
  assert.match(products,/listCurrencyProducts\(currency,query\)/);assert.match(products,/deleteCurrencyProduct/);assert.match(editor,/getShopCurrency\(/);assert.match(editor,/getCurrencyProduct\(/);assert.match(editor,/saveCurrencyProduct\(/);assert.match(editor,/applyProductCurrency/);
  assert.match(editor,/number-pad/);assert.match(editor,/decimal-pad/);assert.doesNotMatch(editor,/numberOfLines|adjustsFontSizeToFit/);
  assert.match(readFileSync('src/ui/ProductPickerModal.tsx','utf8'),/store.listCurrencyProducts\(currency,query\)/);
  assert.match(orderEditor,/store.openCurrencyDraft\(/);assert.match(orderEditor,/store.createCurrencyOrder\(/);
  assert.doesNotMatch(orderEditor,/legacyOrderCurrencyMessage|store.openDataDraft\(/);
});
