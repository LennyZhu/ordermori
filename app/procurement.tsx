import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../src/AppProvider';
import { loadNativeClipboardWriter } from '../src/data/paymentClipboardNative';
import { errorMessage } from '../src/domain/model';
import { procurement, procurementText, type ProcurementSource } from '../src/domain/procurement';
import { tr, trMessage } from '../src/i18n';
import { useLanguage } from '../src/i18n/react';
import { statusLabel, statusColor } from '../src/ui/arrivalPresentation';
import { color, ErrorNotice, Loading, s } from '../src/ui/common';
import { CompactField, TextAction, e } from '../src/ui/editorial';

type Product=ReturnType<typeof procurement>['products'][number];

function Breakdown({counts}:{counts:Product['counts']}){
  return <View style={e.rowWrap}>
    {(['pending','arrived','out_of_stock','untracked'] as const).map(key=>{
      const status=key==='untracked'?null:key;
      return counts[key]>0 && <Text key={key} style={[e.caption,{color:statusColor(status)}]}>{statusLabel(status)} {counts[key]}</Text>;
    })}
  </View>;
}

function Toggle({label,checked,toggle}:{label:string;checked:boolean;toggle:()=>void}){
  return <Pressable accessibilityRole="checkbox" accessibilityState={{checked}} onPress={toggle}
    style={[e.row,{minHeight:44,gap:6,paddingRight:8}]}>
    <Ionicons name={checked?'checkbox':'square-outline'} size={20} color={checked?color.ink:color.muted}/>
    <Text style={e.fieldLabel}>{label}</Text>
  </Pressable>;
}

export default function Procurement(){
  useLanguage();
  const {id}=useLocalSearchParams<{id:string}>();
  const {store,version}=useApp();
  const router=useRouter();
  const [snapshot,setSnapshot]=useState<{id:string;version:number;source:ProcurementSource}>();
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  const [search,setSearch]=useState(''),[expanded,setExpanded]=useState('');
  const [paidOnly,setPaidOnly]=useState(false),[pendingOnly,setPendingOnly]=useState(false);
  const [copying,setCopying]=useState(false);
  useEffect(()=>{
    let live=true;
    store.batchProcurement(id).then(source=>{
      if(live){
        setSnapshot({id,version,source});setError('');
        if(!source.tracking)setPendingOnly(false);
      }
    }).catch(cause=>{if(live)setError(errorMessage(cause));});
    return ()=>{live=false;};
  },[id,store,version,retry]);
  const source=snapshot?.id===id && snapshot.version===version?snapshot.source:undefined;
  const summary=useMemo(()=>source && procurement(source,{search,paidOnly,pendingOnly}),[source,search,paidOnly,pendingOnly]);
  if(error)return <View style={e.content}><ErrorNotice message={trMessage(error)} retry={()=>{setError('');setRetry(n=>n+1);}}/></View>;
  if(!source || !summary)return <Loading/>;
  const tracking=source.tracking;
  async function copy(){
    if(copying || !summary?.products.length)return;
    setCopying(true);
    try{
      const text=procurementText(summary.products);
      const fresh=await store.batchProcurement(id);
      if(fresh.tracking!==tracking || text!==procurementText(procurement(fresh,{search,paidOnly,pendingOnly}).products)){
        setRetry(n=>n+1);
        Alert.alert(tr('採購匯總'),tr('資料已變更，請重新核對。'));
        return;
      }
      if(!await loadNativeClipboardWriter()(text))throw new Error();
      Alert.alert(tr('採購匯總'),tr('已複製商品、規格及數量。'));
    }catch{
      Alert.alert(tr('採購匯總'),tr('暫時無法使用系統剪貼簿，請稍後再試。'));
    }finally{setCopying(false);}
  }
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <FlatList data={summary.products} keyExtractor={item=>item.key} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={[e.content,{gap:10}]}
      ListHeaderComponent={<View style={{gap:8}}>
        <Text style={e.sectionTitle}>{source.name}</Text>
        {!!source.lines.length && <>
          <CompactField value={search} onChangeText={setSearch} autoCorrect={false} placeholder={tr('搜尋商品名稱或規格')}
            accessibilityLabel={tr('搜尋商品名稱或規格')} leading={<Ionicons name="search-outline" color={color.muted} size={18}/>}/>
          <View style={e.rowWrap}>
            <Toggle label={tr('只看已付款')} checked={paidOnly} toggle={()=>setPaidOnly(v=>!v)}/>
            {tracking && <Toggle label={tr('只看未到貨')} checked={pendingOnly} toggle={()=>setPendingOnly(v=>!v)}/>}
          </View>
          <Text style={e.caption}>{!tracking?tr('統計待履約訂單的訂購數量。'):pendingOnly?
            tr('只計待履約訂單中標記為未到貨的商品，不含未追蹤商品。'):tr('統計待履約訂單的訂購數量，包含已到貨及斷貨商品。')}</Text>
          <View style={e.rowWrap}>
            <Text style={[e.fieldLabel,{flexGrow:1}]}>{tr`${summary.orderCount} 張訂單 · ${summary.products.length} 款 · 共 ${summary.quantity} 件`}</Text>
            {!!summary.quantity && <TextAction title={tr('複製清單')} icon="copy-outline" disabled={copying} onPress={copy}/>}
          </View>
        </>}
      </View>}
      ListEmptyComponent={<Text style={[e.caption,{textAlign:'center',paddingVertical:28}]}>
        {source.lines.length?tr('找不到符合條件的商品。'):tr('此批次暫無待履約的商品。')}
      </Text>}
      renderItem={({item})=>{
        const open=expanded===item.key;
        return <View style={[e.surface,{paddingHorizontal:14}]}>
          <Pressable accessibilityRole="button" accessibilityState={{expanded:open}} onPress={()=>setExpanded(open?'':item.key)}
            style={{gap:6,minHeight:52,justifyContent:'center',paddingVertical:12}}>
            <View style={e.row}>
              <View style={{flex:1}}>
                <Text style={e.body}>{item.name}</Text>
                {!!item.variant && <Text style={e.caption}>{item.variant}</Text>}
              </View>
              <Text style={e.numeric}>× {item.quantity}</Text>
              <Ionicons name={open?'chevron-up':'chevron-down'} size={16} color={color.muted}/>
            </View>
            {tracking && !pendingOnly && <Breakdown counts={item.counts}/>}
          </Pressable>
          {open && Array.from(item.orders.values(),row=><View key={row.orderId}>
            <View style={e.divider}/>
            <Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/order/[id]',params:{id:row.orderId}})}
              style={[e.row,{minHeight:48,paddingVertical:10}]}>
              <View style={{flex:1,gap:3}}>
                <Text style={e.fieldLabel}>{row.buyer}</Text>
                <Text style={e.caption}>{row.number} · {row.payment==='paid'?tr('已付款'):tr('未付款')}</Text>
                {tracking && !pendingOnly && <Breakdown counts={row.counts}/>}
              </View>
              <Text style={e.fieldLabel}>× {row.quantity}</Text>
              <Ionicons name="chevron-forward" size={15} color={color.muted}/>
            </Pressable>
          </View>)}
        </View>;
      }}/>
  </SafeAreaView>;
}
