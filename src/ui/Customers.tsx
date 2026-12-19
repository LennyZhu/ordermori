import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import type { Customer } from '../data/customers';
import { errorMessage } from '../domain/model';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { ActionButton, CompactField, SectionHeading, TextAction, e } from './editorial';
import { color, ErrorNotice, s } from './common';

export function CustomerForm({customer,initialName='',close,saved}:{customer?:Customer;initialName?:string;close:()=>void;saved:(row:Customer)=>void}) {
  useLanguage();
  const {store}=useApp();
  const [name,setName]=useState(customer?.name??initialName);
  const [contact,setContact]=useState(customer?.contact??'');
  const [note,setNote]=useState(customer?.note??'');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const lock=useRef(false);
  async function save() {
    if(lock.current) return;
    lock.current=true; setBusy(true); setError('');
    try { saved(await store.saveCustomer({name,contact,note},customer)); }
    catch(cause) { setError(errorMessage(cause)); }
    finally {lock.current=false;setBusy(false);}
  }
  return <KeyboardAvoidingView behavior="padding" style={{flex:1}}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={e.content}>
      <SectionHeading title={customer?tr('編輯客戶'):tr('新增客戶')} right={<TextAction title={tr('取消')} disabled={busy} onPress={close}/>}/>
      <CompactField label={tr('客戶姓名（必填）')} value={name} editable={!busy} onChangeText={setName} autoCorrect={false}/>
      <CompactField label={tr('聯絡資料（選填）')} value={contact} editable={!busy} onChangeText={setContact} autoCapitalize="none" autoCorrect={false}/>
      <CompactField label={tr('客戶內部備註（選填）')} multiline style={{minHeight:96}} value={note} editable={!busy} onChangeText={setNote}/>
      <Text style={e.caption}>{tr('聯絡資料及內部備註不會顯示於付款通知，完整備份會包含這些資料。')}</Text>
      {!!error && <ErrorNotice message={trMessage(error)}/>}
      <ActionButton title={tr('儲存客戶')} busy={busy} disabled={!name.trim()} onPress={()=>void save()}/>
    </ScrollView>
  </KeyboardAvoidingView>;
}

export function CustomerDirectory({select,close,initialName}:{select?:(row:Customer)=>void;close?:()=>void;initialName?:string}) {
  useLanguage();
  const {store,version}=useApp(),router=useRouter();
  const [rows,setRows]=useState<Customer[]|null>(null),[error,setError]=useState('');
  const [search,setSearch]=useState(''),[adding,setAdding]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    store.listCustomers(search).then(value=>{if(active){setRows(value);setError('');}})
      .catch(cause=>{if(active){setError(errorMessage(cause));setRows(null);}});
    return ()=>{active=false;};
  },[store,version,search,retry]);
  function open(row:Customer) {
    if(select) select(row);
    else router.push({pathname:'/customers/[id]',params:{id:row.id}});
  }
  if(adding) return <CustomerForm initialName={initialName} close={()=>setAdding(false)}
    saved={row=>{setAdding(false);setSearch('');open(row);}}/>;
  return <FlatList automaticallyAdjustKeyboardInsets data={rows??[]} keyExtractor={row=>row.id} keyboardShouldPersistTaps="handled"
    contentContainerStyle={[e.content,{gap:10}]}
    ListHeaderComponent={<View style={{gap:12}}>
      {close && <SectionHeading title={tr('選擇客戶')} right={<TextAction title={tr('取消')} onPress={close}/>}/>}
      <CompactField accessibilityLabel={tr('搜尋客戶')} placeholder={tr('搜尋姓名、聯絡資料或備註')} value={search}
        onChangeText={setSearch} autoCorrect={false} leading={<Ionicons name="search-outline" size={18} color={color.muted}/>}/>
      <View style={e.row}><Text style={[e.caption,{flex:1}]}>{rows && tr`${rows.length} 位客戶`}</Text>
        <TextAction title={tr('新增客戶')} icon="person-add-outline" onPress={()=>setAdding(true)}/></View>
      {!!error && <ErrorNotice message={trMessage(error)} retry={()=>setRetry(v=>v+1)}/>}
    </View>}
    ListEmptyComponent={rows ? <Text style={e.body}>{search.trim()?tr('找不到符合的客戶。'):tr('新增客戶後，開單時便可直接選用。')}</Text> : undefined}
    renderItem={({item})=><Pressable accessibilityRole="button" onPress={()=>open(item)}
      style={({pressed})=>[e.surface,e.inset,e.row,pressed && e.pressed]}>
      <Ionicons name="person-outline" size={20} color={color.muted}/>
      <View style={{flex:1,gap:4}}><Text style={e.fieldLabel}>{item.name}</Text>
        {!!item.contact && <Text style={e.caption} numberOfLines={2}>{item.contact}</Text>}</View>
      <Ionicons name="chevron-forward" size={16} color={color.muted}/>
    </Pressable>}/>;
}

export function CustomerPicker({name,close,select}:{name:string;close:()=>void;select:(row:Customer)=>void}) {
  return <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={close}>
    <SafeAreaView style={s.page}><CustomerDirectory initialName={name} close={close} select={select}/></SafeAreaView>
  </Modal>;
}
