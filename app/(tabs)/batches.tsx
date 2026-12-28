import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Keyboard, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { orderMoney } from '../../src/ui/currencyPresentation';
import { useApp } from '../../src/AppProvider';
import { batchStatus, type Batch, type BatchAction } from '../../src/data/batches';
import { hongKongDay, monthDay } from '../../src/domain/businessDates';
import { errorMessage } from '../../src/domain/model';
import { tr, trMessage } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { ActionButton, CompactField, OrderStates, SectionHeading, TextAction, e } from '../../src/ui/editorial';
import { color, ErrorNotice, Loading, s } from '../../src/ui/common';

type Status=ReturnType<typeof batchStatus>;
type DateField='cutoff'|'expected_arrival';
function statusName(status:Status){
  return status==='open'?tr('接單中'):status==='closed'?tr('已截單'):tr('已封存');
}
function dateLabel(field:DateField){
  return field==='cutoff'?tr('截單日期'):tr('預計到貨日期');
}

export default function Batches(){
  useLanguage();
  const {store,version}=useApp();
  const [data,setData]=useState<Awaited<ReturnType<typeof store.listBatches>>>();
  const [query,setQuery]=useState(''),[filter,setFilter]=useState<Status|'active'>('active');
  const [sheet,setSheet]=useState<{shopId:string;batch?:Batch}>();
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [today,setToday]=useState(()=>hongKongDay(new Date()));
  useEffect(()=>{
    const refresh=()=>setToday(hongKongDay(new Date()));
    const subscription=AppState.addEventListener('change',refresh);
    const timer=setInterval(refresh,60000);
    return ()=>{subscription.remove();clearInterval(timer);};
  },[]);
  useEffect(()=>{
    let live=true;
    store.listBatches().then(next=>{if(live){setData(next);setError('');}})
      .catch(cause=>{if(live){setData(undefined);setError(errorMessage(cause));}});
    return ()=>{live=false;};
  },[store,version,retry]);
  const rows=data?.rows.filter(row=>(filter==='active'?!row.archived:batchStatus(row,today)===filter)
    && row.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <SafeAreaView edges={['top','left','right']} style={s.page}>
    <FlatList data={rows??[]} keyExtractor={item=>item.id} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={[e.content,{gap:10}]}
      ListHeaderComponent={<View style={{gap:12}}>
        <View style={e.rowWrap}>
          <Text accessibilityRole="header" style={[e.pageTitle,{flexGrow:1}]}>{tr('批次')}</Text>
          <ActionButton title={tr('新增批次')} icon="add" disabled={!data}
            onPress={()=>{if(data){Keyboard.dismiss();setSheet({shopId:data.shopId});}}}/>
        </View>
        {!!data?.rows.length && <>
          <CompactField placeholder={tr('搜尋批次名稱')} accessibilityLabel={tr('搜尋批次名稱')} value={query} clearButtonMode="while-editing"
            autoCorrect={false} onChangeText={setQuery} leading={<Ionicons name="search-outline" size={18} color={color.muted}/>}/>
          <View style={[e.rowWrap,{gap:6}]}>
            {(['active','open','closed','archived'] as const).map(key=>
              <Pressable key={key} accessibilityRole="button" accessibilityState={{selected:key===filter}} onPress={()=>setFilter(key)}
                style={{flexGrow:1,justifyContent:'center',minHeight:44,paddingHorizontal:9,borderRadius:10,
                  backgroundColor:key===filter?color.ink:color.surface}}>
                <Text style={[e.fieldLabel,{textAlign:'center',color:key===filter?color.surface:color.ink}]}>
                  {key==='active'?tr('全部'):statusName(key)}
                </Text>
              </Pressable>)}
          </View>
        </>}
      </View>}
      ListEmptyComponent={error?<ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>:!data?<Loading/>:
        !data.rows.length?<View style={{alignItems:'center',paddingTop:80,paddingHorizontal:16,gap:8}}>
          <Ionicons name="layers-outline" size={38} color={color.muted} accessible={false}/>
          <Text style={[e.sectionTitle,{textAlign:'center'}]}>{tr('建立第一個批次')}</Text>
          <Text style={[e.caption,{textAlign:'center'}]}>{tr('點選「新增批次」，記下截單及預計到貨日期。')}</Text>
        </View>:<Text style={[e.caption,{paddingVertical:22,textAlign:'center'}]}>{tr('找不到符合的批次。')}</Text>}
      renderItem={({item})=>{
        const status=batchStatus(item,today);
        return <Pressable accessibilityRole="button" onPress={()=>{Keyboard.dismiss();setSheet({shopId:item.shop_id,batch:item});}}
          style={({pressed})=>[e.surface,{gap:7,padding:14},pressed&&e.pressed]}>
          <View style={e.row}>
            <Text style={[e.sectionTitle,{flex:1}]}>{item.name}</Text>
            <Text style={[e.fieldLabel,{color:status==='open'?color.green:color.muted}]}>{statusName(status)}</Text>
            <Ionicons name="chevron-forward" size={16} color={color.muted}/>
          </View>
          <View style={e.rowWrap}>
            {!!item.cutoff && <Text style={[e.caption,status==='open'&&item.cutoff===today&&{color:color.amber}]}>
              {status==='open'&&item.cutoff===today?tr('今日截單'):tr('截單日期')+' '+item.cutoff}
            </Text>}
            {!!item.expected_arrival && <Text style={e.caption}>{tr('預計到貨日期')} {item.expected_arrival}</Text>}
          </View>
        </Pressable>;
      }}/>
    {sheet && <BatchSheet {...sheet} today={today} close={()=>setSheet(undefined)}
      saved={action=>{setSheet(undefined);setFilter(action==='archive'?'archived':'active');setQuery('');}}/>}
  </SafeAreaView>;
}

function BatchSheet({batch,shopId,today,close,saved}:{batch?:Batch;shopId:string;today:string;close:()=>void;saved:(action?:BatchAction)=>void}){
  const {store,version}=useApp();
  const router=useRouter();
  useLanguage();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [tracking,setTracking]=useState(false);
  const [orders,setOrders]=useState<Awaited<ReturnType<typeof store.batchOrders>>>();
  useEffect(()=>{
    if(!batch)return;
    let live=true;
    store.getShopArrivalSettings().then(settings=>{
      if(live)setTracking(settings.shopId===shopId && settings.enabled);
    }).catch(cause=>{if(live){setTracking(false);setError(errorMessage(cause));}});
    store.batchOrders(batch.id).then(rows=>{if(live)setOrders(rows);})
      .catch(cause=>{if(live)setError(errorMessage(cause));});
    return ()=>{live=false;};
  },[store,batch,shopId,version]);
  const [editing,setEditing]=useState(!batch);
  const [name,setName]=useState(batch?.name??'');
  const [dates,setDates]=useState({cutoff:batch?.cutoff??null,expected_arrival:batch?.expected_arrival??null});
  const [field,setField]=useState<DateField>();
  const lock=useRef(false);
  async function commit(action?:BatchAction){
    if(lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      if(action && batch)await store.changeBatch(batch.id,batch.revision,action);
      else await store.saveBatch(shopId,{name,...dates},batch);
      saved(action);
    }catch(cause){setError(errorMessage(cause));}
    finally{lock.current=false;setBusy(false);}
  }
  async function newOrder(){
    if(!batch || lock.current)return;
    lock.current=true;setBusy(true);setError('');
    try{
      const draft=await store.openCurrencyDraft(null,batch);
      close();
      router.push({pathname:'/order/new',params:{draftId:draft.requestId}});
    }catch(cause){setError(errorMessage(cause));}
    finally{lock.current=false;setBusy(false);}
  }
  function confirm(action:BatchAction,label:string){
    Alert.alert(label,batch?.name,[{text:tr('取消'),style:'cancel'},{text:label,onPress:()=>void commit(action)}]);
  }
  const tools=[
    {title:tr('採購匯總'),icon:'list-outline',pathname:'/procurement',arrivals:false},
    {title:tr('到貨管理'),icon:'cube-outline',pathname:'/procurement',arrivals:true},
    {title:tr('批次收支'),icon:'bar-chart-outline',pathname:'/batch-business',arrivals:false},
  ] as const;
  const expired=!!batch?.cutoff && batch.cutoff<today;
  const invalid=!!dates.cutoff && !!dates.expected_arrival && dates.expected_arrival<dates.cutoff;
  const toggleLabel=batch?.closed?tr('重新接單'):tr('立即截單');
  return <Modal presentationStyle="pageSheet" visible animationType="slide" onRequestClose={()=>{if(!lock.current)close();}}>
    <SafeAreaView style={s.page}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={e.content}>
        <SectionHeading title={!batch?tr('新增批次'):editing?tr('編輯批次'):tr('批次詳情')}
          right={<TextAction title={editing?tr('取消'):tr('關閉')} onPress={close} disabled={busy}/>}/>
        {editing?<CompactField label={tr('批次名稱')} placeholder={tr('例如：日本代購 1 月第一團')} value={name}
          autoCorrect={false} editable={!busy} onChangeText={value=>{setName(value);setError('');}}/>:
          <View style={e.row}>
            <View style={{flex:1,gap:5}}>
              <Text style={e.pageTitle}>{name}</Text>
              <Text style={e.caption}>{batch && statusName(batchStatus(batch,today))}</Text>
            </View>
            {batch && !batch.archived && <TextAction title={tr('編輯')} icon="create-outline" disabled={busy} onPress={()=>setEditing(true)}/>}
          </View>}
        <View style={[e.surface,{paddingHorizontal:14}]}>
          {(['cutoff','expected_arrival'] as const).map(key=><View key={key}>
            {key==='expected_arrival' && <View style={e.divider}/>}
            <Pressable disabled={!editing||busy} accessibilityRole={editing?'button':'text'}
              style={[e.rowWrap,{minHeight:54,alignItems:'center',paddingVertical:8}]}
              onPress={()=>{Keyboard.dismiss();setField(field===key?undefined:key);}}>
              <Text style={[e.body,{flexGrow:1}]}>{dateLabel(key)}</Text>
              <Text style={e.caption}>{dates[key]??tr('未設定')}</Text>
              {editing && <Ionicons name="calendar-outline" size={18} color={color.muted}/>}
            </Pressable>
          </View>)}
        </View>
        {!editing && batch && <View style={[e.surface,{paddingHorizontal:14}]}>
          {tools.filter(tool=>!tool.arrivals || tracking).map((tool,index)=><View key={tool.icon}>
            {index>0 && <View style={e.divider}/>}
            <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{disabled:busy}}
              style={({pressed})=>[e.menuRow,pressed&&e.pressed]}
              onPress={()=>{
                close();
                router.push({pathname:tool.pathname,params:{id:batch.id,...(tool.arrivals?{mode:'arrivals'}:{})}});
              }}>
              <Ionicons name={tool.icon} size={20} color={color.ink} accessible={false}/>
              <Text style={[e.body,{flex:1}]}>{tool.title}</Text>
              <Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false}/>
            </Pressable>
          </View>)}
        </View>}
        {editing && field && <BatchCalendar key={field} field={field} value={dates[field]} today={today}
          select={day=>{setDates({...dates,[field]:day});setField(undefined);setError('');}}/>}
        {editing && <Text style={invalid?e.error:e.caption}>{invalid?tr('預計到貨日期不能早於截單日期。'):tr('日期選填。截單當日仍可接單，以香港時間為準。')}</Text>}
        {!!error && <ErrorNotice message={trMessage(error)}/>}
        {editing?<ActionButton title={tr('儲存批次')} busy={busy} disabled={!name.trim()||invalid} onPress={()=>void commit()}/>:
          batch?.archived?<TextAction title={tr('恢復批次')} disabled={busy} onPress={()=>confirm('restore',tr('恢復批次'))}/>:
          <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
            {expired?<Text style={[e.caption,{flexGrow:1,flexBasis:160}]}>{tr('截單日期已過，請先更改或清除日期。')}</Text>:
              <TextAction title={toggleLabel} disabled={busy} onPress={()=>confirm(batch?.closed?'reopen':'close',toggleLabel)}/>}
            <TextAction title={tr('封存批次')} icon="archive-outline" disabled={busy} onPress={()=>confirm('archive',tr('封存批次'))}/>
          </View>}
        {!editing && batch && <View style={{gap:8}}>
          <SectionHeading title={tr('相關訂單')+(orders?' · '+orders.length:'')} right={batchStatus(batch,today)==='open' &&
            <TextAction title={tr('新增訂單')} icon="add" disabled={busy} onPress={newOrder}/>}/>
          {orders?.length===0 && <Text style={e.caption}>{tr('此批次尚未有訂單。')}</Text>}
          {orders?.map(item=><Pressable key={item.id} accessibilityRole="button" disabled={busy}
            onPress={()=>{close();router.push({pathname:'/order/[id]',params:{id:item.id}});}}
            style={({pressed})=>[e.surface,e.inset,{gap:6},pressed&&e.pressed]}>
            <View style={e.rowWrap}>
              <Text style={[e.body,{flexGrow:1}]}>{item.buyer_identifier}</Text>
              <Text style={e.numeric}>{orderMoney(item.total_cents,item.currency,true)}</Text>
            </View>
            <View style={e.rowWrap}><Text style={[e.caption,{flexGrow:1}]}>{item.order_number}</Text><OrderStates order={item} compact/></View>
          </Pressable>)}
        </View>}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

