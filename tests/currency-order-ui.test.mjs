import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { language, tr } from '../src/i18n/index.ts';
import { OrderStore, CURRENCY_NOTICE_UNAVAILABLE } from '../src/data/store.ts';
import { currencyOrderInput, currencyOrderToInput, draftCurrencyChangeNeedsConfirmation, paymentSupportsCurrency } from '../src/domain/currencyOrder.ts';
import { PAYMENT_KINDS, emptyPayment } from '../src/domain/payment.ts';
import { paymentLinkSnapshotOfMethod } from '../src/domain/paymentLink.ts';
import { SUPPORTED_CURRENCIES, getMinorUnitDigits } from '../src/domain/staged/currency.ts';
import { PaymentLinkReviewController } from '../src/ui/paymentLinkReview.ts';
import { changeEditorPayment, draftFromEditor, editorFromDraft, evaluateEditor } from '../src/ui/paymentLinkEditor.ts';
import { orderMoney } from '../src/ui/currencyPresentation.ts';
import { orderProductDraft } from '../src/ui/productCurrencyEditor.ts';
import { noticePreviewLoadProblem } from '../src/ui/noticePreviewProblem.ts';
import { hasDraftInput } from '../src/ui/home.ts';
import { buildNotice, noticeSourceKey } from '../src/domain/notice.ts';
import { readBackupData, replaceData } from '../src/backup/data.ts';
import { port, DATE } from './helpers/notice-bilingual.mjs';

const url='https://checkout.example.invalid/pay?token=synthetic+%2B';
function storeFor(db) {
  return new OrderStore(port(db),randomUUID,()=>DATE,undefined,undefined,{
    nonce:randomUUID,nowMs:()=>0,sha256:async source=>createHash('sha256').update(source).digest('hex'),
  });
}
async function setup(code='HKD',path=':memory:') {
  const db=new DatabaseSync(path),store=storeFor(db);
  await store.initialize();
  await setDefault(store,code);
  return {db,store};
}
async function setDefault(store,code) {
  const settings=await store.getShopCurrency();
  if(settings.currency!==code) await store.saveShopCurrency(settings.shopId,settings.revision,code);
}
const inputFor=(draft,patch={})=>({...editorFromDraft(draft.input),buyer:'Synthetic buyer',shipping:'custom',
  shippingFee:'20',discount:'10',items:[{id:'line',name:'Synthetic product',price:'100',quantity:'2'}],...patch});
const draftRow=db=>db.prepare('SELECT * FROM drafts WHERE id=1').get();

