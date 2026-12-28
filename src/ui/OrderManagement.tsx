import { ArrivalNoticeAction } from './ShippingNoticeAction';
import { canNotifyArrival } from '../domain/arrivalNotice';
import { itemLabel } from '../domain/variant';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import type { OrderStore } from '../data/store';
import { arrivalStatuses } from '../data/orderManagement';
import type { ArrivalItem, ArrivalStatus } from '../data/orderManagement';
import type { Order, OrderItem } from '../domain/model';
import { countChars, DomainError, errorMessage, financialProtectionMessage } from '../domain/model';
import { tr, trMessage } from '../i18n';
import { color, ErrorNotice, s } from './common';
import { ActionButton, CompactField, e, SectionHeading, TextAction } from './editorial';
import { managementPermissions, statusColor, statusLabel } from './arrivalPresentation';

type Arrivals = Awaited<ReturnType<OrderStore['getOrderArrivals']>>;
type Note = Awaited<ReturnType<OrderStore['getOrderInternalNote']>>;

const tones = {
  arrived: {fill:'#80A58E', background:'#EAF1ED'},
  pending: {fill:'#B6B5AF', background:color.mutedSurface},
  out_of_stock: {fill:'#D39790', background:'#FAECE9'},
  untracked: {fill:color.line, background:color.bg},
};
const styles = StyleSheet.create({
  track: {height:5, borderRadius:3, overflow:'hidden', flexDirection:'row'},
  legend: {flexDirection:'row', flexWrap:'wrap', columnGap:12, rowGap:2},
  key: {flexDirection:'row', alignItems:'center', gap:5},
  dot: {width:7,height:7,borderRadius:4},
  target: {minWidth:44,minHeight:44,justifyContent:'center',maxWidth:'100%'},
  pill: {flexDirection:'row',alignItems:'center',gap:4,paddingHorizontal:10,paddingVertical:4,borderRadius:14,maxWidth:'100%'},
});

export function ArrivalProgress({summary,onBatch,busy,notice}: {notice?:React.ReactNode;onBatch?:()=>void;busy?:boolean;summary: Pick<Arrivals,'total'|'arrived'|'pending'|'out_of_stock'|'untracked'>}) {
  if (summary.total === summary.untracked) return <Text style={e.caption}>{tr('未追蹤到貨')}</Text>;
  const states = (['arrived','pending','out_of_stock','untracked'] as const)
    .filter(key => key !== 'untracked' || summary.untracked > 0);
  return <View style={{gap:6,marginVertical:4}}>
    <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
      <Text style={e.fieldLabel}>{tr('到貨進度')}</Text>
      <View style={e.rowWrap}>
        {onBatch && <TextAction title={tr('批量到貨')} disabled={busy} onPress={onBatch} />}
        {notice}
      </View>
    </View>
    <View style={styles.track} accessible={false}>
      {states.filter(key=>summary[key]>0).map(key=><View key={key}
        style={{flex:summary[key],backgroundColor:tones[key].fill}} />)}
    </View>
    <View style={styles.legend} accessibilityLiveRegion="polite">
      {states.map(key=><View key={key} style={styles.key}>
        <View style={[styles.dot,{backgroundColor:tones[key].fill}]} />
        <Text style={[e.caption,key==='out_of_stock' && summary[key]>0 && {color:color.error}]}>
          {statusLabel(key==='untracked' ? null : key)} {summary[key]}
        </Text>
      </View>)}
    </View>
  </View>;
}