function BatchCalendar({field,value,today,select}:{field:DateField;value:string|null;today:string;select:(day:string|null)=>void}){
  const {locale}=useLanguage();
  const [month,setMonth]=useState((value??today).slice(0,7));
  const offset=new Date(month+'-01T00:00:00Z').getUTCDay();
  const count=Number(monthDay(month,0,1).slice(8));
  const weekdays=locale==='en'?['Su','Mo','Tu','We','Th','Fr','Sa']:Array.from('日一二三四五六');
  return <View>
    <SectionHeading title={dateLabel(field)} right={<TextAction title={tr('清除日期')} onPress={()=>select(null)}/>}/>
    <View style={[e.row,{justifyContent:'space-between'}]}>
      <TextAction title={tr('上個月')} disabled={month==='1970-01'} onPress={()=>setMonth(monthDay(month,1,-1).slice(0,7))}/>
      <Text style={e.fieldLabel}>{month}</Text>
      <TextAction title={tr('下個月')} disabled={month==='9999-12'} onPress={()=>setMonth(monthDay(month,1,1).slice(0,7))}/>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {weekdays.map(day=><Text key={day} style={[e.caption,{width:'14.28%',textAlign:'center'}]}>{day}</Text>)}
      {Array.from({length:offset+count},(_,i)=>{
        if(i<offset)return <View key={i} style={{width:'14.28%'}}/>;
        const day=monthDay(month,i-offset+1);
        return <Pressable key={day} accessibilityRole="button" accessibilityLabel={day} accessibilityState={{selected:value===day}}
          onPress={()=>select(day)} style={{minHeight:44,width:'14.28%',borderRadius:10,justifyContent:'center',
            backgroundColor:day===value?color.ink:day===today?color.mutedSurface:undefined}}>
          <Text style={[e.body,{textAlign:'center',color:day===value?color.surface:color.ink}]}>{i-offset+1}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
