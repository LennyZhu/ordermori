import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { color, tokens } from './theme';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../AppProvider';
import type { OrderStore } from '../data/store';
import { lineCost } from '../data/costs';
import type { CurrencyOrder } from '../domain/currencyOrder';
import { errorMessage, type OrderItem } from '../domain/model';
import type { CurrencyCode } from '../domain/staged/currency';
import { getMinorUnitDigits } from '../domain/staged/currency';
import { moneyFromMinor, moneyInputText, parseMoney } from '../domain/staged/money';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { ErrorNotice, s } from './common';
import { compactMoney } from './currencyPresentation';
import { ActionButton, AmountRow, CompactField, SectionHeading, TextAction, e } from './editorial';

type Costs=Awaited<ReturnType<OrderStore['getOrderCosts']>>;
export function signedAmount(value:number|null,currency:CurrencyCode) {
  return value===null?'—':(value<0?'−':'')+compactMoney(Math.abs(value),currency);
}

type Prices=Pick<OrderItem,'id'|'unit_price_cents'>[];
function CostEditor({data,items,close}:{data:Costs;items:Prices;close:()=>void}) {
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
      <ScrollView contentContainerStyle={[e.content,{gap:12}]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={false}>
        <SectionHeading title={tr('編輯成本')} right={<TextAction title={tr('取消')} disabled={busy} onPress={close}/>}/>
        <Text style={e.caption}>{tr('留空代表未記錄。沒有成本請填 0。成本只供店主查看。')}</Text>
        {data.items.map((item,i)=>{
          const sale=items.find(row=>row.id===item.id);
          return <View key={item.id} style={{gap:6}}>
          <View style={e.divider}/>
          <Text style={e.fieldLabel}>{i+1}. {item.name} × {item.quantity}</Text>
          {sale && <Text style={e.caption}>{tr('銷售單價')} {signedAmount(sale.unit_price_cents,code)}</Text>}
          <View style={e.rowWrap}>
            <View style={{flexGrow:1,flexBasis:148}}>{field(i,tr('單位成本'))}</View>
            <View style={{flexGrow:1,alignItems:'flex-end'}}>
              <Text style={e.caption}>{tr('品項成本')}</Text>
              <Text style={e.numeric}>{signedAmount(values[i]?.total??null,code)}</Text>
            </View>
          </View>
        </View>;})}
        <View style={e.divider}/>
        {field(data.items.length,tr('實際運費成本'))}
        <Text style={e.caption}>{tr('只填商家實際承擔的運費。向客戶收取的運費已計入銷售額。')}</Text>
      </ScrollView>
      <View style={{paddingHorizontal:20,paddingVertical:10,gap:6}}>
        {!!error && <ErrorNotice message={trMessage(error)}/>}
        <ActionButton title={tr('儲存成本')} busy={busy} disabled={values.includes(null)} onPress={save}/>
      </View>
    </KeyboardAvoidingView></SafeAreaView>
  </Modal>;
}

export function OrderCosts({order,valid,items}:{order:CurrencyOrder;valid:boolean;items:Prices}) {
  const [expanded,setExpanded]=useState(false);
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
  const empty=data.freight===null && data.items.every(item=>item.unit===null);
  const money=(value:number|null)=>signedAmount(value,data.currency);
  const direct=data.goods===null || data.freight===null ? null : data.goods+data.freight;
  const showProfit=valid && !cancelled && direct!==null;
  const details=expanded?tr('收起明細'):tr('查看明細');
  const margin=data.margin===null?'—':data.margin.toFixed(2)+'%';
  return <View style={{gap:6}}>
    <SectionHeading title={tr('成本及利潤')} right={valid&&!cancelled?
      <TextAction icon="create-outline" title={empty?tr('記錄成本'):tr('編輯成本')} onPress={()=>setEditing(data)}/>:undefined}/>
    {empty && !data.refund && !cancelled ? <Text style={e.caption}>{tr('尚未記錄成本')}</Text> :
    <View style={[e.surface,{paddingLeft:14,paddingRight:6,paddingVertical:3}]}>
      <View style={{minHeight:tokens.touch,justifyContent:'center',paddingRight:8,paddingVertical:6,gap:6}}>
        {data.refund>0 && <AmountRow label={tr('退款額')} value={money(data.refund)}/>}
        {empty ? <Text style={e.caption}>{tr('尚未記錄成本')}</Text> : direct===null ?
          <Text style={e.caption}>{tr('成本未完整記錄，暫不計算利潤。')}</Text> : showProfit ?
          <AmountRow label={order.payment_status==='unpaid'?tr('預計利潤'):tr('訂單利潤')} value={money(data.earnings)} total/> :
          <AmountRow label={tr('直接成本')} value={money(direct)}/>}
        {cancelled && <Text style={e.caption}>{tr('已取消，未計入經營概況。')}</Text>}
      </View>
      {(!empty||data.refund>0) && <>
        <View style={[e.divider,{marginRight:8}]} />
        <Pressable accessibilityRole="button" accessibilityState={{expanded}}
          accessibilityLabel={showProfit ? undefined : details} accessibilityHint={details}
          onPress={()=>setExpanded(v=>!v)} style={({pressed})=>[e.row,{minHeight:tokens.touch},pressed&&e.pressed]}>
          {showProfit ? <View style={[e.rowWrap,{flex:1,rowGap:3,paddingVertical:6,justifyContent:'space-between'}]}>
            <Text style={e.caption}>{tr('直接成本')} {money(direct)}</Text>
            <Text style={e.caption}>{tr('利潤率')} {margin}</Text>
          </View> : <Text style={[e.actionText,{flex:1}]}>{details}</Text>}
          <View style={e.iconButton}><Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={color.muted} /></View>
        </Pressable>
        {expanded && <View style={{marginRight:8,paddingBottom:10,gap:8}}>
          <View style={e.divider}/>
          <AmountRow label={tr('銷售額')} value={money(data.sales)}/>
          <AmountRow label={tr('淨銷售額')} value={money(data.net)}/>
          <AmountRow label={tr('商品總成本')} value={money(data.goods)}/>
          <AmountRow label={tr('實際運費成本')} value={money(data.freight)}/>
        </View>}
      </>}
    </View>}
    {editing && <CostEditor data={editing} items={items} close={()=>{setEditing(null);setRetry(n=>n+1);}}/>}
  </View>;
}
