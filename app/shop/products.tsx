import { itemLabel } from '../../src/domain/variant';
import { SUPPORTED_CURRENCIES } from '../../src/domain/staged/currency';
import type { CurrencyCode } from '../../src/domain/staged/currency';
import { currencyProductPrice } from '../../src/ui/currencyPresentation';
import { tr, trMessage } from "../../src/i18n";
import { useLanguage } from "../../src/i18n/react";
import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../../src/AppProvider';
import type { CatalogProduct } from '../../src/domain/catalog';
import { errorMessage } from '../../src/domain/model';
import { ActionButton, CompactField, e } from '../../src/ui/editorial';
import { ErrorNotice, Loading, color, s } from '../../src/ui/common';
import { ProductEditorModal } from '../../src/ui/ProductEditorModal';

export default function ProductsScreen() {
  useLanguage();
  const {store,version} = useApp();
  const [currency,setCurrency]=useState<CurrencyCode|'all'>('all');
  const [query,setQuery] = useState(''), [items,setItems] = useState<CatalogProduct[]>([]);
  const [editor,setEditor] = useState<{product?:CatalogProduct} | null>(null);
  const [error,setError] = useState(''), [message,setMessage] = useState(''), [retry,setRetry] = useState(0), [busyStore,setBusyStore] = useState<typeof store|null>(null);
  const [loaded,setLoaded]=useState<{store:typeof store;version:number;query:string;currency:typeof currency;retry:number}|null>(null);
  const loading=!loaded||loaded.store!==store||loaded.version!==version||loaded.query!==query||loaded.currency!==currency||loaded.retry!==retry;
  const busy=busyStore===store;
  const lock = useRef(false),alive=useRef(true),scope=useRef(0);
  useEffect(()=>{alive.current=true;const epoch=++scope.current;lock.current=false;return()=>{alive.current=false;scope.current=epoch+1;};},[store]);
  useEffect(()=>{
    let active = true;
    store.listCurrencyProducts(currency,query).then(rows=>{if(active){setItems(rows);setError('');}}).catch(cause=>{if(active){setItems([]);setError(errorMessage(cause));}}).finally(()=>{if(active)setLoaded({store,version,query,currency,retry});});
    return ()=>{active=false;};
  },[store,version,query,currency,retry]);
  function remove(product:CatalogProduct) {
    if(lock.current||!alive.current)return;
    const epoch=scope.current;
    Alert.alert(tr("移除常用商品？"),tr`將從商品庫移除「${itemLabel(product.name,product.variant)}」。已帶入草稿及歷史訂單的名稱、價格、數量與付款通知保持不變。`,[
      {text:tr("保留"),style:'cancel'},{text:tr("移除"),style:'destructive',onPress:()=>{
        if(lock.current||!alive.current||epoch!==scope.current)return;lock.current=true;setBusyStore(store);setError('');setMessage('');
        void store.deleteCurrencyProduct(product.id,product.revision).then(()=>{if(alive.current&&epoch===scope.current)setMessage('已移除常用商品。');}).catch(cause=>{if(alive.current&&epoch===scope.current){setError(errorMessage(cause));setRetry(n=>n+1);}}).finally(()=>{if(alive.current&&epoch===scope.current){lock.current=false;setBusyStore(null);}});
      }},
    ]);
  }
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <View style={[e.content,{paddingBottom:12,gap:12}]}><View style={e.row}><View style={{flex:1,gap:3}}><Text style={e.sectionTitle}>{tr`讓下一張訂單更快`}</Text><Text style={e.caption}>{tr`常用名稱與單價，帶入後可獨立修改。`}</Text></View><Ionicons name="star-outline" size={24} color={color.ink}/></View>
      <CompactField accessibilityLabel={tr("搜尋常用商品名稱或規格")} placeholder={tr("搜尋商品名稱或規格")} value={query} onChangeText={value=>{if(value!==query){setQuery(value);}}} autoCorrect={false} returnKeyType="search" leading={<Ionicons name="search-outline" size={17} color={color.muted}/>}/>
      <View accessibilityRole="radiogroup" accessibilityLabel={tr('按貨幣篩選')} style={[e.rowWrap,{gap:8}]}>{(['all',...SUPPORTED_CURRENCIES] as const).map(code=><Pressable key={code} accessibilityRole="radio" accessibilityState={{checked:currency===code}} onPress={()=>setCurrency(code)} style={({pressed})=>[{minHeight:44,paddingHorizontal:12,paddingVertical:10,borderRadius:10,borderWidth:1,borderColor:currency===code?color.ink:color.line,backgroundColor:color.surface},pressed&&e.pressed]}><Text style={e.fieldLabel}>{code==='all'?tr('全部'):code}</Text></Pressable>)}</View>
      <ActionButton title={tr("新增常用商品")} icon="add" disabled={busy} onPress={()=>{setMessage('');setEditor({});}}/>
      {!!error && <ErrorNotice message={trMessage(error)} retry={()=>setRetry(n=>n+1)}/>}
      {!!message && <Text accessibilityLiveRegion="polite" style={e.caption}>{trMessage(message)}</Text>}
    </View>
    {loading ? <Loading/> : <FlatList data={items} keyExtractor={item=>item.id} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{paddingHorizontal:20,paddingBottom:24}}
      ListEmptyComponent={error?undefined:<View style={{paddingVertical:32,alignItems:'center',gap:10}}><Ionicons name="bag-outline" size={30} color={color.muted}/><Text style={e.sectionTitle}>{currency!=='all'?tr('此貨幣下沒有相符商品'):query.trim() ? tr("沒有相符商品") : tr("先儲存一件常用商品")}</Text><Text style={e.caption}>{currency!=='all'?tr('試試其他名稱、切換至全部，或新增此貨幣的商品。'):query.trim() ? tr("試試其他名稱，或新增一件商品。") : tr("只需名稱與預設單價，開單時便可快速選用。")}</Text></View>}
      renderItem={({item,index})=><View style={[e.surface,{borderTopLeftRadius:index===0?14:0,borderTopRightRadius:index===0?14:0,borderBottomLeftRadius:index===items.length-1?14:0,borderBottomRightRadius:index===items.length-1?14:0}]}>
        {index>0&&<View style={[e.divider,{marginHorizontal:14}]}/>}
        <View style={[e.row,{paddingLeft:14,paddingRight:8,paddingVertical:4,gap:4}]}><Pressable accessibilityRole="button" accessibilityLabel={`${tr`編輯 ${itemLabel(item.name,item.variant)}`}，${currencyProductPrice(item)}`} disabled={busy} onPress={()=>{setMessage('');setEditor({product:item});}} style={({pressed})=>[{flex:1,minHeight:56,justifyContent:'center',gap:2,paddingVertical:6},pressed&&e.pressed]}><Text style={e.body}>{itemLabel(item.name,item.variant)}</Text><Text style={[e.numeric,{textAlign:'left',fontSize:13}]}>{currencyProductPrice(item)}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tr`移除 ${itemLabel(item.name,item.variant)}`} disabled={busy} onPress={()=>remove(item)} style={({pressed})=>[e.iconButton,(pressed||busy)&&e.pressed]}><Ionicons name="trash-outline" size={17} color={color.muted}/></Pressable><Ionicons name="chevron-forward" size={15} color={color.muted}/>
        </View>
      </View>}/>
    }
    {editor&&<ProductEditorModal product={editor.product} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);setMessage('常用商品已儲存。');}}/>}
  </SafeAreaView>;
}
