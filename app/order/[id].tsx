import { itemLabel } from '../../src/domain/variant';
import { OrderLogistics } from '../../src/ui/OrderLogistics';
import { OrderCosts } from '../../src/ui/OrderCosts';
import { OrderBatch } from '../../src/ui/OrderBatch';
import { InternalNote, useArrivalControls } from '../../src/ui/OrderManagement';
import { tr, trMessage } from "../../src/i18n";
import { useLanguage } from "../../src/i18n/react";
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../../src/AppProvider';
import { availableActions, editable, errorMessage, financialProtectionMessage } from '../../src/domain/model';
import type { Action, Order } from '../../src/domain/model';
import type { CurrencyOrder, CurrencyOrderDetail } from '../../src/domain/currencyOrder';
import { orderMoney } from '../../src/ui/currencyPresentation';
import { Button, ErrorNotice, Loading, color, dateText, s, shippingText, statusText } from '../../src/ui/common';
import { ActionButton, AmountRow, CompactField, OrderStates, SectionHeading, TextAction, e } from '../../src/ui/editorial';
import { OrderPaymentSection } from '../../src/ui/OrderPaymentSection';
import { ProductEditorModal } from '../../src/ui/ProductEditorModal';
import type { OrderProductSeed } from '../../src/ui/productCurrencyEditor';
import { noticeStateReason } from '../../src/domain/notice';
import { PaymentRequestActions } from '../../src/ui/PaymentRequestActions';

type DetailAction = Action | 'restore' | 'remove';
function actionTitle(action: DetailAction, order: Order) {
  if (action === 'restore') return tr('恢復訂單');
  if (action === 'remove') return tr('移除訂單');
  return { mark_paid: tr("手動確認已收款"), correct_payment: tr("糾正誤標付款"), fulfill: order.shipping_method === 'pickup' ? tr("登記已交付") : tr("登記已發貨"), refund: tr("登記整單退款"), cancel: tr("取消訂單") }[action];
}
function actionDescription(action: DetailAction, order: CurrencyOrder) {
  if (action === 'restore') return tr`恢復 ${order.order_number} 後可繼續編輯及跟進。原有紀錄會保留，不會再次扣減額度。`;
  if (action === 'remove') return tr`移除 ${order.order_number} 後，訂單會從列表及搜尋中隱藏，無法在 App 內直接復原。資料仍保留在本機及完整備份中，已用額度不會退還。`;
  if(order.prepaid_minor) {
    const credit=orderMoney(order.prepaid_minor,order.currency,true);
    const external=orderMoney(order.total_cents-order.prepaid_minor,order.currency,true);
    if(action==='mark_paid') return tr`請確認已在 App 外收到餘款 ${external}。預付款已抵扣，不會重複扣減。`;
    if(action==='cancel' && order.payment_status==='unpaid') return tr`取消後將返還 ${credit} 至客戶預付款結餘。此訂單不能恢復或移除。`;
    if(action==='refund') return order.total_cents===order.prepaid_minor?
      tr`整單退款將返還 ${credit} 至客戶預付款結餘，無須另行退款。`:
      tr`請先在 App 外退回 ${external}。登記整單退款後，另有 ${credit} 返還至客戶預付款結餘。`;
  }
  if (action === 'mark_paid') return tr`請先在收款渠道核對已收到整單 ${orderMoney(order.total_cents,order.currency)}。OrderMori 不會自動核實到帳。確認後金額及對外資料永久鎖定，糾正誤標也不解鎖。`;
  if (action === 'correct_payment') return tr("僅適用於誤標，請填寫原因。不能用此操作代替真實退款；改回未付款後，金額仍永久鎖定。");
  if (action === 'fulfill') return order.shipping_method === 'pickup' ? tr("請確認已實際完成面交。登記後不能反向改回待履約。") : tr("請確認已實際寄出商品。這不代表物流已簽收，登記後不能反向改回待履約。");
  if (action === 'refund') return tr`請先在 App 外完成整單退款 ${orderMoney(order.total_cents,order.currency)}，再登記結果。本 App 不會發起退款；原金額及已發貨／交付事實會保留。不支援部分退款。`;
  return tr`取消 ${order.order_number}（${orderMoney(order.total_cents,order.currency)}）後會保留全部紀錄，不退還建立額度。`;
}

