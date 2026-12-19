import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../AppProvider';
import type { OrderStore } from '../data/store';
import { lineCost, profit } from '../data/costs';
import type { CurrencyOrder } from '../domain/currencyOrder';
import { errorMessage } from '../domain/model';
import type { CurrencyCode } from '../domain/staged/currency';
import { getMinorUnitDigits } from '../domain/staged/currency';
import { moneyFromMinor, moneyInputText, parseMoney } from '../domain/staged/money';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { ErrorNotice, s } from './common';
import { orderMoney } from './currencyPresentation';
import { ActionButton, AmountRow, CompactField, SectionHeading, TextAction, e } from './editorial';

type Costs=Awaited<ReturnType<OrderStore['getOrderCosts']>>;
export function signedAmount(value:number|null,currency:CurrencyCode) {
  return value===null?'—':(value<0?'−':'')+orderMoney(Math.abs(value),currency);
}

export function ProfitRows({data,estimate=false,hideProfit=false}:{data:ReturnType<typeof profit>&{currency:CurrencyCode};estimate?:boolean;hideProfit?:boolean}) {
  const money=(n:number|null)=>signedAmount(n,data.currency);
  return <>
    <AmountRow label={tr('銷售額')} value={money(data.sales)}/>
    <AmountRow label={tr('退款額')} value={money(data.refund)}/>
    <AmountRow label={tr('淨銷售額')} value={money(data.net)}/>
    <AmountRow label={tr('商品總成本')} value={money(data.goods)}/>
    <AmountRow label={tr('實際運費成本')} value={money(data.freight)}/>
    <View style={e.divider}/>
    <AmountRow label={estimate?tr('預計利潤'):tr('訂單利潤')} value={hideProfit?'—':money(data.earnings)} total/>
    <AmountRow label={tr('利潤率')} value={!hideProfit && data.margin!==null?data.margin.toFixed(2)+'%':'—'}/>
    {data.earnings===null && <Text style={e.caption}>{tr('成本未完整記錄，暫不計算利潤。')}</Text>}
  </>;
}

function CostEditor({data,close}:{data:Costs;close:()=>void}) {
  const {store}=useApp(),code=data.currency;
  const initial=(value:number|null)=>value===null?'':moneyInputText(moneyFromMinor(code,value));
  const [inputs,setInputs]=useState(()=>[...data.items.map(i=>initial(i.unit)),initial(data.freight)]);
  const [busy,setBusy]=useState(false),lock=useRef(false),[error,setError]=useState('');
  const values=inputs.map((text,i)=>{
    try {
      const unit=text.trim()?parseMoney(text,code).minor:null;
      return {unit,total:unit===null?null:lineCost(unit,data.items[i]?.quantity??1)};
    } catch {return null;}
  });
  async function save() {
    if(lock.current||values.includes(null)) return;
    lock.current=true;
    setBusy(true);
    try {
      await store.saveOrderCosts({...data,freight:values[data.items.length]!.unit,
        items:data.items.map((item,i)=>({id:item.id,unit:values[i]!.unit}))});
      close();
    } catch(cause) {
      setError(errorMessage(cause));
      lock.current=false;
      setBusy(false);
    }
  }
  function field(i:number,label:string) {
    return <CompactField label={label} value={inputs[i]} editable={!busy} keyboardType={getMinorUnitDigits(code)?'decimal-pad':'number-pad'}
      leading={<Text style={e.caption}>{code}</Text>} placeholder={tr('未記錄')}
      error={values[i]?undefined:tr('請核對成本金額、貨幣及商品資料。')}
      onChangeText={text=>{setError('');setInputs(old=>old.map((v,n)=>n===i?text:v));}}/>;
  }
  return <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>{if(!lock.current)close();}}>
    <SafeAreaView style={s.page}><KeyboardAvoidingView behavior="padding" style={{flex:1}}>
      <ScrollView contentContainerStyle={e.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false}>
        <SectionHeading title={tr('編輯成本')} right={<TextAction title={tr('取消')} disabled={busy} onPress={close}/>}/>
        <Text style={e.caption}>{tr('留空代表未記錄。沒有成本請填 0。成本只供店主查看。')}</Text>
        {data.items.map((item,i)=><View key={item.id} style={[e.surface,e.inset]}>
          <Text style={e.fieldLabel}>{i+1}. {item.name} × {item.quantity}</Text>
          {field(i,tr('單位成本'))}
          <AmountRow label={tr('品項成本')} value={signedAmount(values[i]?.total??null,code)}/>
        </View>)}
        {field(data.items.length,tr('實際運費成本'))}
        <Text style={e.caption}>{tr('只填商家實際承擔的運費。向客戶收取的運費已計入銷售額。')}</Text>
        {!!error && <ErrorNotice message={trMessage(error)}/>}
        <ActionButton title={tr('儲存成本')} busy={busy} disabled={values.includes(null)} onPress={save}/>
      </ScrollView>
    </KeyboardAvoidingView></SafeAreaView>
  </Modal>;
}

export function OrderCosts({order,valid}:{order:CurrencyOrder;valid:boolean}) {
  useLanguage();
  const {store,version}=useApp(),[data,setData]=useState<Costs|null>(null),[editing,setEditing]=useState<Costs|null>(null);
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let live=true;
    store.getOrderCosts(order.id).then(result=>{if(live){setData(result);setError('');}})
      .catch(cause=>{if(live){setData(null);setError(errorMessage(cause));}});
    return ()=>{live=false;};
  },[store,version,order.id,order.revision,retry]);
  if(error) return <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>;
  if(!data||data.orderRevision!==order.revision) return null;
  const cancelled=order.order_status==='cancelled'&&order.payment_status==='unpaid';
  return <View style={[e.surface,e.inset]}>
    <SectionHeading title={tr('成本及利潤')} right={valid&&!cancelled?<TextAction title={tr('編輯成本')} onPress={()=>setEditing(data)}/>:undefined}/>
    <ProfitRows data={data} estimate={order.payment_status==='unpaid'&&!cancelled} hideProfit={cancelled||!valid}/>
    {cancelled && <Text style={e.caption}>{tr('已取消，未計入經營概況。')}</Text>}
    {editing && <CostEditor data={editing} close={()=>{setEditing(null);setRetry(n=>n+1);}}/>}
  </View>;
}
