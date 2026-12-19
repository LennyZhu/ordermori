import { useEffect, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useApp } from '../src/AppProvider';
import { errorMessage } from '../src/domain/model';
import { hongKongMonth } from '../src/domain/quota';
import type { CurrencyCode } from '../src/domain/staged/currency';
import { tr, trMessage } from '../src/i18n';
import { useLanguage } from '../src/i18n/react';
import { ErrorNotice, Loading, s } from '../src/ui/common';
import { CurrencyChoices } from '../src/ui/CurrencyChoices';
import { AmountRow, SectionHeading, TextAction, e } from '../src/ui/editorial';
import { ProfitRows, signedAmount } from '../src/ui/OrderCosts';

function shift(month:string,by:number) {
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+by,1)).toISOString().slice(0,7);
}
export default function Business() {
  useLanguage();
  const {store,version}=useApp(),router=useRouter();
  const current=hongKongMonth(new Date().toISOString());
  const [month,setMonth]=useState(current),[code,setCode]=useState<CurrencyCode>('HKD');
  const [result,setResult]=useState<Awaited<ReturnType<typeof store.getBusinessOverview>>|null>(null);
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    store.getBusinessOverview(code,month).then(data=>{if(live){setResult(data);setError('');}})
      .catch(cause=>{if(live){setResult(null);setError(errorMessage(cause));}});
    return ()=>{live=false;};
  },[store,version,code,month,retry]);
  const data=result?.month===month&&result.currency===code?result:null;
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <FlatList data={data?.rows??[]} keyExtractor={r=>r.id} contentContainerStyle={[e.content,{gap:12}]}
      ListHeaderComponent={<View style={{gap:12}}>
        <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
          <TextAction title={tr('上個月')} icon="chevron-back" disabled={month==='1970-01'} onPress={()=>setMonth(shift(month,-1))}/>
          <Text style={e.sectionTitle}>{month}</Text>
          <TextAction title={tr('下個月')} disabled={month>=current} onPress={()=>setMonth(shift(month,1))}/>
        </View>
        <CurrencyChoices compact value={code} onChange={setCode}/>
        {error?<ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>:!data?<Loading/>:<>
          <View style={[e.surface,e.inset]}>
            <Text style={e.fieldLabel}>{tr`已結清 ${data.settled} 張 · 成本未完整 ${data.incomplete} 張`}</Text>
            <ProfitRows data={data}/>
          </View>
          {!!data.excluded && <Text style={e.error}>{tr`此貨幣有 ${data.excluded} 張訂單的收款紀錄無法核實，未納入統計。`}</Text>}
          <Text style={e.caption}>{tr('按香港時間統計。銷售及直接成本計入結清月份，退款計入確認退款月份。僅供經營分析，不作會計、稅務或現金流報表。')}</Text>
          <SectionHeading title={tr('相關訂單')}/>
        </>}
      </View>}
      ListEmptyComponent={data?<Text style={e.caption}>{tr('本月沒有此貨幣的結清或退款紀錄。')}</Text>:undefined}
      renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/order/[id]',params:{id:item.id}})}
        style={({pressed})=>[e.surface,e.inset,pressed&&e.pressed]}>
        <Text style={e.fieldLabel}>{item.number} · {item.buyer}</Text>
        {!!item.sales && <AmountRow label={tr('銷售額')} value={signedAmount(item.sales,code)}/>}
        {!!item.refund && <AmountRow label={tr('退款額')} value={signedAmount(item.refund,code)}/>}
        <AmountRow label={tr('本月利潤')} value={item.earnings===null?tr('成本未完整'):signedAmount(item.earnings,code)}/>
      </Pressable>}/>
  </SafeAreaView>;
}