export default function OrderDetailScreen() {
  const {locale}=useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>(); const router = useRouter();
  const { store, version } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const [data, setData] = useState<CurrencyOrderDetail | null>(null);
  const management = useArrivalControls(id,data?.order,data?.financialState === 'inconsistent');
  const [error, setError] = useState(''); const [retry, setRetry] = useState(0);
  const [historyId,setHistoryId]=useState<string|null>(null);
  const [pending, setPending] = useState<{ action: DetailAction; order: CurrencyOrder } | null>(null);
  const [productSeed,setProductSeed] = useState<OrderProductSeed | null>(null),[catalogMessage,setCatalogMessage] = useState('');
  const [reason, setReason] = useState(''); const [operationError, setOperationError] = useState('');
  const [busy, setBusy] = useState(false); const lock = useRef(false);
  useEffect(() => {
    let active = true;
    store.getCurrencyOrder(id).then((detail) => { if (active) { setData(detail); setError(''); } }).catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [store, version, id, retry]);
  async function copyOrder(revision:number) {
    if(lock.current) return;
    lock.current=true; setBusy(true);
    try {
      const draftId=await store.copyOrderToDraft(id,revision);
      router.push({pathname:'/order/new',params:{draftId}});
    } catch(cause) {
      Alert.alert(tr('未能複製訂單'),trMessage(errorMessage(cause)));
    } finally { lock.current=false; setBusy(false); }
  }
  async function confirm() {
    if (!pending || pending.order.id!==id || lock.current) return;
    lock.current = true; setBusy(true); setOperationError('');
    try {
      if (pending.action === 'restore' || pending.action === 'remove') {
        await store.manageCancelledOrder(id,pending.order.revision,pending.action);
        if (pending.action === 'remove') { setData(null); router.replace('/'); }
      } else await store.changeCurrencyOrderStatus(pending.order.id, pending.order.revision, pending.action, reason);
      setPending(null); setReason('');
    } catch (cause) { setOperationError(errorMessage(cause)); }
    finally { lock.current = false; setBusy(false); }
  }
  if (!data || data.order.id!==id) return error ? <View style={s.content}><ErrorNotice message={trMessage(error)} retry={() => setRetry((v) => v + 1)} /><Button secondary title={tr("返回訂單")} onPress={() => router.replace('/')} /></View> : <Loading />;
  const order = data.order;
  const showHistory=historyId===id;
  const canEdit = editable(order, data.financialState);
  const inconsistent = data.financialState === 'inconsistent';
  const actions = inconsistent ? [] : availableActions(order);
  const confirmation = !inconsistent && management.evidenceValid && !error && order.order_status==='active' &&
    order.payment_status!=='refunded' && (order.payment_status==='paid' || order.fulfillment_status==='pending') ?
    <ActionButton title={tr('訂單通知')} icon="document-text-outline" secondary disabled={busy}
      onPress={()=>router.push({pathname:'/order/confirmation/[id]',params:{id,revision:String(order.revision)}})}/> : null;
  const stackDocuments=locale==='en' || width/fontScale<350;
  const primaryAction = actions.find((action) => action === 'mark_paid' || action === 'fulfill');
  const openAction = (action: DetailAction) => { setReason(''); setOperationError(''); setPending({ action, order }); };
  return <SafeAreaView edges={['left', 'right', 'bottom']} style={s.page}>
    <Stack.Screen options={{ headerRight: () => canEdit ? (
      <Pressable accessibilityRole="button" accessibilityLabel={tr('編輯')}
        onPress={() => router.push({ pathname: '/order/edit/[id]', params: { id } })}
        style={({ pressed }) => [e.iconButton, pressed && e.pressed]}>
        <Text maxFontSizeMultiplier={1.8} style={e.actionText}>{tr('編輯')}</Text>
      </Pressable>
    ) : null }} />
    <ScrollView contentContainerStyle={e.content}>
      {!!error && <ErrorNotice message={trMessage(error)} retry={() => setRetry((v) => v + 1)} />}
      <View style={{ gap: 12 }}>
        <View style={[e.rowWrap, { justifyContent: 'space-between' }]}><Text style={e.caption}>{order.order_number}</Text><Text style={e.caption}>{dateText(order.created_at)}</Text></View>
        <View style={[d.summary, fontScale > 1.3 && { flexDirection: 'column' }]}>
          <View style={{ flex: fontScale > 1.3 ? undefined : 1, minWidth: 0, gap: 4 }}>
            <Text accessibilityRole="header" style={d.buyer}>{order.buyer_identifier}</Text>
            <Text style={e.caption}>{order.shop_name_snapshot || tr("建立時未填寫店舖名稱")}</Text>
          </View>
          <View style={{ gap: 2, maxWidth: '100%' }}><Text style={e.caption}>{order.prepaid_minor?tr('訂單總額'):tr`應付總額`}</Text><Text style={[e.numeric, d.summaryAmount]}>{orderMoney(order.total_cents,order.currency)}</Text></View>
        </View>
        <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
          <OrderStates order={order} compact />
          {!inconsistent && management.evidenceValid && !error &&
            <TextAction title={tr('複製訂單')} icon="copy-outline" disabled={busy} onPress={()=>copyOrder(order.revision)} />}
        </View>
        <OrderBatch key={id} order={order} disabled={busy||inconsistent||!management.evidenceValid||!!error}/>
        {(inconsistent || order.financial_locked_at) && <View style={[e.row, { alignItems: 'flex-start' }]}>
          <Ionicons name="lock-closed-outline" size={14} color={color.muted} />
          <Text style={[e.caption, { flex: 1 }]}>{inconsistent ? tr(financialProtectionMessage) : tr("曾確認付款，金額及對外資料已永久鎖定。")}</Text>
        </View>}
      </View>
      <View style={e.surface}>
        <View style={[e.inset, { paddingBottom: 4 }]}><SectionHeading title={tr`商品明細 · ${data.items.length}`} />{!!catalogMessage && <Text accessibilityLiveRegion="polite" style={e.caption}>{trMessage(catalogMessage)}</Text>}{management.header}</View>
        {data.items.map((item, index) => {
          const name = <Text style={[e.body,management.enabled && d.itemName]}>{itemLabel(item.name_snapshot,item.variant_snapshot)}</Text>;
          const unit = <Text style={e.caption}>{orderMoney(item.unit_price_cents,order.currency)} × {item.quantity}</Text>;
          const total = <Text style={[e.numeric,{maxWidth:management.enabled ? '55%' : '35%'}]}>{orderMoney(item.line_total_cents,order.currency)}</Text>;
          return <View key={item.id}>
            {index > 0 && <View style={[e.divider, { marginHorizontal: 14 }]} />}
            <View style={[d.itemRow,management.enabled && d.trackedRow]}>
              {management.enabled ? <View style={{flex:1,minWidth:0}}>
                <View style={d.itemHeading}>{name}{total}</View>
                <View style={d.itemMeta}>{unit}{management.row(item)}</View>
              </View> : <>
                <View style={{flex:1,minWidth:0,gap:3}}>{name}{unit}</View>{total}
              </>}
              <Pressable accessibilityRole="button" accessibilityLabel={tr`將 ${itemLabel(item.name_snapshot,item.variant_snapshot)} 儲存為常用商品`} onPress={()=>{setCatalogMessage('');setProductSeed({name:item.name_snapshot,variant:item.variant_snapshot,currency:order.currency,unitMinor:item.unit_price_cents});}} style={({pressed})=>[e.iconButton,pressed&&e.pressed]}><Ionicons name="star-outline" size={18} color={color.muted}/></Pressable>
            </View>
          </View>;
        })}
        <View style={e.divider} />
        <View style={[e.inset, { gap: 8 }]}>
          {(order.discount_cents>0 || order.shipping_cents>0) && <>
            <AmountRow label={tr("商品小計")} value={orderMoney(order.subtotal_cents,order.currency)} />
            {order.discount_cents>0 && <AmountRow label={tr("固定折扣")} value={`−${orderMoney(order.discount_cents,order.currency)}`} />}
            {order.shipping_cents>0 && <AmountRow label={tr("商家運費")} value={orderMoney(order.shipping_cents,order.currency)} />}
            <View style={[e.divider, { marginVertical: 4 }]} />
          </>}
          <AmountRow label={order.prepaid_minor?tr('訂單總額'):tr("應付總額")} value={orderMoney(order.total_cents,order.currency)} total />
          {!!order.prepaid_minor && <>
            <AmountRow label={order.order_status==='cancelled'||order.payment_status==='refunded'?tr('訂單返還預付款'):tr('預付款抵扣')} value={orderMoney(order.prepaid_minor,order.currency)} />
            {order.payment_status==='refunded'||order.order_status==='active' ?
              <AmountRow label={order.payment_status==='refunded'?tr('外部退款'):order.payment_status==='paid'?tr('外部收款'):tr('尚需支付')}
                value={orderMoney(order.total_cents-order.prepaid_minor,order.currency)} total />:null}
          </>}
        </View>
        <View style={e.divider} />
        <View style={e.inset}><AmountRow label={tr("配送方式")} value={tr(shippingText[order.shipping_method])} />
          {order.shipping_method === 'sf_collect' && <Text style={e.caption}>{tr`買家另向順豐支付運費，不計入商家應收；商品貨款仍需先付。`}</Text>}
          {order.payment_status === 'refunded' && <Text style={e.error}>{tr`已登記整單退款 ${orderMoney(order.refunded_amount_cents!,order.currency)}。原金額與履約紀錄保留。`}</Text>}
          {!!order.note && <><View style={e.divider} /><Text style={e.fieldLabel}>{tr`訂單備註`}</Text><Text style={e.body}>{order.note}</Text></>}
        </View>
      </View>
      {order.prepaid_minor===order.total_cents ? <>{order.payment_status==='paid' && <Text style={e.body}>{tr('預付款全額結清')}</Text>}{confirmation}</> : <>
      <OrderPaymentSection currency={order.currency} value={data.payment} readOnly />
      {data.payment?.kind === 'payment_link' ? <PaymentRequestActions id={id} sourceRevision={String(order.revision)} canEdit={canEdit} createNotice confirmation={confirmation} /> :
        <View style={{flexDirection:stackDocuments?'column':'row',gap:10}}>
          {confirmation && <View style={{flex:stackDocuments?undefined:1}}>{confirmation}</View>}
          <View style={{flex:stackDocuments?undefined:1}}>
            <ActionButton title={trMessage(noticeStateReason(order, data.financialState) ? '歷史付款通知' : '付款通知')} icon="card-outline" secondary
              onPress={() => router.push({ pathname: '/order/notice/[id]', params: { id } })} />
          </View>
        </View>}
      </>}
      <OrderLogistics key={`shipping:${id}`} order={order} valid={!inconsistent && management.evidenceValid && !error} />
      <OrderCosts items={data.items} key={`costs:${id}`} order={order} valid={!inconsistent && management.evidenceValid && !error}/>
      <InternalNote key={`note:${id}`} id={id} canEdit={management.canEditNote} />
      {management.canManageCancelled && !error && <View style={{gap:10}}>
        <ActionButton title={tr('恢復訂單')} secondary onPress={()=>openAction('restore')} />
        <ActionButton title={tr('移除訂單')} secondary danger onPress={()=>openAction('remove')} />
      </View>}
      {actions.length > 0 && <View style={{ gap: 10 }}><SectionHeading title={tr("跟進訂單")} />
        <Text style={e.caption}>{tr`手動登記事實；App 不核實到帳、不寄貨，亦不執行退款。`}</Text>
        {primaryAction && <ActionButton title={actionTitle(primaryAction, order)} icon={primaryAction === 'mark_paid' ? 'checkmark-circle-outline' : 'cube-outline'} onPress={() => openAction(primaryAction)} />}
        {actions.some((action) => action !== primaryAction) && <View style={e.surface}>
          {actions.filter((action) => action !== primaryAction).map((action, index) => <View key={action}>
            {index > 0 && <View style={[e.divider, { marginHorizontal: 14 }]} />}
            <Pressable accessibilityRole="button" onPress={() => openAction(action)} style={({ pressed }) => [d.actionRow, pressed && e.pressed]}>
              <Ionicons name={action === 'cancel' ? 'close-circle-outline' : 'return-down-back-outline'} size={18} color={action === 'correct_payment' ? color.ink : color.error} />
              <Text style={[e.body, { flex: 1, color: action === 'correct_payment' ? color.ink : color.error }]}>{actionTitle(action, order)}</Text>
              <Ionicons name="chevron-forward" size={15} color={color.muted} />
            </Pressable>
          </View>)}
        </View>}
      </View>}
      <View style={{ gap: 14 }}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:showHistory}}
          onPress={()=>setHistoryId(showHistory?null:id)}
          style={({pressed})=>[e.row,{minHeight:44},pressed&&e.pressed]}>
          <Ionicons name="time-outline" size={18} color={color.muted} accessible={false}/>
          <Text style={[e.sectionTitle,{flex:1}]}>{tr("狀態紀錄")}</Text>
          <Text style={e.caption}>{data.history.length}</Text>
          <Ionicons name={showHistory?'chevron-up':'chevron-down'} size={17} color={color.muted} accessible={false}/>
        </Pressable>
        {showHistory && data.history.map((event, index) => <View key={event.id} style={[e.row, { alignItems: 'stretch' }]}>
          <View style={d.timelineRail}><View style={d.timelineDot} />{index < data.history.length - 1 && <View style={d.timelineLine} />}</View>
          <View style={{ flex: 1, gap: 3, paddingBottom: index < data.history.length - 1 ? 4 : 0 }}>
            <Text style={e.fieldLabel}>{event.axis === 'order' ? tr("訂單") : event.axis === 'payment' ? tr("付款") : tr("履約")}：{tr(statusText[event.from_value] ?? event.from_value)} → {tr(statusText[event.to_value] ?? event.to_value)}</Text>
            <Text style={e.caption}>{dateText(event.recorded_at)}</Text>{!!event.reason && <Text style={e.body}>{event.axis === 'order' && event.from_value === 'draft' && event.to_value === 'active' && event.reason === '明確儲存建立訂單' ? tr(event.reason) : order.prepaid_minor===order.total_cents && event.axis==='payment' && event.to_value==='paid' ? tr('預付款抵扣') : event.reason}</Text>}
          </View>
        </View>)}
      </View>
    </ScrollView>
    {productSeed && <ProductEditorModal orderSeed={productSeed} onClose={()=>setProductSeed(null)} onSaved={()=>{setProductSeed(null);setCatalogMessage('已另存為常用商品，原訂單保持不變。');}}/>}
    <Modal visible={!!pending} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => { if (!busy) setPending(null); }}>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {pending && <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={e.content}>
            <View style={[e.row, { justifyContent: 'space-between' }]}><Text accessibilityRole="header" style={[e.sectionTitle, { flex: 1 }]}>{actionTitle(pending.action, pending.order)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("關閉，不更改")} disabled={busy} onPress={() => setPending(null)} style={e.iconButton}><Ionicons name="close" size={22} color={color.ink} /></Pressable></View>
            <Text style={e.body}>{actionDescription(pending.action, pending.order)}</Text>
            {(pending.action === 'correct_payment' || pending.action === 'refund' || pending.action === 'cancel') && <CompactField label={pending.action === 'cancel' ? tr("取消原因（選填）") : tr("原因／說明（必填）")} multiline value={reason} editable={!busy} onChangeText={setReason} />}
            {!!operationError && <ErrorNotice message={trMessage(operationError)} />}
            <ActionButton title={pending.action === 'restore' || pending.action === 'remove' ? actionTitle(pending.action,pending.order) : pending.action === 'mark_paid' ? tr("已核對，確認已收款") : pending.action === 'refund' ? tr("已完成外部整單退款，確認登記") : tr("確認登記")} busy={busy} danger={pending.action === 'remove' || pending.action === 'cancel' || pending.action === 'refund'}
              disabled={(pending.action === 'correct_payment' || pending.action === 'refund') && !reason.trim()} onPress={confirm} />
            <TextAction title={tr("返回，不更改")} disabled={busy} onPress={() => setPending(null)} />
          </ScrollView>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  </SafeAreaView>;
}

const d = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  buyer: { fontSize: 24, lineHeight: 32, fontWeight: '600', color: color.ink },
  summaryAmount: { fontSize: 22, lineHeight: 31, fontWeight: '600' },
  itemRow: { paddingHorizontal: 14, paddingVertical: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  trackedRow: { paddingVertical: 6, gap: 6, alignItems: 'center' },
  itemName: { flex: 1, minWidth: 0 },
  itemHeading: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  itemMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 6 },
  actionRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  timelineRail: { width: 10, alignItems: 'center', paddingTop: 6 },
  timelineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.muted },
  timelineLine: { width: StyleSheet.hairlineWidth, flex: 1, backgroundColor: color.line, marginTop: 5, marginBottom: -14 },
});