for(const code of SUPPORTED_CURRENCIES) test(`[B2B-1 SQLite + UI adapters] ${code} default, product, calculation, confirmation and idempotent save`,async()=>{
  const {db,store}=await setup(code);
  try {
    await store.savePaymentMethod('fps',{...emptyPayment(),fpsValue:'1234567',confirmed:true});
    const fps=(await store.getPaymentSettings()).methods.find(m=>m.kind==='fps');
    await store.setDefaultPaymentMethod(fps.methodId);
    const draft=await store.openCurrencyDraft();
    assert.equal(draft.currency,code);assert.equal(draft.minorUnitDigits,getMinorUnitDigits(code));assert.equal(draft.usesDefault,true);
    assert.equal(draft.input.payment?.kind,code==='HKD'?'fps':undefined);
    assert.deepEqual([...PAYMENT_KINDS,'payment_link'].filter(kind=>paymentSupportsCurrency(kind,code)),code==='HKD'?[...PAYMENT_KINDS,'payment_link']:['bank','payment_link']);
    const productId=await store.saveCurrencyProduct({version:1,currency:code,minorUnitDigits:draft.minorUnitDigits,name:'Synthetic product',price:'100'});
    assert.equal((await store.listCurrencyProducts(code,'synthetic'))[0].id,productId);
    const opposite=code==='JPY'?'KRW':'JPY';
    const foreign=await store.saveCurrencyProduct({version:1,currency:opposite,minorUnitDigits:0,name:'Other product',price:'100'});
    await assert.rejects(store.addCurrencyProduct(draft.requestId,0,foreign,1,'foreign'));
    await assert.rejects(store.addCurrencyProduct(draft.requestId,1,productId,1,'stale'));
    const added=await store.addCurrencyProduct(draft.requestId,0,productId,1,'picked');
    assert.equal(added.input.items[0].price,draft.minorUnitDigits===0?'100':'100.00');
    const method=await store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'Merchant',confirmed:true},null);
    const input=inputFor(added,{payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:url}});
    const seq=added.editSeq+1;
    assert.equal(await store.saveCurrencyDraft(draft.requestId,seq,currencyOrderInput(draftFromEditor(input),code),added.editSeq),true);
    const amounts=evaluateEditor(input,true,code),scale=10**draft.minorUnitDigits;
    assert.deepEqual([amounts.items[0].lineTotal,amounts.subtotal,amounts.discount,amounts.shipping,amounts.total],[200,200,10,20,210].map(a=>a*scale));
    assert.equal(orderMoney(amounts.total,code),{HKD:'HK$210.00',TWD:'TWD · NT$210.00',JPY:'JPY · ¥210',KRW:'KRW · ₩210'}[code]);
    const review=new PaymentLinkReviewController(store,()=>0);
    await review.prepare({requestId:draft.requestId},input,code);
    assert.equal(review.getSnapshot().details.currency,code);
    assert.equal(review.getSnapshot().details.totalMinor,amounts.total);
    await review.confirm(input,code);
    assert.ok(review.commitOptions(input,code).paymentLinkConfirmationToken);
    const altered={...input,discount:'11'};
    assert.deepEqual(review.commitOptions(altered,code),{});
    await review.prepare({requestId:draft.requestId},input,code);
    await review.confirm(input,code);
    const options={...review.commitOptions(input,code),expectedDraftEditSeq:seq};
    const id=await store.createCurrencyOrder(draft.requestId,currencyOrderInput(input,code),options);
    assert.equal(await store.createCurrencyOrder(draft.requestId,currencyOrderInput(input,code),options),id);
    const detail=await store.getCurrencyOrder(id);
    assert.equal(detail.order.total_cents,210*scale);assert.equal(detail.payment.confirmation.currency,code);assert.equal(detail.payment.paymentUrl,url);
    assert.equal((await store.getQuota()).used,1);
    if(draft.minorUnitDigits===0) assert.throws(()=>evaluateEditor({...input,discount:'100.00'},true,code),e=>!!e.fields.discount);
    assert.equal(changeEditorPayment({...input,payment:detail.payment},{...altered,payment:detail.payment},code).payment.confirmed,false);
  } finally {db.close();}
});

