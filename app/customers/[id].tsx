import { useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useApp } from '../../src/AppProvider';
import type { Customer } from '../../src/data/customers';
import { errorMessage } from '../../src/domain/model';
import { tr, trMessage } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { CustomerForm } from '../../src/ui/Customers';
import { dateText, ErrorNotice, Loading, s } from '../../src/ui/common';
import { compactMoney, orderMoney } from '../../src/ui/currencyPresentation';
import { ActionButton, OrderStates, SectionHeading, TextAction, e } from '../../src/ui/editorial';

export default function CustomerDetail() {
  useLanguage();
  const {store,version}=useApp(),router=useRouter(),{id}=useLocalSearchParams<{id:string}>();
  const [accounts,setAccounts]=useState<Awaited<ReturnType<typeof store.getPrepayments>>['accounts']>([]);
  const [data,setData]=useState<Awaited<ReturnType<typeof store.getCustomer>>|null>(null);
  const [editing,setEditing]=useState<Customer|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    Promise.all([store.getCustomer(id),store.getPrepayments(id)]).then(([value,statement])=>{if(active){setAccounts(statement.accounts);setData(value);setError('');}})
      .catch(cause=>{if(active){setData(null);setError(errorMessage(cause));}});
    return ()=>{active=false;};
  },[store,version,id,retry]);
  if(!data || data.customer.id!==id) return error?<View style={e.content}><ErrorNotice message={trMessage(error)} retry={()=>setRetry(v=>v+1)}/></View>:<Loading/>;
  const {customer,orders,unpaid,pending}=data;
  function remove() {
    Alert.alert(tr('刪除客戶？'),tr('刪除後無法復原。'),[
      {text:tr('取消'),style:'cancel'},
      {text:tr('刪除客戶'),style:'destructive',onPress:()=>void store.deleteCustomer(id,customer.revision)
        .then(()=>router.back()).catch(cause=>setError(errorMessage(cause)))},
    ]);
  }
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <Stack.Screen options={{headerRight:editing?undefined:()=> <TextAction title={tr('編輯')} onPress={()=>setEditing(customer)}/>}}/>
    {editing ? <CustomerForm customer={editing} close={()=>setEditing(null)} saved={()=>setEditing(null)}/> :
      <FlatList data={orders} keyExtractor={row=>row.id} contentContainerStyle={[e.content,{gap:12}]}
        ListHeaderComponent={<View style={{gap:14}}>
          <Text style={e.pageTitle}>{customer.name}</Text>
          <View style={[e.surface,e.inset]}>
            <Text style={e.caption}>{tr('可用預付款')}</Text>
            <View style={e.rowWrap}>{accounts.map(account=><View key={account.currency} style={{minWidth:'30%',maxWidth:'100%'}}>
              <Text style={e.caption}>{account.currency}</Text>
              <Text style={e.sectionTitle}>{compactMoney(account.balance,account.currency)}</Text>
            </View>)}</View>
          <ActionButton title={tr('預付款及交易紀錄')} icon="wallet-outline" secondary
            onPress={()=>router.push({pathname:'/customers/prepayments',params:{id}})}/>
          </View>
          {!!customer.contact && <Text selectable style={e.body}>{customer.contact}</Text>}
          {!!customer.note && <View style={[e.surface,e.inset]}><Text style={e.fieldLabel}>{tr('店主內部備註')}</Text>
            <Text selectable style={e.body}>{customer.note}</Text></View>}
          <SectionHeading title={tr`${orders.length} 張訂單`}/>
          <Text style={e.caption}>{tr`待付款 ${unpaid} 張 · 待發貨／交付 ${pending} 張`}</Text>
          {!!error && <ErrorNotice message={trMessage(error)}/>}
        </View>}
        ListEmptyComponent={<Text style={e.body}>{tr('尚未有關聯訂單。')}</Text>}
        ListFooterComponent={data.canDelete ? <TextAction title={tr('刪除客戶')} danger onPress={remove}/> : undefined}
        renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>router.push({pathname:'/order/[id]',params:{id:item.id}})}
          style={({pressed})=>[{gap:5,paddingVertical:8},pressed && e.pressed]}>
          <View style={e.rowWrap}><Text style={[e.fieldLabel,{flex:1}]}>{item.order_number}</Text>
            <Text style={e.numeric}>{orderMoney(item.total_cents,item.currency)}</Text></View>
          <Text style={e.caption}>{dateText(item.created_at)}</Text>
          <OrderStates order={item}/>
        </Pressable>}/>}
  </SafeAreaView>;
}
