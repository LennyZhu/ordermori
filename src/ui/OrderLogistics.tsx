import { canNotifyShipment } from '../domain/shippingNotice';
import { ShippingNoticeAction } from './ShippingNoticeAction';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../AppProvider';
import { emptyLogistics, hasLogistics, logisticsKeys, logisticsLimits, validLogistics } from '../data/logistics';
import type { LogisticsFields } from '../data/logistics';
import { loadNativeClipboardWriter } from '../data/paymentClipboardNative';
import type { OrderStore } from '../data/store';
import { DomainError, errorMessage } from '../domain/model';
import type { Order } from '../domain/model';
import { tr, trMessage } from '../i18n';
import { color, dateText, ErrorNotice, s } from './common';
import { tokens } from './theme';
import { ActionButton, CompactField, e, SectionHeading, TextAction } from './editorial';

type Shipment=Awaited<ReturnType<OrderStore['getOrderLogistics']>>;

export function OrderLogistics({order,valid}:{order:Order;valid:boolean}) {
  const {store,version}=useApp();
  const [record,setRecord]=useState<Shipment|null>(null);
  const [draft,setDraft]=useState<Shipment|null>(null);
  const [expanded,setExpanded]=useState(false);
  const [error,setError]=useState('');
  const [saveError,setSaveError]=useState('');
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false);
  const [copied,setCopied]=useState(false);
  const lock=useRef(false);
  const id=order.id;
  useEffect(()=>{
    let active=true;
    store.getOrderLogistics(id).then(value=>{
      if(active){ setRecord(value); setError(''); }
    }).catch((cause:unknown)=>{ if(active) setError(errorMessage(cause)); });
    return ()=>{active=false;};
  },[id,store,version,retry]);
  useEffect(()=>{
    if(!copied) return;
    const timer=setTimeout(()=>setCopied(false),1800);
    return ()=>clearTimeout(timer);
  },[copied]);

  const pickup=order.shipping_method==='pickup';
  const editable=valid && !error && order.order_status==='active' && order.payment_status!=='refunded' && record?.orderRevision===order.revision;
  const populated=record && hasLogistics(record);
  const stale=draft && (draft.revision!==record?.revision || draft.orderRevision!==order.revision);
  const title=tr('物流資料');
  if(!draft && !error && (!record || (!populated && (pickup || !editable)))) return null;
  const labels={carrier:tr('物流公司'),tracking:tr('運單號碼'),recipient:tr('收件人'),phone:tr('電話'),address:tr('收件地址')};
  async function copy(value:Shipment) {
    try {
      const current=await store.getOrderLogistics(id);
      if(current.revision!==value.revision || current.orderRevision!==value.orderRevision || current.tracking!==value.tracking)
        throw new DomainError('conflict','資料已變更，請重新核對。');
      if(!await loadNativeClipboardWriter()(current.tracking)) throw new Error();
      setCopied(true);
    } catch(cause) {
      Alert.alert(title,cause instanceof DomainError ? trMessage(errorMessage(cause)) : tr('暫時無法使用系統剪貼簿，請稍後再試。'));
      setRetry(n=>n+1);
    }
  }
  async function save(base:Shipment,fields:LogisticsFields) {
    if(lock.current || !editable) return;
    lock.current=true; setBusy(true); setSaveError('');
    try {
      setRecord(await store.saveOrderLogistics(id,base.orderRevision,base.revision,fields));
      setDraft(null); setExpanded(false); setCopied(false);
    } catch(cause) {
      setSaveError(errorMessage(cause));
      setRetry(n=>n+1);
    } finally {lock.current=false; setBusy(false);}
  }
  function clear(base:Shipment) {
    Alert.alert(tr('清空物流資料？'),tr('收件及運單資料會一併清空，原有發貨紀錄會保留。'),[
      {text:tr('取消'),style:'cancel'},
      {text:tr('確認清空'),style:'destructive',onPress:()=>void save(base,emptyLogistics)},
    ]);
  }
  function submit(value:Shipment) {
    const fields={...emptyLogistics};
    for(const key of logisticsKeys) fields[key]=value[key].replace(/\r\n?/g,'\n').trim();
    if(!validLogistics(fields)) {setSaveError('請檢查物流資料的長度及格式。');return;}
    if(!hasLogistics(fields)) clear(value);
    else void save(value,fields);
  }
  return <View style={{gap:6}}>
    <SectionHeading title={title} right={record && editable ? pickup ?
      <TextAction title={tr('清空物流資料')} danger disabled={busy} onPress={()=>clear(record)} /> :
      <TextAction title={populated?tr('編輯'):tr('新增物流資料')} icon="create-outline" onPress={()=>{setDraft(record);setSaveError('');}} /> : undefined} />
    {!!error && <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)} />}
    {!draft && !!saveError && <ErrorNotice message={trMessage(saveError)} />}
    {record && populated && <View style={[e.surface,{paddingLeft:14,paddingRight:6,paddingVertical:3}]}>
      {pickup && <Text style={[e.caption,{paddingVertical:6}]}>{tr('已改為面交，以下為原有物流資料。')}</Text>}
      {!!(record.carrier || record.tracking) && <View style={[e.row,{minHeight:tokens.touch}]}>
        <Text selectable style={[e.body,{flex:1,paddingVertical:5}]}>
          {!!record.carrier && <Text style={e.fieldLabel}>{record.carrier}</Text>}
          {record.carrier && record.tracking ? ' · ' : ''}{record.tracking}
        </Text>
        {!!record.tracking && !pickup && <Pressable accessibilityRole="button"
          accessibilityLabel={copied?tr('已複製運單號碼'):tr('複製運單號碼')} onPress={()=>void copy(record)}
          style={({pressed})=>[e.iconButton,pressed&&e.pressed]}>
          <Ionicons name={copied?'checkmark':'copy-outline'} size={19} color={copied?color.green:color.ink} />
        </Pressable>}
      </View>}
      {!!(record.recipient || record.phone || record.address) && <>
        {!!(record.carrier || record.tracking) && <View style={[e.divider,{marginRight:8}]} />}
        <Pressable accessibilityRole="button" accessibilityState={{expanded}}
          accessibilityLabel={expanded?tr('收起收件資料'):tr('查看收件資料')} onPress={()=>setExpanded(v=>!v)}
          style={({pressed})=>[e.row,{minHeight:tokens.touch},pressed&&e.pressed]}>
          <Text style={[e.actionText,{flex:1}]}>{tr('收件資料')}</Text>
          <View style={e.iconButton}><Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={color.muted} /></View>
        </Pressable>
        {expanded && <Text selectable style={[e.body,{paddingRight:8,paddingBottom:10}]}>{[record.recipient,record.phone,record.address].filter(Boolean).join('\n')}</Text>}
      </>}
    </View>}
    {order.fulfillment_status==='shipped' && order.fulfilled_at && <View style={[e.rowWrap,{justifyContent:'space-between',rowGap:0}]}>
      <Text style={e.caption}>{tr('已發貨')} · {dateText(order.fulfilled_at)}</Text>
      {editable && record && canNotifyShipment(order) &&
        <ShippingNoticeAction key={`${order.revision}:${record.revision}`} id={id}
          orderRevision={order.revision} logisticsRevision={record.revision} />}
    </View>}
    {draft && <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>{if(!busy){setSaveError('');setDraft(null);}}}>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={e.content}>
            <SectionHeading title={title} right={<TextAction title={tr('取消')} disabled={busy} onPress={()=>{setSaveError('');setDraft(null);}} />} />
            <Text style={e.caption}>{tr('各項選填。儲存不會登記發貨。發貨通知只會列出物流公司及運單號碼，不含收件資料。')}</Text>
            {logisticsKeys.map(key=><CompactField key={key} label={labels[key]} value={draft[key]}
              autoCorrect={false} autoCapitalize="none" editable={!busy && editable && !stale}
              keyboardType={key==='phone'?'phone-pad':'default'} multiline={key==='address'}
              style={key==='address'?{minHeight:84,maxHeight:180}:undefined}
              error={Array.from(draft[key]).length>logisticsLimits[key]?tr`最多 ${logisticsLimits[key]} 個字符`:undefined}
              onChangeText={text=>{setDraft({...draft,[key]:text});setSaveError('');}} />)}
            {!!saveError && <ErrorNotice message={trMessage(saveError)} />}
            {stale || !editable ? <>
              <Text style={e.error}>{tr('目前無法編輯，請重新讀取訂單。')}</Text>
              <ActionButton secondary title={tr('捨棄輸入並重新讀取')} onPress={()=>{ setDraft(null);setSaveError('');setRetry(n=>n+1); }} />
            </> : <>
              <ActionButton title={tr('儲存物流資料')} busy={busy} disabled={!populated && !hasLogistics(draft)} onPress={()=>submit(draft)} />
              {populated && <TextAction title={tr('清空物流資料')} danger disabled={busy} onPress={()=>clear(draft)} />}
            </>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </View>;
}
