import { FirstLook } from '../../src/ui/WhatsNew';
import type { ArrivalFilter } from '../../src/ui/arrivalPresentation';
import { arrivalFilterLabel, arrivalFilters, matchesArrival, progress } from '../../src/ui/arrivalPresentation';
import type { ArrivalSummary } from '../../src/data/orderManagement';
import { t, tr, trMessage } from "../../src/i18n";
import { useLanguage } from "../../src/i18n/react";
import { useEffect, useMemo, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePro } from '../../src/ui/usePro';
import { useApp } from '../../src/AppProvider';
import { FREE_LIMIT, errorMessage } from '../../src/domain/model';
import { QUOTA_CLOCK_ERROR, QUOTA_EXHAUSTED } from '../../src/domain/quota';
import type { Filter } from '../../src/domain/model';
import { ErrorNotice, color, dateText, s, statusText } from '../../src/ui/common';
import { ActionButton, CompactField, OrderStates, SectionHeading, TextAction, e } from '../../src/ui/editorial';
import type { CurrencyHomeData } from '../../src/domain/currencyOrder';
import { orderMoney } from '../../src/ui/currencyPresentation';

type ListFilter=Filter|'ready';
const filters: ListFilter[] = ['all', 'unpaid', 'fulfillment', 'ready', 'completed', 'refunded', 'cancelled'];
function filterLabel(value:ListFilter){
  return value==='ready'?tr('可發貨／交付'):t(value);
}
function readyLabel(shipping:string){
  return shipping==='pickup'?tr('可面交'):tr('可發貨');
}
export default function OrdersScreen() {
  const pro = usePro();
  useLanguage();
  const { store, version } = useApp();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const expandedHeader = fontScale > 1.3 || width - insets.left - insets.right < 350;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ListFilter>('all');
  const readyOnly=filter==='ready';
  const orderFilter=readyOnly?'fulfillment':filter;
  const [verifiedVersion,setVerifiedVersion]=useState<number>();
  const [data, setData] = useState<(CurrencyHomeData & {query:{version:number;search:string;filter:Filter}}) | null>(null);
  const [summaries, setSummaries] = useState<Map<string,ArrivalSummary> | null>(null);
  const [arrivalFilter,setArrivalFilter] = useState<ArrivalFilter>('all');
  const [summaryError,setSummaryError] = useState('');
  const [drafts,setDrafts]=useState<Awaited<ReturnType<typeof store.listDrafts>>>([]);
  const [draftsOpen,setDraftsOpen]=useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    store.getArrivalSummaries(readyOnly).then(rows=>{
      if(!active)return;
      setSummaries(rows);
      setVerifiedVersion(readyOnly && rows?version:undefined);
      if(!rows){
        setArrivalFilter('all');
        if(readyOnly)setFilter('all');
      }
      setSummaryError('');
    }).catch((cause:unknown)=>{
      if(active){setSummaries(null);setVerifiedVersion(undefined);setSummaryError(errorMessage(cause));}
    });
    return () => { active = false; };
  }, [store,version,retry,readyOnly]);
  useEffect(() => {
    let active = true;
    store.getCurrencyHome(search, orderFilter).then(value => {
      if (active) { setData({...value,query:{version,search,filter:orderFilter}}); setError(''); }
    })
      .catch((cause: unknown) => { if (active) setError(errorMessage(cause)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [store, version, search, orderFilter, retry]);
  useEffect(()=>{
    let active=true;
    store.listDrafts().then(rows=>{
      if(active) { setDrafts(rows); if(!rows.length) setDraftsOpen(false); }
    }).catch((cause:unknown)=>{ if(active) Alert.alert(tr('草稿'),trMessage(errorMessage(cause))); });
    return ()=>{active=false;};
  },[store,version,retry]);
  function discardDraft(draft:typeof drafts[number]) {
    Alert.alert(tr('捨棄這份草稿？'),draft.buyer || draft.item || draft.currency,[
      {text:tr('保留草稿'),style:'cancel'},
      {text:tr('捨棄草稿'),style:'destructive',onPress:()=>{
        store.discardDraft(draft.requestId,draft.editSeq).catch((cause:unknown)=>{
          setRetry(n=>n+1);
          Alert.alert(tr('草稿'),trMessage(errorMessage(cause)));
        });
      }},
    ]);
  }
  // Never label results from an earlier search or Store revision as ready.
  const checking=readyOnly && (verifiedVersion!==version || data?.query.version!==version ||
    data.query.filter!=='fulfillment' || data.query.search!==search);
  const visibleOrders = useMemo(() => {
    const orders = data?.orders ?? [];
    if(readyOnly && (checking || !summaries || error || summaryError))return [];
    if(!summaries || (!readyOnly && arrivalFilter==='all'))return orders;
    return orders.filter(order=>{
      const summary=summaries.get(order.id);
      return (!readyOnly || summary?.ready) && matchesArrival(arrivalFilter,summary);
    });
  },[data,summaries,arrivalFilter,readyOnly,checking,error,summaryError]);
  const filtering = !!search || filter !== 'all' || (!!summaries && arrivalFilter !== 'all');
  function chooseArrivalFilter() {
    ActionSheetIOS.showActionSheetWithOptions({
      title:tr('到貨篩選'), options:[...arrivalFilters.map(arrivalFilterLabel),tr('取消')],
      cancelButtonIndex:arrivalFilters.length,
    },index=>{ if (arrivalFilters[index]) setArrivalFilter(arrivalFilters[index]); });
  }
  const create = () => {
    if (!data) return;
    if (!data.quota.canCreate) {
      Alert.alert(tr(data.quota.clockRollback ? '請檢查裝置時間' : '本月免費額度已用完'), trMessage(data.quota.clockRollback ? QUOTA_CLOCK_ERROR : QUOTA_EXHAUSTED), [
        { text: tr('取消'), style: 'cancel' }, ...(!data.quota.clockRollback ? [{ text: tr('了解 OrderMori Pro'), onPress: () => router.push('/shop/pro') }] : []), { text: tr('編輯草稿'), onPress: () => drafts.length ? setDraftsOpen(true) : router.push('/order/new') },
      ]); return;
    }
    router.push('/order/new');
  };
  return <SafeAreaView edges={['top', 'left', 'right']} style={s.page}>
    {data && !loading && !error && <FirstLook />}
    <FlatList data={visibleOrders} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[e.content, { flexGrow: 1, gap: 0 }]}
      ListHeaderComponent={<View style={{ gap: 12, marginBottom: 10 }}>
        <View style={[h.header, expandedHeader && h.expandedHeader]}>
          <View style={[h.identity, expandedHeader && h.expandedIdentity]}>
            <Text accessibilityRole="header" style={e.pageTitle} numberOfLines={expandedHeader ? undefined : 2} ellipsizeMode="tail">
              {t('orders')}
            </Text>
          </View>
          <View style={[h.primaryAction, expandedHeader && h.expandedAction]}><ActionButton title={t('newOrder')} icon="add" disabled={!data} onPress={create} /></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr`待付款 ${data?.unpaid ?? tr("讀取中")}，查看訂單`} disabled={!data} onPress={() => setFilter('unpaid')}
            style={({ pressed }) => [h.metric, fontScale > 1.3 && h.expandedMetric, pressed && e.pressed]}>
            <Text style={[e.caption, { flexShrink: 1 }]}>{tr`待付款`}</Text><Text style={h.metricValue}>{data ? data.unpaid : '—'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={tr`待發貨及面交 ${data?.fulfillment ?? tr("讀取中")}，查看訂單`} disabled={!data} onPress={() => setFilter('fulfillment')}
            style={({ pressed }) => [h.metric, fontScale > 1.3 && h.expandedMetric, pressed && e.pressed]}>
            <Text style={[e.caption, { flexShrink: 1 }]}>{tr`待發貨／交付`}</Text><Text style={h.metricValue}>{data ? data.fulfillment : '—'}</Text>
          </Pressable>
        </View>
        <View style={[e.row,{gap:8},expandedHeader&&{flexDirection:'column',alignItems:'stretch'}]}>
          <View style={{flex:expandedHeader?undefined:1,minWidth:0}}>
            <CompactField accessibilityLabel={t('search')} placeholder={t('search')} value={search} onChangeText={setSearch}
              autoCapitalize="none" autoCorrect={false} returnKeyType="search" leading={<Ionicons name="search-outline" size={18} color={color.muted} />}
              trailing={search ? <Pressable accessibilityRole="button" accessibilityLabel={tr("清除搜尋")} onPress={() => setSearch('')} style={e.iconButton}><Ionicons name="close-circle" size={18} color={color.muted} /></Pressable> : undefined} />
          </View>
          {summaries && <Pressable accessibilityRole="button" accessibilityLabel={tr('到貨篩選')}
            accessibilityValue={{text:arrivalFilterLabel(arrivalFilter)}} accessibilityState={{selected:arrivalFilter!=='all'}}
            onPress={chooseArrivalFilter} style={({pressed})=>[h.arrivalFilter,expandedHeader&&{maxWidth:'100%',alignSelf:'flex-start'},arrivalFilter!=='all' && {backgroundColor:color.ink},pressed && e.pressed]}>
            <Ionicons name="options-outline" size={16} color={arrivalFilter==='all'?color.ink:color.surface} />
            <Text style={[e.actionText,{flexShrink:1},arrivalFilter!=='all' && {color:color.surface}]}>
              {arrivalFilter==='all' ? tr('到貨') : arrivalFilterLabel(arrivalFilter)}
            </Text>
          </Pressable>}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
          style={h.filters} contentContainerStyle={h.filterContent}>
          {filters.map((value) => (value!=='ready' || !!summaries || readyOnly) && <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)}
            style={({ pressed }) => [h.filter, filter === value && { backgroundColor: color.ink }, pressed && e.pressed]}>
            <Text style={[e.actionText, { color: filter === value ? color.surface : color.muted }]}>{filterLabel(value)}</Text>
          </Pressable>)}
        </ScrollView>
        {drafts.length>0 && <Pressable accessibilityRole="button" onPress={() => setDraftsOpen(true)} style={({ pressed }) => [h.draft,{minHeight:44,paddingVertical:8},pressed && e.pressed]}>
          <Ionicons name="document-text-outline" size={19} color={color.ink} /><View style={[e.rowWrap,{flex:1,rowGap:2,justifyContent:'space-between'}]}><Text style={e.fieldLabel}>{tr`草稿（${drafts.length}）`}</Text><Text style={e.caption}>{tr`已暫存 · 不佔 Free 額度`}</Text></View><Ionicons name="chevron-forward" size={15} color={color.muted} />
        </Pressable>}
        {!!summaryError && <ErrorNotice message={trMessage(summaryError)} retry={()=>setRetry(v=>v+1)} />}
        {!!error && <ErrorNotice message={trMessage(error) + (data ? tr(" 以下可能為上次讀取的資料。") : '')} retry={() => setRetry((v) => v + 1)} />}
        <View style={{ gap: 6 }}><SectionHeading title={search ? tr("搜尋結果") : filter === 'all' ? tr("最近訂單") : filterLabel(filter)}
          right={pro.hasPro ? <Text style={h.quota}>{tr('Pro · 無限訂單')}</Text> : data ? <Text style={h.quota}>{tr`本月已建立 ${data.quota.used} / ${FREE_LIMIT} 張訂單`}</Text> : undefined} />
          {readyOnly && <Text style={e.caption}>{tr('已付款、全部到貨，尚未寄出或面交。')}</Text>}
          {data && !data.quota.canCreate && <Text style={e.caption}>{trMessage(data.quota.clockRollback ? QUOTA_CLOCK_ERROR : QUOTA_EXHAUSTED)}</Text>}
        </View>
      </View>}
      renderItem={({ item, index }) => <Pressable accessibilityRole="button" accessibilityLabel={`${item.buyer_identifier}，${item.order_number}，${item.batch_name?item.batch_name+"，":""}${orderMoney(item.total_cents,item.currency)}，${tr(statusText[item.order_status])}，${tr(statusText[item.payment_status])}，${tr(statusText[item.fulfillment_status])}${readyOnly?"，"+readyLabel(item.shipping_method):""}${summaries ? "，"+progress(summaries.get(item.id)) : ""}`}
        onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
        style={({ pressed }) => [h.orderRow, { opacity: pressed ? 0.6 : 1,
          borderTopLeftRadius: index === 0 ? 14 : 0, borderTopRightRadius: index === 0 ? 14 : 0,
          borderBottomLeftRadius: index === visibleOrders.length - 1 ? 14 : 0, borderBottomRightRadius: index === visibleOrders.length - 1 ? 14 : 0 }]}>
        <View style={[e.row, { alignItems: 'flex-start' }]}><Text style={[e.body, { flex: 1, minWidth: 0, fontWeight: '500' }]}>{item.buyer_identifier}</Text>
          <Text style={[e.numeric, { fontSize: 16, fontWeight: '600', maxWidth: '50%' }]}>{orderMoney(item.total_cents,item.currency)}</Text></View>
        <Text style={[e.caption, { fontSize: 12 }]}>{item.order_number} · {dateText(item.created_at)}{item.batch_name?" · "+item.batch_name:""}</Text>
        <View style={[e.rowWrap,{justifyContent:'space-between',rowGap:4}]}>
          <OrderStates order={item} compact />
          {summaries?.has(item.id) && <Text style={[e.caption,!!summaries.get(item.id)?.out_of_stock && {color:color.error}]}>
            {readyOnly && <Text style={{color:color.green}}>{readyLabel(item.shipping_method)} · </Text>}{progress(summaries.get(item.id))}
          </Text>}
        </View>
      </Pressable>}
      ItemSeparatorComponent={() => <View style={{ backgroundColor: color.surface, paddingHorizontal: 14 }}><View style={e.divider} /></View>}
      ListEmptyComponent={loading || (checking && !summaryError && !error) ? <View style={h.empty}><ActivityIndicator color={color.ink} /><Text style={e.caption}>{tr`正在讀取訂單…`}</Text></View> : error || (readyOnly && summaryError) ? <View /> : <View style={h.empty}>
        <View style={h.emptySymbol} accessibilityElementsHidden><Ionicons name={filtering ? 'search-outline' : 'receipt-outline'} size={30} color={color.muted} /></View>
        <Text accessibilityRole="header" style={e.sectionTitle}>{filtering ? tr("沒有符合的訂單") : tr("從第一張訂單開始")}</Text>
        {filtering ? <TextAction title={tr("清除搜尋及篩選")} icon="refresh-outline" onPress={() => { setSearch(''); setFilter('all'); setArrivalFilter('all'); }} /> :
          <Text style={e.caption}>{tr`點按右上方「新增訂單」開始。`}</Text>}
      </View>}
    />
    <Modal visible={draftsOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setDraftsOpen(false)}>
      <SafeAreaView style={s.page} accessibilityViewIsModal>
        <View style={{paddingHorizontal:18,paddingVertical:8}}>
          <SectionHeading title={tr`草稿（${drafts.length}）`} right={<TextAction title={tr('關閉')} onPress={()=>setDraftsOpen(false)} />} />
        </View>
        <FlatList data={drafts} keyExtractor={row=>row.requestId} contentContainerStyle={{paddingHorizontal:16,paddingBottom:20,gap:8}}
          renderItem={({item})=><View style={h.draft}>
            <Pressable accessibilityRole="button" style={({pressed})=>[{flex:1,gap:4,minHeight:44},pressed&&e.pressed]}
              onPress={()=>{
                setDraftsOpen(false);
                router.push({pathname:'/order/new',params:{draftId:item.requestId}});
              }}>
              <Text style={e.fieldLabel} numberOfLines={1}>{item.buyer || tr('未填寫買家')}</Text>
              <Text style={e.caption} numberOfLines={1}>{item.currency} · {tr`${item.count} 個品項`}{item.item ? ' · '+item.item : ''}</Text>
              <Text style={e.caption}>{dateText(item.updatedAt)}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={tr('捨棄草稿')} onPress={()=>discardDraft(item)}
              style={{width:44,minHeight:44,alignItems:'center',justifyContent:'center'}}>
              <Ionicons name="trash-outline" size={19} color={color.muted} />
            </Pressable>
          </View>} />
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const h = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  expandedHeader: { flexDirection: 'column', alignItems: 'stretch' },
  identity: { flex: 1, minWidth: 0, gap: 4 },
  expandedIdentity: { flex: 0 },
  primaryAction: { flexShrink: 0, alignSelf: 'flex-start', maxWidth: '100%' },
  expandedAction: { alignSelf: 'flex-end' },
  metric: { flex: 1, minWidth: 0, minHeight: 60, padding: 12, borderRadius: 12, backgroundColor: color.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  expandedMetric: { flexDirection: 'column', alignItems: 'flex-start' },
  metricValue: { fontSize: 25, lineHeight: 33, fontWeight: '600', color: color.ink, fontVariant: ['tabular-nums'], flexShrink: 1 },
  arrivalFilter: {flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5,minHeight:44,maxWidth:'48%',paddingHorizontal:10,paddingVertical:6,borderRadius:10,backgroundColor:color.surface},
  filters: { minWidth:0 },
  filterContent: { gap: 4, paddingRight: 20 },
  filter: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 9, justifyContent: 'center' },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, minHeight: 60, borderWidth: 1, borderColor: color.line, borderRadius: 12, backgroundColor: color.surface },
  quota: { fontSize: 12, lineHeight: 18, color: color.muted, flexShrink: 1, textAlign: 'right' },
  orderRow: { backgroundColor: color.surface, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  empty: { backgroundColor: color.surface, borderRadius: 14, alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 28 },
  emptySymbol: { width: 58, height: 64, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 12, backgroundColor: color.bg, marginBottom: 4 },
});