test('[B2B-1 disk SQLite] legacy HKD draft survives changed shop default; next draft uses TWD and V3 reopens',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'ordermori-b2b-')),path=join(dir,'orders.sqlite');
  const {db,store}=await setup('HKD',path);
  let reopened;
  try {
    const old=await store.openDraft(),input=inputFor(old);
    await store.saveDraft(old.requestId,1,input);
    await setDefault(store,'TWD');
    const resumed=await store.openCurrencyDraft();
    assert.equal(resumed.requestId,old.requestId);assert.equal(resumed.currency,'HKD');assert.deepEqual(resumed.input,input);
    await store.discardDraft(old.requestId);
    const next=await store.openCurrencyDraft();
    assert.equal(next.currency,'TWD');assert.equal(next.usesDefault,true);
    assert.equal(await store.saveCurrencyDraft(next.requestId,1,currencyOrderInput(inputFor(next),'TWD'),0),true);
    db.close();reopened=new DatabaseSync(path);
    const fresh=storeFor(reopened);await fresh.initialize();
    const saved=await fresh.openCurrencyDraft();
    assert.equal(saved.requestId,next.requestId);assert.equal(saved.currency,'TWD');assert.equal(saved.usesDefault,false);
    assert.equal(orderMoney(evaluateEditor(saved.input,true,saved.currency).total,saved.currency),'TWD · NT$210.00');
  } finally {if(reopened)reopened.close();else db.close();rmSync(dir,{recursive:true,force:true});}
});
test('[B2B-1 SQLite] one reset clears money and payment, preserves nonmonetary input, and revokes draft review',async()=>{
  const {db,store}=await setup();
  try {
    const draft=await store.openCurrencyDraft();
    const empty=await store.changeDraftCurrency(draft.requestId,0,currencyOrderInput(editorFromDraft(draft.input),'HKD'),'TWD');
    const method=await store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null);
    const input=inputFor(empty,{note:'Keep note',payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:url}});
    await store.saveCurrencyDraft(draft.requestId,2,currencyOrderInput(draftFromEditor(input),'TWD'),1);
    const review=await store.prepareCurrencyPaymentLinkReview({requestId:draft.requestId},currencyOrderInput(input,'TWD'));
    const before=draftRow(db);
    for(const expected of [1,3]) await assert.rejects(store.changeDraftCurrency(draft.requestId,expected,currencyOrderInput(input,'TWD'),'JPY'));
    assert.deepEqual(draftRow(db),before);
    db.exec("CREATE TRIGGER reset_failure BEFORE UPDATE ON drafts BEGIN SELECT RAISE(ABORT,'synthetic'); END");
    await assert.rejects(store.changeDraftCurrency(draft.requestId,2,currencyOrderInput(input,'TWD'),'JPY'));
    assert.deepEqual(draftRow(db),before);
    const {confirmationToken}=await store.confirmPaymentLinkReview(review.reviewId);
    db.exec('DROP TRIGGER reset_failure');
    const saved=await store.changeDraftCurrency(draft.requestId,2,currencyOrderInput(input,'TWD'),'JPY');
    assert.equal(saved.editSeq,3);assert.equal(saved.requestId,draft.requestId);assert.equal(saved.minorUnitDigits,0);
    assert.deepEqual(saved.input,{...input,discount:'',shippingFee:'',payment:null,paymentChosen:false,items:[{...input.items[0],price:''}]});
    await assert.rejects(store.createCurrencyOrder(draft.requestId,currencyOrderInput(input,'TWD'),{paymentLinkConfirmationToken:confirmationToken}));
    const switched={...input,discount:'0',shippingFee:'0'};
    await assert.rejects(store.createCurrencyOrder(draft.requestId,currencyOrderInput(switched,'JPY'),{paymentLinkConfirmationToken:confirmationToken}));
    await assert.rejects(store.createCurrencyOrder(draft.requestId,currencyOrderInput({...switched,payment:null},'JPY'),{expectedDraftEditSeq:2}));
    assert.equal((await store.getQuota()).used,0);
    assert.deepEqual((await store.openCurrencyDraft()).input,saved.input);
  } finally {db.close();}
});

test('[B2B-1 UI decision] currency selection only clears via the explicit confirm action',()=>{
  const empty={buyer:'',note:'',items:[{id:'line',name:'',price:'',quantity:'1'}],discount:'',shipping:'included',shippingFee:'0'};
  assert.equal(draftCurrencyChangeNeedsConfirmation(empty),false);
  assert.equal(draftCurrencyChangeNeedsConfirmation({...empty,buyer:'Keep name',note:'Keep note'}),false);
  for(const change of [{items:[{...empty.items[0],price:'0'}]},{discount:'0'},{shipping:'custom',shippingFee:'0'},{payment:{kind:'payment_link',paymentUrl:''}}]) {
    assert.equal(draftCurrencyChangeNeedsConfirmation({...empty,...change}),true);
  }
  const source=readFileSync('src/ui/OrderEditor.tsx','utf8');
  assert.match(source,/if\(confirmed \|\| !draftCurrencyChangeNeedsConfirmation\(value\)\)/);
  assert.match(source,/onPress=\{\(\)=>\{if\(pendingCurrency\)setPendingCurrency\(null\);else setCurrencyOpen\(false\);\}\}/);
  assert.match(source,/onPress=\{\(\)=>chooseCurrency\(pendingCurrency,true\)\}/);
});

