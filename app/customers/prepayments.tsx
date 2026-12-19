import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { useApp } from '../../src/AppProvider';
import { calendarDate, previewPosting, reversible } from '../../src/data/prepayments';
import type { Entry, Posting, Statement } from '../../src/data/prepayments';
import type { Customer } from '../../src/data/customers';
import { getMinorUnitDigits } from '../../src/domain/staged/currency';
import type { CurrencyCode } from '../../src/domain/staged/currency';
import { moneyFromMinor, moneyInputText } from '../../src/domain/staged/money';
import { errorMessage } from '../../src/domain/model';
import { tr, trMessage } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { CurrencyChoices } from '../../src/ui/CurrencyChoices';
import { compactMoney } from '../../src/ui/currencyPresentation';
import { color, ErrorNotice, Loading, s } from '../../src/ui/common';
import { ActionButton, CompactField, SectionHeading, TextAction, e } from '../../src/ui/editorial';

type Sheet={customer:Customer; account:Statement} & (
  {kind:'detail'|'reversal';entry:Entry} | {kind:'deposit'|'refund';entry?:undefined}
);
function label(kind:Entry['kind']) {
  return kind==='deposit'?tr('登記收到預付款'):kind==='refund'?tr('登記退回預付款'):tr('沖正交易');
}
function entryLabel(entry:Entry) {
  if (entry.kind==='apply') return tr('預付款抵扣');
  if (entry.kind==='return') return tr('訂單返還預付款');
  if (entry.kind==='reversal') return tr('沖正');
  return entry.kind==='deposit'?tr('收到預付款'):tr('退回預付款');
}
function signed(delta:number,code:CurrencyCode) {
  return (delta>0?'+':'−')+compactMoney(Math.abs(delta),code);
}
function EntryInfo({entry}:{entry:Entry}) {
  return <View style={[e.surface,e.inset]}>
    <Text style={e.fieldLabel}>{entryLabel(entry)} · #{entry.position}</Text>
    <Text style={e.numeric}>{signed(entry.delta,entry.currency)}</Text>
    <Text style={e.caption}>{tr`交易日期 ${entry.occurred_on}`}</Text>
    <Text style={e.caption}>{tr`交易後結餘 ${compactMoney(entry.balance_after,entry.currency)}`}</Text>
    {!!entry.note && <Text selectable style={e.body}>{entry.note}</Text>}
    <Text selectable style={e.caption}>{tr`交易編號 ${entry.id}`}</Text>
  </View>;
}
function PostingSheet({sheet,close,reverse}:{sheet:Sheet;close:()=>void;reverse:(entry:Entry)=>void}) {
  const {store}=useApp();
  const {account,customer,entry,kind}=sheet,code=account.currency;
  const left=entry?reversible(account,entry):0;
  const maximum=entry && entry.delta>0 ? Math.min(left,account.balance) : Math.min(left,Number.MAX_SAFE_INTEGER-account.balance);
  const [amount,setAmount]=useState('');
  const [date,setDate]=useState(calendarDate(new Date())),[note,setNote]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [requestId]=useState(()=>randomUUID());
  const original=entry?.original_id?account.entries.find(row=>row.id===entry.original_id):undefined;
  async function commit(input:Posting) {
    if(lock.current) return;
    lock.current=true;setBusy(true);
    try { await store.recordPrepayment(input); close(); }
    catch(cause) { setError(errorMessage(cause)); }
    finally { lock.current=false;setBusy(false); }
  }
  function posting(action:Posting['kind']):Posting {
    return {requestId,shopId:customer.shop_id,customerId:customer.id,customerRevision:customer.revision,
      currency:code,revision:account.revision,kind:action,originalId:entry?.id,amount,date,note};
  }
  let after:number|undefined;
  if(kind!=='detail' && amount.trim()) {
    try {after=previewPosting(account,posting(kind),new Date()).balance;}
    catch { /* Review displays the validation message. */ }
  }
  const today=calendarDate(new Date());
  function shiftDate(step:number) {
    const day=new Date(date+'T12:00:00');
    if(calendarDate(day)!==date) return;
    day.setDate(day.getDate()+step);
    setDate(calendarDate(day));
  }
  function confirm() {
    if(kind==='detail' || lock.current) return;
    Keyboard.dismiss();setError('');
    const input=posting(kind);
    try {
      const {delta,balance}=previewPosting(account,input,new Date());
      const prompt=kind==='deposit'?tr('請確認已在 App 外實際收到款項。'):kind==='refund'?
        tr('請確認已在 App 外實際退回款項。'):tr('只更正帳面紀錄，原交易會保留。');
      Alert.alert(label(kind),[customer.name,date,...(entry?[tr`原交易 #${entry.position}`]:[]),code+' '+signed(delta,code),tr`交易後結餘 ${compactMoney(balance,code)}`,prompt].join('\n'),[
        {text:tr('取消'),style:'cancel'},
        {text:tr('確認登記'),onPress:()=>void commit(input)},
      ]);
    } catch(cause) { setError(errorMessage(cause)); }
  }
  return <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>{if(!busy)close();}}>
    <SafeAreaView style={s.page}><KeyboardAvoidingView behavior="padding" style={{flex:1}}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[e.content,{gap:10}]}>
        <SectionHeading title={kind==='detail'?tr('交易詳情'):label(kind)}
          right={<TextAction title={tr('關閉')} disabled={busy} onPress={close}/>}/>
        <Text style={e.fieldLabel}>{customer.name} · {code}</Text>
        {entry && <EntryInfo entry={entry}/>}
        {original && <><Text style={e.fieldLabel}>{tr('原交易')}</Text><EntryInfo entry={original}/></>}
        {entry && !original && entry.kind!=='apply' && <Text style={e.caption}>{tr`尚可沖正 ${compactMoney(maximum,code)}`}</Text>}
        {kind==='detail' ? <>
          {left>0 && <ActionButton disabled={!maximum} secondary title={tr('沖正交易')} onPress={()=>{setAmount(moneyInputText(moneyFromMinor(code,maximum)));reverse(entry);}}/>}
        </> : <>
          <Text style={e.body}>{tr`可用結餘 ${compactMoney(account.balance,code)}`}</Text>
          <CompactField autoFocus style={{fontSize:26,lineHeight:34,fontVariant:['tabular-nums']}} placeholder={getMinorUnitDigits(code)?'0.00':'0'}
            accessibilityLabel={tr`交易金額（${code}）`} leading={<Text style={e.fieldLabel}>{code}</Text>} value={amount} editable={!busy} onChangeText={setAmount}
            keyboardType={getMinorUnitDigits(code)===0?'number-pad':'decimal-pad'}/>
          <Text accessibilityLiveRegion="polite" style={e.sectionTitle}>{tr`交易後結餘 ${after===undefined?'—':compactMoney(after,code)}`}</Text>
          <CompactField label={tr('交易日期（YYYY-MM-DD）')} value={date} onChangeText={setDate} editable={!busy}
            keyboardType="numbers-and-punctuation" maxLength={10}/>
          <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
            <TextAction title={tr('前一天')} disabled={busy} onPress={()=>shiftDate(-1)}/>
            <TextAction title={tr('今天')} disabled={busy||date===today} onPress={()=>setDate(today)}/>
            <TextAction title={tr('後一天')} disabled={busy||date>=today} onPress={()=>shiftDate(1)}/>
          </View>
          <CompactField label={tr('交易備註（選填）')} multiline style={{minHeight:60}} value={note} editable={!busy} onChangeText={setNote}/>
          <Text style={e.caption}>{tr('確認後不能修改或刪除。記錯款項可在原交易登記沖正。')}</Text>
          {!!error && <ErrorNotice message={trMessage(error)}/>}
          <ActionButton title={tr('核對交易')} busy={busy} disabled={!amount.trim()} onPress={confirm}/>
        </>}
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  </Modal>;
}

