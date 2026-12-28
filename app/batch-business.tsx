import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActionSheetIOS, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApp } from '../src/AppProvider';
import type { OrderStore } from '../src/data/store';
import { errorMessage } from '../src/domain/model';
import { tr, trMessage } from '../src/i18n';
import { useLanguage } from '../src/i18n/react';
import { color, ErrorNotice, Loading, s } from '../src/ui/common';
import { AmountRow, TextAction, e } from '../src/ui/editorial';
import { signedAmount } from '../src/ui/OrderCosts';

type Result=Awaited<ReturnType<OrderStore['getBatchBusiness']>>;
type Report=Result['reports'][number];
const filters=['all','unpaid','pending','completed','refunded','missing'] as const;
type Filter=typeof filters[number];

function choose<T extends string>(title:string,values:readonly T[],label:(key:T)=>string,apply:(key:T)=>void){
  ActionSheetIOS.showActionSheetWithOptions({title,options:[...values.map(label),tr('取消')],
    cancelButtonIndex:values.length},i=>{if(values[i])apply(values[i]);});
}

export default function BatchBusiness(){
  useLanguage();
  const {id}=useLocalSearchParams<{id:string}>();
  const {store,version}=useApp(),router=useRouter();
  const [retry,setRetry]=useState(0);
  const [response,setResponse]=useState<{
    id:string;version:number;retry:number;result?:Result;error?:string;
  }>();
  const [code,setCode]=useState<Report['currency']>();
  const [filter,setFilter]=useState<Filter>('all'),[expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let live=true;
    store.getBatchBusiness(id).then(result=>{if(live)setResponse({id,version,retry,result});})
      .catch(cause=>{if(live)setResponse({id,version,retry,error:errorMessage(cause)});});
    return ()=>{live=false;};
  },[store,version,id,retry]);
  const labels={all:tr('全部'),unpaid:tr('待付款'),pending:tr('待履約'),completed:tr('已完成'),
    refunded:tr('已退款'),missing:tr('待補成本訂單')};
  if(!response||response.id!==id||response.version!==version||response.retry!==retry)return <Loading/>;
  const {error,result}=response;
  if(error)return <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>;
  if(!result||result.id!==id)return <Loading/>;
  const {reports,name}=result;
  const data=reports.find(r=>r.currency===code)??reports[0];
  const money=(value:number|null)=>signedAmount(value,data.currency);
  const active=filter==='missing'&&!data?.incomplete?'all':filter;
  const rows=data?.rows.filter(row=>active==='missing'?row.missing:active==='all'||row.status===active)??[];
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <FlatList data={rows} keyExtractor={item=>item.id} contentContainerStyle={[e.content,{gap:8}]}
      ListHeaderComponent={<View style={{gap:10}}>
        <View style={e.row}>
          <Text style={[e.sectionTitle,{flex:1}]}>{name}</Text>
          {reports.length>1?<TextAction title={data.currency} icon="chevron-down"
            onPress={()=>choose(tr('貨幣'),reports.map(r=>r.currency),v=>v,v=>{setCode(v);setFilter('all');})}/>
            :data?<Text style={e.fieldLabel}>{data.currency}</Text>:null}
          <Pressable accessibilityRole="button" accessibilityLabel={tr('統計說明')} style={e.iconButton}
            onPress={()=>Alert.alert(tr('統計說明'),tr('按目前所屬批次及貨幣統計，不限日期。銷售額包含已退款訂單，退款只扣一次，保留實際成本。待收金額已扣除預付款，不計入銷售額。未付款取消及已移除訂單不計。'))}>
            <Ionicons name="information-circle-outline" size={22} color={color.muted}/>
          </Pressable>
        </View>
        {!!data?.excluded && <Text style={e.error}>{tr`此貨幣有 ${data.excluded} 張訂單的收款紀錄無法核實，未納入統計。`}</Text>}
        {!!data?.rows.length && <>
          <View style={[e.surface,e.inset,{gap:8}]}>
            <View style={e.rowWrap}>
              <View style={{flexGrow:1,maxWidth:'100%'}}><Text style={e.caption}>{tr('淨銷售額')}</Text>
                <Text style={e.pageTitle}>{money(data.net)}</Text></View>
              <View style={{flexGrow:1,maxWidth:'100%'}}><Text style={e.caption}>{tr('訂單利潤')}</Text>
                <Text style={[e.pageTitle,data.earnings!==null&&data.earnings>0&&{color:color.green}]}>{money(data.earnings)}</Text></View>
            </View>
            <Text style={e.fieldLabel}>{tr`共 ${data.rows.length} 張 · 已結清 ${data.settled} 張（含退款 ${data.refunded} 張）`}</Text>
            <Text style={e.caption}>{tr`待付款 ${data.unpaid} · 待履約 ${data.pending} · 已完成 ${data.completed}`}</Text>
            <AmountRow label={tr('待收金額')} value={money(data.outstanding)}/>
            {!!data.incomplete && <Pressable accessibilityRole="button" accessibilityState={{selected:active==='missing'}}
              style={[e.row,{minHeight:44}]} onPress={()=>setFilter(active==='missing'?'all':'missing')}>
              <Text style={[e.actionText,{flex:1,color:color.amber}]}>{tr`${data.incomplete} 張訂單待補成本`}</Text>
              <Ionicons name={active==='missing'?'close-circle-outline':'chevron-forward'} color={color.amber} size={18}/>
            </Pressable>}
            <View style={e.divider}/>
            <TextAction title={tr('收支明細')} icon={expanded?'chevron-up':'chevron-down'} onPress={()=>setExpanded(v=>!v)}/>
            {expanded && <>
              <AmountRow label={tr('銷售額')} value={money(data.sales)}/>
              <AmountRow label={tr('退款額')} value={money(data.refund)}/>
              <AmountRow label={tr('商品總成本')} value={money(data.goods)}/>
              <AmountRow label={tr('實際運費成本')} value={money(data.freight)}/>
              <AmountRow label={tr('利潤率')} value={data.margin===null?'—':data.margin.toFixed(2)+'%'}/>
            </>}
          </View>
          <View style={e.rowWrap}>
            <Text style={[e.sectionTitle,{flexGrow:1}]}>{tr('相關訂單')}</Text>
            <TextAction title={labels[active]} icon="chevron-down"
              onPress={()=>choose(tr('篩選相關訂單'),filters.filter(k=>k!=='missing'||!!data.incomplete),k=>labels[k],setFilter)}/>
          </View>
        </>}
      </View>}
      ListEmptyComponent={<Text style={e.caption}>{data?.rows.length?tr('沒有符合的訂單'):tr('此批次暫無可統計的訂單。')}</Text>}
      renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/order/[id]',params:{id:item.id}})}
        style={({pressed})=>[{gap:4,paddingVertical:8,borderBottomWidth:1,borderColor:color.line},pressed&&e.pressed]}>
        <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
          <Text style={e.fieldLabel}>{item.number}</Text>
          <Text style={e.numeric}>{item.status==='unpaid'?tr('待收金額')+' '+money(item.due):tr('訂單利潤')+' '+money(item.earnings)}</Text>
        </View>
        <View style={e.row}>
          <Text style={[e.caption,{flex:1}]} numberOfLines={1}>{item.buyer}</Text>
          <Text style={e.caption}>{labels[item.status]}</Text>
        </View>
      </Pressable>}/>
  </SafeAreaView>;
}