for(const code of SUPPORTED_CURRENCIES) test(`[B2B-2 SQLite] ${code} detail/editor roundtrip, safe product pick and star seed, state lock and full refund`,async()=>{
  const {db,store}=await setup(code);
  try {
    await store.saveShop('Synthetic shop','');
    const draft=await store.openCurrencyDraft(),digits=getMinorUnitDigits(code);
    const draftInput=inputFor(draft,{items:[{id:'unit',name:'Synthetic item',price:digits===0?'2800':'28.00',quantity:'1'}]});
    assert.equal(await store.saveCurrencyDraft(draft.requestId,1,currencyOrderInput(draftInput,code),0),true);
    assert.equal(hasDraftInput(await store.getCurrencyDraftInput()),true);
    const id=await store.createCurrencyOrder(draft.requestId,currencyOrderInput(draftInput,code),{expectedDraftEditSeq:1});
    assert.equal(await store.getCurrencyDraftInput(),null);
    let detail=await store.getCurrencyOrder(id);
    const item=detail.items[0],seed=orderProductDraft({name:item.name_snapshot,currency:detail.order.currency,unitMinor:item.unit_price_cents});
    assert.equal(seed.currency,code);assert.equal(seed.price,digits===0?'2800':'28.00');assert.equal(seed.fixed,true);
    const productId=await store.saveCurrencyProduct({version:1,currency:seed.currency,minorUnitDigits:digits,name:seed.name,price:seed.price});
    assert.equal((await store.getCurrencyProduct(productId)).unit_price_cents,item.unit_price_cents);
    const otherCode=code==='JPY'?'KRW':'JPY';
    const foreign=await store.saveCurrencyProduct({version:1,currency:otherCode,minorUnitDigits:0,name:'Other catalog product',price:'2800'});
    await setDefault(store,otherCode);
    const editor=currencyOrderToInput(detail);
    assert.equal(editor.items[0].price,seed.price);
    await assert.rejects(store.pickProductForOrder(id,1,foreign,1,'foreign',editor.items));
    await assert.rejects(store.pickProductForOrder(id,1,productId,2,'stale',editor.items));
    const items=await store.pickProductForOrder(id,1,productId,1,'new-item',editor.items);
    assert.equal(items[1].price,seed.price);
    const edit=currencyOrderInput({...editor,items},code);
    await assert.rejects(store.updateCurrencyOrder(id,1,currencyOrderInput(editor,otherCode)));
    await store.updateCurrencyOrder(id,1,edit);
    await assert.rejects(store.updateCurrencyOrder(id,1,edit),{code:'conflict'});
    detail=await store.getCurrencyOrder(id);
    assert.equal(detail.order.currency,code);
    assert.equal(detail.order.total_cents,5600+(digits===0?10:1000));
    const home=await store.getCurrencyHome('Synthetic buyer','unpaid');
    assert.equal(home.orders[0].currency,code);assert.equal(home.orders[0].total_cents,detail.order.total_cents);
    await store.changeCurrencyOrderStatus(id,2,'mark_paid','');
    await store.changeCurrencyOrderStatus(id,3,'correct_payment','Synthetic correction');
    assert.equal((await store.getCurrencyOrder(id)).financialState,'locked');
    await assert.rejects(store.updateCurrencyOrder(id,4,edit),{code:'locked'});
    await assert.rejects(store.pickProductForOrder(id,4,productId,1,'locked',items));
    await store.changeCurrencyOrderStatus(id,4,'mark_paid','');
    await store.changeCurrencyOrderStatus(id,5,'refund','Synthetic full refund');
    detail=await store.getCurrencyOrder(id);
    assert.equal(detail.order.refunded_amount_cents,detail.order.total_cents);assert.equal((await store.getCurrencyHome('','refunded')).orders[0].id,id);
    await store.changeCurrencyOrderStatus(id,6,'cancel','');
    assert.equal((await store.getCurrencyHome('','cancelled')).orders[0].currency,code);
    assert.equal((await store.getQuota()).used,1);
  } finally{db.close();}
});

