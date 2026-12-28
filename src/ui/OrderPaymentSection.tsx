import { paymentSupportsCurrency } from '../domain/currencyOrder';
import type { CurrencyCode } from '../domain/staged/currency';
import { tr, trMessage } from "../i18n";
import { useLanguage } from "../i18n/react";
import { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import { errorMessage } from '../domain/model';
import { PAYMENT_KINDS, hasOptionalPayee, paymentName, paymentStatusText, paymentSummary, snapshotOf } from '../domain/payment';
import type { PaymentChoice, PaymentSettings } from '../domain/payment';
import { PAYPAL_METHOD_ID, paypalSelection, paymentLinkSnapshotOfMethod } from '../domain/paymentLink';
import type { PaymentLinkMethod, StagedPaymentSnapshot } from '../domain/paymentLink';
import { PaymentLinkDetails } from './PaymentLinkDetails';
import { ErrorNotice, color, s } from './common';
import { SectionHeading, TextAction, e } from './editorial';
import { PaymentQr } from './PaymentQr';

export function OrderPaymentSection({ value: selectedValue, onChange, readOnly = false, disabled = false, currency = 'HKD' }: {
  value: StagedPaymentSnapshot | null | undefined; onChange?: (value: StagedPaymentSnapshot | null) => void; readOnly?: boolean; disabled?: boolean; currency?:CurrencyCode;
}) {
  useLanguage();
  const { store } = useApp(); const router = useRouter();
  const [settings, setSettings] = useState<PaymentSettings | null>(null); const [choice, setChoice] = useState<PaymentChoice | null>(null);
  const [open, setOpen] = useState(false); const [error, setError] = useState(''); const [retry, setRetry] = useState(0);
  const [shopId,setShopId]=useState('');
  const paypal=selectedValue?.kind==='payment_link' && selectedValue.methodId===PAYPAL_METHOD_ID;
  const genericLink=selectedValue?.kind==='payment_link' && !paypal;
  const [linkMethod, setLinkMethod] = useState<PaymentLinkMethod | null>(null);
  const value = selectedValue?.kind === 'payment_link' ? null : selectedValue;
  useFocusEffect(useCallback(() => { setRetry((next) => next + 1); }, []));
  useEffect(() => {
    let active = true;
    Promise.all([readOnly ? Promise.resolve(null) : store.getPaymentSettings(), value ? store.inspectPayment(value) : Promise.resolve(null), readOnly ? Promise.resolve(null) : store.getPaymentLinkMethod(), readOnly ? Promise.resolve(null) : store.getShopCurrency()])
      .then(([next, selected, link, shop]) => { if (active) { setShopId(shop?.shopId??''); setSettings(next); setChoice(selected); setLinkMethod(link); setError(''); } })
      .catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [store, value, readOnly, retry]);
  const selectableMethods = PAYMENT_KINDS.filter(kind=>paymentSupportsCurrency(kind,currency)).flatMap((kind) => settings?.methods.find((method) => method.kind === kind) ?? []);
  const optionalPayee = value != null && hasOptionalPayee(value.kind);
  const summaryText = value ? paymentSummary(value) : '';
  const hasPaymentText = value && (
    (value.kind === 'bank' && !!(value.bankName || value.accountName || value.accountNumber)) ||
    (value.kind === 'fps' && !!value.fpsValue) ||
    (optionalPayee && !!value.accountName.trim())
  );
  const currentChoice = value && choice?.snapshot.methodId === value.methodId && choice.snapshot.revision === value.revision && choice.snapshot.qrAssetId === value.qrAssetId ? choice : null;
  function select(next: StagedPaymentSnapshot | null) {
    if(!paymentSupportsCurrency(next?.kind,currency)) return;
    const apply = () => { onChange?.(next); setOpen(false); };
    if (selectedValue?.kind === 'payment_link' && selectedValue.paymentUrl &&
      (next?.kind !== 'payment_link' || next.methodId !== selectedValue.methodId || next.revision !== selectedValue.revision)) {
      Alert.alert(tr('更換本單收款資料？'), tr('本單連結及確認將清除，請重新貼上並核對。'), [
        { text: tr('取消'), style: 'cancel' }, { text: tr('更換收款資料'), onPress: apply },
      ]);
    } else apply();
  }
  const currencyWarning=currency!=='HKD' && <Text style={e.caption}>{tr('請自行核對收款服務、帳戶、金額及幣種。App 不會驗證服務支援或到帳。')}</Text>;
  if(readOnly && !selectedValue && !error){
    return <View style={{gap:6}}>
      <View style={e.row}>
        <Ionicons name="wallet-outline" size={18} color={color.muted} accessible={false}/>
        <Text style={[e.caption,{flex:1}]}>{tr("未指定收款方式")}</Text>
      </View>
      {currencyWarning}
    </View>;
  }
  return <View style={{ gap: 8 }}><SectionHeading title={readOnly ? tr("收款資料快照") : tr("本次收款方式")} icon="wallet-outline" />
    {currencyWarning}
    {!!error && <ErrorNotice message={trMessage(error)} retry={() => setRetry((v) => v + 1)} />}
    {readOnly && selectedValue?.kind === 'payment_link' ? <PaymentLinkDetails key={selectedValue.paymentUrl} payment={selectedValue} /> : readOnly ? <View style={[e.surface, e.inset]}>
      <Text style={e.fieldLabel}>{value ? tr(paymentName[value.kind]) : tr("未指定收款方式")}</Text>
      {value && <>
        <Text style={e.body}>{hasPaymentText ? summaryText : tr(summaryText)}</Text>
        {optionalPayee && <Text style={e.caption}>{currentChoice ? tr(paymentStatusText[currentChoice.status]) : !error && tr("正在檢查")}</Text>}
        <Text style={e.caption}>{tr`保留儲存當時的資料；店舖設定不會回寫此訂單。`}</Text>
      </>}
    </View> : <Pressable accessibilityRole="button" accessibilityLabel={tr("選擇本次單一收款方式")} disabled={disabled} onPress={() => setOpen(true)}
      style={({ pressed }) => [e.surface, e.inset, e.row, (pressed || disabled) && e.pressed]}>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}><Text style={e.fieldLabel}>{paypal ? 'PayPal' : selectedValue?.kind === 'payment_link' ? tr('付款連結') : value ? tr(paymentName[value.kind]) : tr("暫不指定")}</Text>
        <Text style={e.caption}>{paypal ? tr('每張訂單獨立貼上連結') : selectedValue?.kind === 'payment_link' ? selectedValue.serviceName : value ? tr`${currentChoice ? tr(paymentStatusText[currentChoice.status]) : tr("正在檢查")} · 保留已選資料` : tr("仍可儲存真實訂單，之後按權限補選。")}</Text></View>
      <Ionicons name="chevron-down" size={17} color={color.muted} />
    </Pressable>}
    {value && currentChoice?.asset && <PaymentQr key={currentChoice.asset.id} asset={currentChoice.asset} state={currentChoice.qrState} compact={!readOnly || !optionalPayee} onInvalid={() => setChoice((old) => old && old.asset?.id === currentChoice.asset?.id ? { ...old, qrState: 'invalid', status: 'incomplete' } : old)} />}
    {value?.qrAssetId && currentChoice && !currentChoice.asset && <Text style={e.error}>{tr`找不到當時圖片，不會自動換成店舖最新圖片。`}</Text>}
    {!readOnly && value && currentChoice && currentChoice.status !== 'ready' && <Text style={e.caption}>{tr`收款資料未完成或圖片缺失，不影響普通訂單儲存；不代表可正式發出付款通知。`}</Text>}
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
      <SafeAreaView style={s.page}><ScrollView contentContainerStyle={e.content}>
        <View style={[e.row, { justifyContent: 'space-between' }]}><Text style={e.sectionTitle}>{tr`選擇收款方式`}</Text><TextAction title={tr("關閉")} icon="close" onPress={() => setOpen(false)} /></View>
        <Text style={e.caption}>{tr`本單最多選擇一種方式。選擇會保存當時的資料，不會自動追隨店舖更新。`}</Text>
        <View style={e.surface}>
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: !selectedValue }} onPress={() => select(null)} style={[e.inset, e.row]}>
            <Text style={[e.body, { flex: 1 }]}>{tr`暫不指定`}</Text><Ionicons name={!selectedValue ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={color.ink} />
          </Pressable>
          {selectableMethods.map((method) => <View key={method.methodId}><View style={[e.divider, { marginHorizontal: 14 }]} />
            <Pressable accessibilityRole="radio" accessibilityState={{ checked: value?.methodId === method.methodId && value.revision === method.revision }}
              onPress={() => select(snapshotOf(method))} style={({ pressed }) => [e.inset, e.row, pressed && e.pressed]}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}><Text style={e.fieldLabel}>{tr(paymentName[method.kind])}{settings?.defaultMethodId === method.methodId
                ? method.status === 'ready' ? tr(" · 店舖預設") : tr(" · 預設暫停") : ''}</Text>
                <Text style={e.caption}>{tr(paymentStatusText[method.status])}{value?.methodId === method.methodId && value.revision !== method.revision ? tr(" · 點選將明確套用最新資料") : ''}</Text></View>
              <Ionicons name={value?.methodId === method.methodId && value.revision === method.revision ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={color.ink} />
            </Pressable>
          </View>)}
          <View style={e.divider} />
          <Pressable accessibilityRole="radio" disabled={!shopId} accessibilityState={{checked:paypal,disabled:!shopId}}
            style={({pressed})=>[e.inset,e.row,pressed && e.pressed]}
            onPress={()=>{if(paypal) setOpen(false); else select(paypalSelection(shopId));}}>
            <Ionicons name="logo-paypal" size={20} color={color.ink}/>
            <View style={{flex:1,minWidth:0}}><Text style={e.fieldLabel}>PayPal</Text>
              <Text style={e.caption}>{tr('每張訂單獨立貼上連結')}</Text></View>
            <Ionicons name={paypal?'checkmark-circle':'ellipse-outline'} size={22} color={color.ink}/>
          </Pressable>
          <View style={e.divider}/>
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: genericLink }} style={({ pressed }) => [e.inset, e.row, pressed && e.pressed]}
            onPress={() => {
              if (genericLink && linkMethod?.methodId === selectedValue.methodId && linkMethod.revision === selectedValue.revision) { setOpen(false); return; }
              if (linkMethod) select(paymentLinkSnapshotOfMethod(linkMethod));
              else { setOpen(false); router.push({ pathname: '/shop/payments/[kind]', params: { kind: 'payment_link' } }); }
            }}>
            <Ionicons name="link-outline" size={20} color={color.ink} /><View style={{ flex: 1, minWidth: 0 }}><Text style={e.fieldLabel}>{tr('付款連結')}</Text>
              <Text style={e.caption}>{linkMethod ? linkMethod.serviceName : tr('尚未設定')}</Text></View>
            <Ionicons name={genericLink ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={color.ink} />
          </Pressable>
        </View>
        <TextAction title={tr("管理店舖收款資料")} icon="create-outline" onPress={() => { setOpen(false); router.push('/shop/payments'); }} />
      </ScrollView></SafeAreaView>
    </Modal>
  </View>;
}
