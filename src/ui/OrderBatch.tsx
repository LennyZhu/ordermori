import { useEffect, useState } from 'react';
import { Alert, FlatList, Keyboard, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import { batchRef, batchStatus, type Batch, type BatchRef } from '../data/batches';
import { hongKongDay } from '../domain/businessDates';
import { errorMessage, type Order } from '../domain/model';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { color, ErrorNotice, s } from './common';
import { CompactField, SectionHeading, TextAction, e } from './editorial';

type Props={disabled:boolean} & (
  {order:Order;selection?:never;choose?:never} |
  {order?:never;selection?:BatchRef;choose:(value:BatchRef|null)=>void}
);

export function OrderBatch(props:Props){
  useLanguage();
  const {store,version}=useApp();
  const id=props.order?.id;
  const [rows,setRows]=useState<Batch[]>([]);
  const [link,setLink]=useState<Awaited<ReturnType<typeof store.orderBatch>>>();
  const [visible,setVisible]=useState(false),[query,setQuery]=useState('');
  const [error,setError]=useState(''),[retry,setRetry]=useState(0),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    Promise.all([store.listBatches(),id?store.orderBatch(id):undefined]).then(([data,current])=>{
      if(live){setRows(data.rows);setLink(current);}
    }).catch(cause=>{if(live)setError(errorMessage(cause));});
    return ()=>{live=false;};
  },[store,version,id,retry]);
  const today=hongKongDay(new Date());
  const available=rows.filter(row=>batchStatus(row,today)==='open');
  const current=props.order?link?.batch:rows.find(row=>row.id===props.selection?.id);
  const stale=props.selection && (current?.revision!==props.selection.revision || batchStatus(current,today)!=='open');
  const editable=!props.order || (!!link && props.order.order_status==='active' && props.order.payment_status!=='refunded'
    && props.order.fulfillment_status==='pending' && (!current || batchStatus(current,today)==='open'));
  if(!current && !props.selection && (!available.length || !editable) && !error)return null;
  function pick(row:Batch|null){
    setVisible(false);
    const target=row && batchRef(row);
    if(!props.order){props.choose(target);return;}
    const order=props.order;
    if(!link || row?.id===current?.id)return;
    const revision=link.revision;
    Alert.alert(tr('更改訂單所屬批次？'),order.order_number+' · '+(row?.name??tr('不加入批次')),[
      {text:tr('取消'),style:'cancel'},
      {text:tr('確認更改'),onPress:async()=>{
        setBusy(true);setError('');
        try{await store.assignBatch(order.id,order.revision,revision,current??null,target);}
        catch(cause){setError(errorMessage(cause));setRetry(n=>n+1);}
        finally{setBusy(false);}
      }},
    ]);
  }
  return <View style={{gap:4}}>
    <Pressable accessibilityRole={editable?'button':'text'} disabled={!editable||busy||props.disabled}
      onPress={()=>{Keyboard.dismiss();setQuery('');setVisible(true);setError('');}}
      style={({pressed})=>[e.row,{minHeight:44},pressed&&e.pressed]}>
      <Ionicons name="layers-outline" size={18} color={color.muted}/>
      <Text style={[e.fieldLabel,{flex:1}]}>{current?current.name:tr('批次（選填）')}</Text>
      {!!current?.expected_arrival && <Text style={[e.caption,{flexShrink:1}]}>{tr('預計到貨日期')} {current.expected_arrival}</Text>}
      {editable && <Ionicons name="chevron-forward" size={16} color={color.muted}/>}
    </Pressable>
    {!!stale && <Text style={e.error}>{tr('批次已變更或已停止接單，請重新選擇。')}</Text>}
    {!!error && <ErrorNotice message={trMessage(error)} retry={()=>{setRetry(n=>n+1);setError('');}}/>}
    {visible && <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>setVisible(false)}>
      <SafeAreaView style={s.page}>
        <FlatList contentContainerStyle={e.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
          data={available.filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase()))} keyExtractor={row=>row.id}
          ListHeaderComponent={<View style={{gap:10}}>
            <SectionHeading title={tr('選擇批次')} right={<TextAction title={tr('取消')} onPress={()=>setVisible(false)}/>}/>
            <CompactField value={query} onChangeText={setQuery} placeholder={tr('搜尋批次名稱')} accessibilityLabel={tr('搜尋批次名稱')}/>
            <TextAction title={tr('不加入批次')} onPress={()=>pick(null)}/>
          </View>}
          ListEmptyComponent={<Text style={e.caption}>{tr('找不到符合的批次。')}</Text>}
          renderItem={({item})=><Pressable accessibilityRole="button" accessibilityState={{selected:item.id===current?.id}}
            style={[e.row,e.surface,e.inset,{minHeight:48}]} onPress={()=>pick(item)}>
            <View style={{flex:1}}>
              <Text style={e.body}>{item.name}</Text>
              {!!item.cutoff && <Text style={e.caption}>{tr('截單日期')} {item.cutoff}</Text>}
              {!!item.expected_arrival && <Text style={e.caption}>{tr('預計到貨日期')} {item.expected_arrival}</Text>}
            </View>
            {item.id===current?.id && <Ionicons name="checkmark" size={20} color={color.ink}/>}
          </Pressable>}/>
      </SafeAreaView>
    </Modal>}
  </View>;
}