test('[B2B-2 SQLite] a mixed-currency home returns all orders in existing order and search/status preserve currency identity',async()=>{
  const {db,store}=await setup();
  try {
    for(const code of SUPPORTED_CURRENCIES){
      await setDefault(store,code);
      const draft=await store.openCurrencyDraft();
      await store.createCurrencyOrder(draft.requestId,currencyOrderInput(inputFor(draft,{buyer:`Buyer ${code}`}),code));
    }
    const home=await store.getCurrencyHome();
    assert.deepEqual(home.orders.map(row=>row.currency),[...SUPPORTED_CURRENCIES].reverse());
    assert.equal(home.unpaid,4);assert.equal(home.createdCount,4);
    assert.deepEqual((await store.getCurrencyHome('Buyer JPY','unpaid')).orders.map(row=>row.currency),['JPY']);
    assert.deepEqual((await store.getCurrencyHome('Buyer JPY','refunded')).orders,[]);
    await assert.rejects(store.getHome(),{code:'currency_unavailable'});
  } finally{db.close();}
});

for(const code of SUPPORTED_CURRENCIES) test(`[B2B-2 SQLite] ${code} confirmed link remains intact across output gating and HKD source stays compatible`,async()=>{
  const {db,store}=await setup(code);
  try {
    await store.saveShop('Synthetic shop','');
    const m=await store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null);
    const d=await store.openCurrencyDraft(),input=inputFor(d,{payment:{...paymentLinkSnapshotOfMethod(m),paymentUrl:url}});
    const review=await store.prepareCurrencyPaymentLinkReview({requestId:d.requestId},currencyOrderInput(input,code));
    const {confirmationToken}=await store.confirmPaymentLinkReview(review.reviewId);
    const id=await store.createCurrencyOrder(d.requestId,currencyOrderInput(input,code),{paymentLinkConfirmationToken:confirmationToken});
    const before=await store.getCurrencyOrder(id);
    assert.equal(before.payment.confirmed,true);
    let copies=[];
    if(code==='HKD') {
      const document=await store.getPaymentRequest(id),key=noticeSourceKey(document);
      assert.equal(document.version,2);assert.equal(document.currency,'HKD');
      assert.equal(noticeSourceKey(buildNotice(await store.getNoticeContext(id))),key);
      await setDefault(store,'JPY');
      await store.copyPaymentRequest(id,'message',async text=>{copies.push(text);return true;});
      await store.copyPaymentRequest(id,'link',async text=>{copies.push(text);return true;});
      assert.equal(copies[1],url);assert.match(copies[0],/HKD/);
      assert.equal(noticeSourceKey(await store.getPaymentRequest(id)),key);
    } else {
      const codeError={code:'notice_currency'};
      await assert.rejects(store.getNoticeContext(id),cause=>{
        assert.deepEqual(noticePreviewLoadProblem(cause),{reason:CURRENCY_NOTICE_UNAVAILABLE});
        return cause.code===codeError.code;
      });
      await assert.rejects(store.getPaymentRequest(id),codeError);
      for(const type of ['message','link']) await assert.rejects(store.copyPaymentRequest(id,type,async text=>{copies.push(text);return true;}),codeError);
      await assert.rejects(store.handoffNoticeFile({orderId:id},async()=>{copies.push('PNG');}),codeError);
      await assert.rejects(store.recordNoticeFile({orderId:id},'synthetic'),codeError);
      assert.deepEqual(copies,[]);
      const data=await readBackupData(port(db),async source=>createHash('sha256').update(source).digest('hex'));
      await assert.rejects(replaceData(port(db),data,randomUUID(),randomUUID(),DATE),{code:'backup'});
    }
    assert.deepEqual(await store.getCurrencyOrder(id),before);
  } finally{db.close();}
});