export default function PrepaymentsScreen() {
  useLanguage();
  const {store,version}=useApp(),{id}=useLocalSearchParams<{id:string}>();
  const [data,setData]=useState<Awaited<ReturnType<typeof store.getPrepayments>>|null>(null);
  const [currency,setCurrency]=useState<CurrencyCode>('HKD');
  const [sheet,setSheet]=useState<Sheet|null>(null);
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    store.getPrepayments(id).then(result=>{if(active){setData(result);setError('');}})
      .catch(cause=>{if(active){setData(null);setError(errorMessage(cause));}});
    return ()=>{active=false;};
  },[store,version,id,retry]);
  const account=data?.accounts.find(a=>a.currency===currency);
  if(!data || data.customer.id!==id || !account) return error?<View style={e.content}>
    <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/></View>:<Loading/>;
  const customer=data.customer;
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <FlatList data={account.entries} keyExtractor={row=>row.id} contentContainerStyle={[e.content,{gap:12}]}
      ListHeaderComponent={<View style={{gap:14}}>
        <SectionHeading title={customer.name}/>
        <View style={[e.surface,e.inset]}>
          <CurrencyChoices compact value={currency} onChange={setCurrency}/>
          <Text style={e.caption}>{tr('可用預付款')}</Text>
          <Text style={e.pageTitle}>{compactMoney(account.balance,currency)}</Text>
          <View style={e.row}>
            <View style={{flex:1}}><ActionButton title={label('deposit')} onPress={()=>setSheet({customer,account,kind:'deposit'})}/></View>
            <View style={{flex:1}}><ActionButton secondary title={label('refund')} disabled={!account.balance} onPress={()=>setSheet({customer,account,kind:'refund'})}/></View>
          </View>
        </View>
        <Text style={e.caption}>{tr('只記錄你已實際收取或退回的款項。OrderMori 不會處理、轉移或保管資金。')}</Text>
        <SectionHeading title={tr('交易紀錄')}/>
      </View>}
      ListEmptyComponent={<Text style={e.caption}>{tr('此貨幣暫無交易紀錄。')}</Text>}
      renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>setSheet({customer,account,kind:'detail',entry:item})}
        style={({pressed})=>[{gap:4,paddingVertical:8,borderBottomWidth:1,borderColor:color.line},pressed&&e.pressed]}>
        <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
          <Text style={e.fieldLabel}>{entryLabel(item)}{(item.kind==='apply'||item.kind==='return')?' · '+item.note:''}</Text>
          <Text style={[e.numeric,item.kind==='deposit'&&{color:color.green}]}>{signed(item.delta,currency)}</Text>
        </View>
        <Text style={e.caption}>{item.occurred_on} · {tr`交易後結餘 ${compactMoney(item.balance_after,currency)}`}</Text>
      </Pressable>}/>
    {sheet && <PostingSheet sheet={sheet} close={()=>{setSheet(null);setRetry(n=>n+1);}}
      reverse={entry=>setSheet({...sheet,kind:'reversal',entry})}/>}
  </SafeAreaView>;
}
