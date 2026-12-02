import { Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { tr } from '../i18n';
import { useLanguage } from '../i18n/react';
import { orderMoney } from './currencyPresentation';
import type { ReviewState } from './paymentLinkReview';
import { ActionButton, TextAction, e } from './editorial';
import { s } from './common';

export function PaymentLinkReviewModal({ state, onConfirm, onCancel }: { state: ReviewState; onConfirm(): void; onCancel(): void }) {
  useLanguage();
  const visible = state.phase === 'review' || state.phase === 'confirming';
  const details = state.details;
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" allowSwipeDismissal onRequestClose={onCancel}>
    <SafeAreaView style={s.page}><ScrollView contentContainerStyle={e.content}>
      <View style={[e.row, { justifyContent: 'space-between' }]}><Text accessibilityRole="header" style={[e.sectionTitle, { flex: 1 }]}>{tr('核對付款資料')}</Text><TextAction title={tr('取消')} onPress={onCancel} /></View>
      {details && <>
        <View style={[e.surface, e.inset]}><Text style={e.caption}>{tr('收款服務名稱')}</Text><Text style={e.body}>{details.serviceName}</Text>
          {!!details.accountName && <><Text style={e.caption}>{tr('收款人名稱')}</Text><Text style={e.body}>{details.accountName}</Text></>}
          <Text style={e.caption}>{tr('付款網域')}</Text><Text style={e.fieldLabel}>{details.displayHost}</Text>
          <Text style={e.caption}>{tr('本單付款連結')}</Text><Text style={e.body}>{details.paymentUrl}</Text>
          <Text style={e.caption}>{tr('應付總額')}</Text><Text style={e.numeric}>{orderMoney(details.totalMinor,details.currency,true)}</Text>
        </View>
        <Text style={e.caption}>{tr('僅檢查 HTTPS 格式，不驗證支付服務、收款對象、金額、有效期或真實到帳。請自行向服務商核對本單。')}</Text>
        <Text style={e.caption}>{tr('完整連結可能包含訂單識別碼及存取憑據，請留意旁人及螢幕截圖。')}</Text>
        <Text style={e.caption}>{tr('本次核對於準備後 10 分鐘失效；修改資料或離開畫面後需重新核對。')}</Text>
        <ActionButton title={tr('確認本單付款資料')} busy={state.phase === 'confirming'} onPress={onConfirm} />
        <TextAction title={tr('返回，不更改')} onPress={onCancel} />
      </>}
    </ScrollView></SafeAreaView>
  </Modal>;
}