test('[B2B-1 SQLite] V2 link draft stays HKD after a default change and reopens without a saved confirmation',async()=>{
  const {db,store}=await setup();
  try {
    const method=await store.savePaymentLinkMethod({serviceName:'Synthetic',accountName:'',confirmed:true},null);
    const old=await store.openDataDraft();
    const input=inputFor(old,{payment:{...paymentLinkSnapshotOfMethod(method),paymentUrl:url}});
    await store.savePaymentLinkDraft(old.requestId,1,draftFromEditor(input));
    const before=draftRow(db);
    await setDefault(store,'KRW');
    const current=await store.openCurrencyDraft(),editor=editorFromDraft(current.input);
    assert.equal(current.requestId,old.requestId);
    assert.equal(current.currency,'HKD');
    assert.equal(editor.payment.paymentUrl,url);
    assert.equal(editor.payment.confirmed,false);
    assert.equal(editor.payment.confirmation,null);
    assert.deepEqual(draftRow(db),before);
  } finally {db.close();}
});

// React SSR with host component adapters checks the real review JSX and bilingual text.
function NativeAdapter({children}) { return React.createElement('div',null,children); }
function ButtonAdapter({title}) { return React.createElement('button',null,title); }
const reviewModal={exports:{}};
const modalSource=readFileSync('src/ui/PaymentLinkReviewModal.tsx','utf8');
runInNewContext(ts.transpileModule(modalSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ESNext}}).outputText,{
  exports:reviewModal.exports,React,require:name=>{
    if(name==='react-native')return {Modal:NativeAdapter,ScrollView:NativeAdapter,Text:NativeAdapter,View:NativeAdapter};
    if(name==='react-native-safe-area-context')return {SafeAreaView:NativeAdapter};
    if(name==='../i18n')return {tr};
    if(name==='../i18n/react')return {useLanguage:()=>({locale:language.locale})};
    if(name==='./currencyPresentation')return {orderMoney};
    if(name==='./editorial')return {ActionButton:ButtonAdapter,TextAction:ButtonAdapter,e:{}};
    if(name==='./common')return {s:{}};
    throw Error('Unexpected SSR dependency '+name);
  },
});
for(const locale of ['zh-HK','en']) test(`[B2B-2 review JSX SSR] ${locale} displays exact amounts, ISO codes and payee information`,async()=>{
  await language.initialize({getItem:async()=>locale,setItem:async()=>{}},[locale]);
  for(const code of SUPPORTED_CURRENCIES) {
    const details={currency:code,minorUnitDigits:getMinorUnitDigits(code),totalMinor:21000,serviceName:'Synthetic service',accountName:'Synthetic merchant',
      displayHost:'checkout.example.invalid',paymentUrl:url};
    const html=renderToStaticMarkup(React.createElement(reviewModal.exports.PaymentLinkReviewModal,{state:{phase:'review',details},onConfirm:()=>{},onCancel:()=>{}}));
    assert.ok(html.includes({HKD:'HKD · HK$210.00',TWD:'TWD · NT$210.00',JPY:'JPY · ¥21,000',KRW:'KRW · ₩21,000'}[code]));
    assert.ok(html.includes('Synthetic service')&&html.includes('Synthetic merchant')&&html.includes('checkout.example.invalid'));
    assert.ok(html.includes(locale==='zh-HK'?'核對付款資料':tr('核對付款資料')));
  }
});
