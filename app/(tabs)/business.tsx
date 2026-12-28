import { useEffect, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActionSheetIOS, Alert, AppState, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useApp } from '../../src/AppProvider';
import { errorMessage } from '../../src/domain/model';
import { businessRange, hongKongDay } from '../../src/domain/businessDates';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '../../src/domain/staged/currency';
import { tr, trMessage } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { color, ErrorNotice, Loading, s } from '../../src/ui/common';
import { BusinessDates, type Selection } from '../../src/ui/BusinessDates';
import { AmountRow, SectionHeading, TextAction, e } from '../../src/ui/editorial';
import { signedAmount } from '../../src/ui/OrderCosts';

export default function Business() {
  useLanguage();
  const {store,version}=useApp(),router=useRouter();
  const [today,setToday]=useState(()=>hongKongDay(new Date()));
  const [selection,setSelection]=useState<Selection>('month');
  const [picking,setPicking]=useState(false),[expanded,setExpanded]=useState(false);
  const [code,setCode]=useState<CurrencyCode>('HKD');
  const {start,end}=typeof selection==='string'?businessRange(selection,today):selection;
  useEffect(()=>{
    const refresh=()=>setToday(hongKongDay(new Date()));
    const subscription=AppState.addEventListener('change',refresh);
    const timer=setInterval(refresh,60000);
    return ()=>{subscription.remove();clearInterval(timer);};
  },[]);
  const [missing,setMissing]=useState(false);
  const [result,setResult]=useState<Awaited<ReturnType<typeof store.getBusinessOverview>>|null>(null);
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    store.getBusinessOverview(code,{start,end}).then(data=>{if(live){setResult(data);setError('');}})
      .catch(cause=>{if(live){setResult(null);setError(errorMessage(cause));}});
    return ()=>{live=false;};
  },[store,version,code,start,end,retry]);
  const data=result?.range?.start===start&&result.range.end===end&&result.currency===code?result:null;
  const onlyMissing=missing && !!data?.incomplete;
  const rows=data?.rows??[];
  const money=(value:number|null)=>signedAmount(value,code);
  function currencyMenu() {
    ActionSheetIOS.showActionSheetWithOptions({title:tr('貨幣'),options:[...SUPPORTED_CURRENCIES,tr('取消')],
      cancelButtonIndex:SUPPORTED_CURRENCIES.length},index=>{
      if(SUPPORTED_CURRENCIES[index]) {setCode(SUPPORTED_CURRENCIES[index]);setMissing(false);}
    });
  }
  return <SafeAreaView edges={['left','right','top']} style={s.page}>
    {picking && <BusinessDates today={today} selection={selection} close={()=>setPicking(false)}
      apply={value=>{setSelection(value);setMissing(false);setPicking(false);}}/>}
    <FlatList data={onlyMissing?rows.filter(row=>row.earnings===null):rows} keyExtractor={r=>r.id} contentContainerStyle={[e.content,{gap:8}]}
      ListHeaderComponent={<View style={{gap:12}}>
        <View style={e.row}>
          <Text accessibilityRole="header" style={[e.pageTitle,{flex:1}]}>{tr('經營概況')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('統計說明')} style={e.iconButton}
            onPress={()=>Alert.alert(tr('統計說明'),tr('按香港時間統計，包含起止兩天。銷售及直接成本按結清日期計算，退款按確認退款日期扣減。僅供經營分析，不作會計、稅務或現金流報表。'))}>
            <Ionicons name="information-circle-outline" size={22} color={color.muted}/>
          </Pressable>
        </View>
        <View style={e.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('日期範圍')} accessibilityValue={{text:start+' – '+end}}
            style={[e.row,e.surface,{flex:1,minHeight:44,paddingHorizontal:10,gap:5}]} onPress={()=>setPicking(true)}>
            <Ionicons name="calendar-outline" size={17} color={color.muted}/>
            <Text style={[e.fieldLabel,{flex:1}]}>{start===end?start:start+' – '+(start.slice(0,4)===end.slice(0,4)?end.slice(5):end)}</Text>
            <Ionicons name="chevron-down" size={14} color={color.muted}/>
          </Pressable>
          <View style={[e.surface,{paddingHorizontal:6}]}>
            <TextAction title={code} icon="chevron-down" onPress={currencyMenu}/>
          </View>
        </View>
        {error?<ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>:!data?<Loading/>:<>
          <View style={[e.surface,e.inset,{gap:8}]}>
            <View style={e.rowWrap}>
              <View style={{flexGrow:1,maxWidth:'100%'}}><Text style={e.caption}>{tr('淨銷售額')}</Text>
                <Text style={e.pageTitle}>{money(data.net)}</Text></View>
              <View style={{flexGrow:1,maxWidth:'100%'}}><Text style={e.caption}>{tr('訂單利潤')}</Text>
                <Text style={[e.pageTitle,data.earnings!==null&&data.earnings>0&&{color:color.green}]}>{money(data.earnings)}</Text></View>
            </View>
            <View style={e.divider}/>
            <View style={[e.rowWrap,{justifyContent:'space-between',rowGap:0}]}>
              <Text style={e.sectionTitle}>{tr`已結清 ${data.settled} 張`}</Text>
              <TextAction title={tr('收支明細')} icon={expanded?'chevron-up':'chevron-down'} onPress={()=>setExpanded(v=>!v)}/>
            </View>
            {!!data.incomplete && <Pressable accessibilityRole="button" accessibilityState={{selected:onlyMissing}}
              style={[e.row,{minHeight:44}]} onPress={()=>setMissing(v=>!v)}>
              <Text style={[e.actionText,{flex:1,color:color.amber}]}>{tr`${data.incomplete} 張訂單待補成本`}</Text>
              <Ionicons name={onlyMissing?'close-circle-outline':'chevron-forward'} color={color.amber} size={18}/>
            </Pressable>}
            {expanded && <>
              <View style={e.divider}/>
              {data.earnings!==null && data.earnings>0 && data.net>data.earnings && !data.excluded && <View style={{gap:4}}>
                <View style={{flexDirection:'row',height:7,borderRadius:4,overflow:'hidden'}}>
                  <View style={{flex:(data.net-data.earnings)/data.net,backgroundColor:color.line}}/>
                  <View style={{flex:data.earnings/data.net,backgroundColor:color.green}}/>
                </View>
                <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
                  <Text style={e.caption}>{tr('直接成本')} {money(data.net-data.earnings)}</Text>
                  <Text style={[e.caption,{color:color.green}]}>{tr('訂單利潤')}</Text>
                </View>
              </View>}
              <AmountRow label={tr('利潤率')} value={data.margin===null?'—':data.margin.toFixed(2)+'%'}/>
              <View style={e.divider}/>
              <AmountRow label={tr('銷售額')} value={money(data.sales)}/>
              <AmountRow label={tr('退款額')} value={money(data.refund)}/>
              <AmountRow label={tr('商品總成本')} value={money(data.goods)}/>
              <AmountRow label={tr('實際運費成本')} value={money(data.freight)}/>
            </>}
          </View>
          {!!data.excluded && <Text style={e.error}>{tr`此貨幣有 ${data.excluded} 張訂單的收款紀錄無法核實，未納入統計。`}</Text>}
          <SectionHeading title={onlyMissing?tr('待補成本訂單'):tr('相關訂單')}/>
        </>}
      </View>}
      ListEmptyComponent={data?<Text style={e.caption}>{tr('期間內沒有此貨幣的結清或退款紀錄。')}</Text>:undefined}
      renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/order/[id]',params:{id:item.id}})}
        style={({pressed})=>[{gap:4,paddingVertical:8,borderBottomWidth:1,borderColor:color.line},pressed&&e.pressed]}>
        <View style={e.row}>
          <Text style={[e.fieldLabel,{flex:1}]}>{item.number}</Text>
          <Text style={e.numeric}>{tr('期間利潤')} {money(item.earnings)}</Text>
        </View>
        <View style={e.row}>
          <Text style={[e.caption,{flex:1}]} numberOfLines={1}>{item.buyer}</Text>
          <Text style={[e.caption,{flexShrink:1,textAlign:'right'}]}>
            {[item.sales?tr('銷售額')+' '+money(item.sales):'',item.refund?tr('退款額')+' '+money(item.refund):''].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>}/>
  </SafeAreaView>;
}