export function useArrivalControls(id: string, order?: Order, inconsistent = false) {
  const { store, version } = useApp();
  const [data,setData] = useState<Arrivals | null>(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    store.getOrderArrivals(id).then(value => {
      if (active) { setData(value); setError(''); }
    }).catch((cause: unknown) => { if (active) { setData(null); setError(errorMessage(cause)); } });
    return () => { active = false; };
  }, [store,id,version,retry]);

  const current = data && data.orderId === id && data.orderRevision === order?.revision ? data : null;
  const enabled = !!current?.settings.enabled;
  const permissions = order && managementPermissions(order,!!current?.evidenceValid && !inconsistent,enabled);
  function apply(action: 'start' | 'batch' | {item:ArrivalItem; status:ArrivalStatus}) {
    if (!permissions?.arrival || !current) return;
    const target = {orderId:id,orderRevision:current.orderRevision,settingsRevision:current.settings.revision};
    const write = async (confirmCompleted: boolean) => {
      if (lock.current) return;
      lock.current = true; setBusy(true); setError('');
      try {
        const confirmed = {...target,confirmCompleted};
        if (action === 'batch') await store.markPendingArrived(confirmed,current.items);
        else if (action !== 'start') await store.setItemArrivalStatus(confirmed,action.item.id,action.item.revision,action.status);
        else await store.startOrderArrivalTracking(confirmed);
      } catch (cause) { setError(errorMessage(cause)); }
      finally { lock.current = false; setBusy(false); }
    };
    if (action === 'batch') {
      const message = tr`將 ${current.pending} 項未到貨商品標記為已到貨。其他商品維持不變。`;
      Alert.alert(permissions.confirmCompleted ? tr('更正到貨紀錄？') : tr('批量到貨'),
        permissions.confirmCompleted ? [tr('請確認要更正已完成訂單的到貨資料。'),message].join('\n') : message,[
          {text:tr('取消'),style:'cancel'},
          {text:permissions.confirmCompleted ? tr('確認更正') : tr('確認到貨'),onPress:()=>{void write(permissions.confirmCompleted);}},
        ]);
    } else if (permissions.confirmCompleted) {
      Alert.alert(tr('更正到貨紀錄？'),tr('請確認要更正已完成訂單的到貨資料。'),[
        {text:tr('取消'),style:'cancel'}, {text:tr('確認更正'),onPress:()=>{void write(true);}},
      ]);
    } else void write(false);
  }
  function row(product: OrderItem) {
    if (!enabled) return null;
    const item = current?.items.find(entry => entry.id === product.id);
    if (!item || (!item.status && current?.untracked === current?.total)) return null;
    const label = statusLabel(item.status), tint = statusColor(item.status);
    const editable = permissions?.arrival && item.status !== null;
    const pill = <View style={[styles.pill,{backgroundColor:tones[item.status ?? 'untracked'].background}]}>
      <Text style={[e.fieldLabel,{color:tint,flexShrink:1}]}>{label}</Text>
      {editable && <Ionicons name="chevron-down" size={13} color={tint} />}
    </View>;
    if (!editable) return pill;
    return <Pressable accessibilityRole="button" disabled={busy}
      accessibilityLabel={tr`${itemLabel(product.name_snapshot,product.variant_snapshot)}，到貨狀態：${label}`}
      style={({pressed})=>[styles.target,(pressed || busy) && e.pressed]}
      onPress={()=>Alert.alert(itemLabel(product.name_snapshot,product.variant_snapshot),tr('選擇到貨狀態'),[
        ...arrivalStatuses.filter(value=>value!==item.status).map(value=>({
          text:statusLabel(value),onPress:()=>apply({item,status:value}),
        })),{text:tr('取消'),style:'cancel'},
      ])}>
      {pill}
    </Pressable>;
  }
  const header = <>
    {enabled && current && <View style={{gap:4}}>
      <ArrivalProgress summary={current} busy={busy} onBatch={permissions?.arrival && current.pending>0
        ? ()=>apply('batch') : undefined}
        notice={permissions?.arrival && order && !error && canNotifyArrival(order,current) &&
          <ArrivalNoticeAction key={id} disabled={busy} items={current.items}
            target={{orderId:id,orderRevision:current.orderRevision,settingsRevision:current.settings.revision}}/>}/>
      {current.untracked>0 && permissions?.arrival && <TextAction disabled={busy}
        title={current.untracked===current.total ? tr('開始追蹤本單') : tr('追蹤其餘商品')}
        icon="cube-outline" onPress={()=>apply('start')} />}
    </View>}
    {current && !current.evidenceValid && !inconsistent && <Text style={e.error}>{tr(financialProtectionMessage)}</Text>}
    {!!error && <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)} />}
  </>;
  return {enabled,header,row,evidenceValid:!!current?.evidenceValid,canManageCancelled:!!current?.canManageCancelled && !inconsistent,canEditNote:!!permissions?.note};
}

