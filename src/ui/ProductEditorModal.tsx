import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { CatalogProduct, ProductInput } from '../domain/catalog';
import { DomainError, countChars, errorMessage } from '../domain/model';
import { getCurrencyDefinition } from '../domain/staged/currency';
import type { CurrencyCode } from '../domain/staged/currency';
import { useApp } from '../AppProvider';
import { ActionButton, CompactField, TextAction, e } from './editorial';
import { ErrorNotice, Loading, s } from './common';
import { CurrencyChoices } from './CurrencyChoices';
import { currencyName } from './currencyPresentation';
import { productCurrencyDraft, productCurrencyDecision, applyProductCurrency, orderProductDraft } from './productCurrencyEditor';
import type { OrderProductSeed, ProductCurrencyDraft } from './productCurrencyEditor';

export function ProductEditorModal({ product, initial, orderSeed, onClose, onSaved }: {
  product?: CatalogProduct; initial?: ProductInput; orderSeed?:OrderProductSeed; onClose: () => void; onSaved: () => void;
}) {
  useLanguage();
  const { store } = useApp();
  const [form,setForm] = useState<ProductCurrencyDraft|null>(null);
  const current=useRef<ProductCurrencyDraft|null>(null),existing=useRef<{id:string;revision:number}|undefined>(undefined);
  const [retry,setRetry]=useState(0),[switching,setSwitching]=useState(false);
  const [loaded,setLoaded]=useState<{store:typeof store;product:typeof product;initial:typeof initial;orderSeed:typeof orderSeed;retry:number}|null>(null);
  const loading=!loaded||loaded.store!==store||loaded.product!==product||loaded.initial!==initial||loaded.orderSeed!==orderSeed||loaded.retry!==retry;
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [fields,setFields] = useState<Record<string,string>>({});
  const epoch=useRef(0),alive=useRef(true),lock=useRef(false),switchLock=useRef(false),priceInput=useRef<ComponentRef<typeof TextInput>>(null);
  const variantInput=useRef<ComponentRef<typeof TextInput>>(null);
  useEffect(()=>{
    alive.current=true;const attempt=++epoch.current;let active=true;lock.current=false;switchLock.current=false;current.current=null;existing.current=undefined;
    void (async()=>{
      let value:ProductCurrencyDraft,target:{id:string;revision:number}|undefined;
      if(product){const actual=await store.getCurrencyProduct(product.id);target={id:actual.id,revision:actual.revision};value=productCurrencyDraft(actual.currency,actual);}
      else if(orderSeed) value=orderProductDraft(orderSeed);
      else if(initial) value=productCurrencyDraft('HKD',undefined,initial);
      else {const shop=await store.getShopCurrency();value=productCurrencyDraft(shop.currency);}
      if(active){existing.current=target;current.current=value;setForm(value);setError('');setFields({});}
    })().catch(cause=>{if(active){setForm(null);setError(errorMessage(cause));setFields({});}}).finally(()=>{if(active){setLoaded({store,product,initial,orderSeed,retry});setBusy(false);setSwitching(false);}});
    return()=>{active=false;alive.current=false;epoch.current=attempt+1;};
  },[store,product,initial,orderSeed,retry]);
  function change(value:ProductCurrencyDraft){current.current=value;setForm(value);setError('');setFields({});}
  function edit(field:'name'|'variant'|'price',value:string,code:CurrencyCode) {
    if(loading||lock.current||switchLock.current||!current.current||current.current.currency!==code)return;
    change({...current.current,[field]:value});
  }
  function close() { if (!lock.current && !switchLock.current) onClose(); }
  function chooseCurrency(next:CurrencyCode) {
    const before=current.current,attempt=epoch.current;
    if(!before || lock.current || switchLock.current) return;
    const decision=productCurrencyDecision(before,next);
    if(decision==='fixed'||decision==='unchanged') return;
    Keyboard.dismiss();
    const apply=()=>{if(alive.current && epoch.current===attempt && current.current)change(applyProductCurrency(current.current,before,next,true));};
    if(decision==='switch'){apply();return;}
    switchLock.current=true;setSwitching(true);
    const release=()=>{if(alive.current && epoch.current===attempt){switchLock.current=false;setSwitching(false);}};
    Alert.alert(tr('更改商品貨幣？'),tr('更改後會清除目前輸入的價格，請以新貨幣重新填寫。不會進行匯率換算。'),[
      {text:tr('保留原設定'),style:'cancel',onPress:release},
      {text:tr('清除價格並切換'),onPress:()=>{release();apply();}},
    ],{cancelable:true,onDismiss:release});
  }
  async function save(allowDuplicate = false) {
    const value=current.current,attempt=epoch.current;
    if (!value || loading || lock.current || switchLock.current || !alive.current) return;
    lock.current = true; setBusy(true); setError(''); setFields({});
    try {
      await store.saveCurrencyProduct({version:1,currency:value.currency,minorUnitDigits:getCurrencyDefinition(value.currency).minorUnitDigits,name:value.name,variant:value.variant??'',price:value.price},existing.current,allowDuplicate);
      if (alive.current && epoch.current===attempt) onSaved();
    } catch (cause) {
      if (!alive.current || epoch.current!==attempt) return;
      if (cause instanceof DomainError && cause.code === 'product_duplicate') Alert.alert(tr('已有同名商品'),tr('如要保留另一件同名商品，請明確確認。原商品不會被覆蓋。'),[
        {text:tr('返回檢查'),style:'cancel'},{text:product ? tr('確認儲存此商品') : tr('仍然新增'),onPress:()=>{if(alive.current && epoch.current===attempt)void save(true);}},
      ]);
      else { setError(errorMessage(cause)); if (cause instanceof DomainError) setFields(cause.fields); }
    } finally { if(alive.current && epoch.current===attempt){lock.current=false;setBusy(false);} }
  }
  const disabled=busy||switching||loading;
  const definition=form?getCurrencyDefinition(form.currency):null;
  return <Modal visible presentationStyle="fullScreen" animationType="slide" onRequestClose={close}>
    <SafeAreaProvider><SafeAreaView edges={['top','left','right','bottom']} style={s.page} accessibilityViewIsModal onAccessibilityEscape={close}>
      <View style={[e.row,{paddingHorizontal:20,minHeight:52}]}><Text accessibilityRole="header" style={[e.sectionTitle,{flex:1}]}>{product ? tr('編輯常用商品') : tr('新增常用商品')}</Text><TextAction title={tr('關閉')} icon="close" disabled={busy||switching} onPress={close}/></View>
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={e.content}>
          <Text style={e.caption}>{tr('儲存名稱與預設單價，下次開單直接選用。修改只影響之後的選取。')}</Text>
          {loading?<Loading/>:form && <>
            <View style={{gap:8}}><Text style={e.fieldLabel}>{tr('貨幣')}</Text>
              {!form.fixed && <CurrencyChoices value={form.currency} onChange={chooseCurrency} disabled={disabled} compact/>}
              <Text style={e.body}>{form.currency} · {currencyName(form.currency)} · {definition!.symbol}</Text>
              {product && <Text style={e.caption}>{tr('已儲存商品的貨幣固定。如需其他貨幣，請新增另一件商品。')}</Text>}
              {orderSeed && !product && <Text style={e.caption}>{tr('此商品沿用原訂單的貨幣及單價。')}</Text>}
              {initial && !product && <Text style={e.caption}>{tr('此商品沿用原 HKD 訂單的貨幣及價格，不受店舖預設貨幣影響。')}</Text>}
            </View>
            <View style={{gap:14}}><CompactField label={tr('商品名稱')} placeholder={tr('例如：手作髮圈')} value={form.name} editable={!disabled} error={fields.name} onChangeText={name=>edit('name',name,form.currency)} returnKeyType="next" onSubmitEditing={()=>variantInput.current?.focus()}/>
              <Text style={[e.caption,{textAlign:'right'}]}>{countChars(form.name)} / 120</Text>
              <CompactField ref={variantInput} label={tr('規格（選填）')} placeholder={tr('例如：黑色 / M、01 色號')} value={form.variant??''} editable={!disabled} error={fields.variant} onChangeText={value=>edit('variant',value,form.currency)} returnKeyType="next" onSubmitEditing={()=>priceInput.current?.focus()}/>
              <CompactField ref={priceInput} label={tr('預設單價')} leading={<Text style={e.caption}>{definition!.symbol}</Text>} placeholder={definition!.minorUnitDigits===0?'0':'0.00'} keyboardType={definition!.minorUnitDigits===0?'number-pad':'decimal-pad'} value={form.price} editable={!disabled} error={fields.price} onChangeText={price=>edit('price',price,form.currency)} style={{fontVariant:['tabular-nums']}}/>
            </View>
          </>}
          {!loading && !!error && <ErrorNotice message={trMessage(error)} retry={!form?()=>setRetry(n=>n+1):undefined}/>}
          <ActionButton title={product ? tr('儲存商品') : tr('加入常用商品')} icon="star-outline" busy={busy} disabled={!form||disabled} onPress={()=>{void save();}}/>
          <Text style={e.caption}>{tr('不會修改任何草稿、歷史訂單、收款快照或已保存的付款通知。')}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView></SafeAreaProvider>
  </Modal>;
}