export function InternalNote({id,canEdit}: {id:string; canEdit:boolean}) {
  const { store,version } = useApp();
  const [note,setNote] = useState<Note | null>(null);
  const [draft,setDraft] = useState<Note | null>(null);
  const [error,setError] = useState('');
  const [saveError,setSaveError] = useState('');
  const [conflict,setConflict] = useState(false);
  const [busy,setBusy] = useState(false);
  const [retry,setRetry] = useState(0);
  const lock = useRef(false);
  useEffect(()=>{
    let active=true;
    store.getOrderInternalNote(id).then(value=>{
      if (active) { setNote(value); setError(''); }
    }).catch((cause:unknown)=>{ if (active) setError(errorMessage(cause)); });
    return ()=>{ active=false; };
  },[store,id,version,retry]);

  function open(value: Note) {
    setDraft(value); setSaveError(''); setConflict(false);
  }
  async function submit(value: Note, reload = false) {
    if (lock.current) return;
    lock.current=true; setBusy(true);
    try {
      if (reload) open(await store.getOrderInternalNote(id));
      else {
        setNote(await store.saveOrderInternalNote(id,value.orderRevision,value.revision,value.content));
        setDraft(null);
      }
    } catch (cause) {
      if (cause instanceof DomainError && cause.code==='conflict') setConflict(true);
      setSaveError(errorMessage(cause));
    } finally { lock.current=false; setBusy(false); }
  }
  function save(value: Note) {
    if (value.content.length) void submit(value);
    else Alert.alert(tr('清空內部備註？'),tr('儲存後會移除此備註的內容。'),[
      {text:tr('取消'),style:'cancel'}, {text:tr('確認清空'),style:'destructive',onPress:()=>{void submit(value);}},
    ]);
  }
  const title=tr('店主內部備註');
  const hint=tr('只供店主查看，不會顯示於客戶通知或分享圖片。');
  const count=countChars(draft?.content ?? '');
  return <View style={{gap:8}}>
    <SectionHeading title={title} right={note && canEdit && !error ?
      <TextAction icon="create-outline" title={note.content ? tr('編輯') : tr('新增備註')} onPress={()=>open(note)} /> : undefined} />
    {!!note?.content && <View style={[e.surface,e.inset]}><Text selectable style={e.body}>{note.content}</Text></View>}
    <Text style={e.caption}>{hint}</Text>
    {!!error && <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)} />}
    {draft && <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>{if (!busy) setDraft(null);}}>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1}}>
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={e.content}>
            <SectionHeading title={title} right={<TextAction title={tr('取消')} disabled={busy} onPress={()=>setDraft(null)} />} />
            <Text style={e.caption}>{hint}</Text>
            <CompactField multiline autoFocus scrollEnabled editable={!busy && canEdit} accessibilityLabel={title}
              value={draft.content} style={{minHeight:128,maxHeight:220}}
              onChangeText={content=>setDraft({...draft,content})} />
            <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
              <Text style={count>500 ? e.error : e.caption}>{count} / 500</Text>
              {!!draft.content && <TextAction title={tr('清空備註')} danger disabled={busy || !canEdit}
                onPress={()=>setDraft({...draft,content:''})} />}
            </View>
            {count>500 && <Text accessibilityRole="alert" style={e.error}>{tr('內部備註最多 500 個字符。')}</Text>}
            {!!saveError && <ErrorNotice message={trMessage(saveError)} />}
            {!canEdit && <Text style={e.caption}>{tr('目前無法編輯，請重新讀取訂單。')}</Text>}
            {conflict ? <ActionButton secondary title={tr('捨棄輸入並重新讀取')} busy={busy} onPress={()=>{void submit(draft,true);}} /> :
              <ActionButton title={tr('儲存備註')} busy={busy} disabled={!canEdit || count>500} onPress={()=>save(draft)} />}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>}
  </View>;
}
