import { useCallback, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { tr } from '../i18n';
import { devicePreferences, useLanguage } from '../i18n/react';
import { color, s } from './common';
import { ActionButton, TextAction, e } from './editorial';

// Change only for a new feature tour. Patch builds share the same acknowledgement.
const seenKey = 'ordermori.whats-new.1.6';
let shownThisSession = false;

function rememberPresentation() {
  if (shownThisSession) return;
  shownThisSession = true;
  // A failed preference write must never prevent opening an order.
  void devicePreferences.setItem(seenKey, 'seen').catch(() => {});
}

export function FirstLook() {
  const [open, setOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    if (shownThisSession) return;
    let focused = true;
    devicePreferences.getItem(seenKey).then(value => {
      if (focused && !shownThisSession && value === null) setOpen(true);
    }).catch(() => {}); // The guide stays available in Settings.
    return () => { focused = false; };
  }, []));
  return open ? <WhatsNew automatic close={() => setOpen(false)} /> : null;
}

export function WhatsNew({ automatic = false, close }: { automatic?: boolean; close: () => void }) {
  useLanguage();
  const tips = [
    { icon: 'document-text-outline', title: tr('訂單通知'), body: tr('未選收款方式也能分享商品、規格和金額，讓客人先核對訂單。') },
    { icon: 'cube-outline', title: tr('商品到貨追蹤'), body: tr('新店舖預設開啟追蹤，升級後沿用原設定。可在「店舖」→「設定」切換，按規格標記到貨或斷貨，再分享通知。') },
    { icon: 'checkmark-circle-outline', title: tr('可發貨／交付'), body: tr('在「訂單」找出已付款、全部到貨而尚未寄出或面交的訂單。') },
  ] as const;
  return <Modal visible presentationStyle="pageSheet" animationType="slide" onShow={rememberPresentation} onRequestClose={close}>
    <SafeAreaView style={s.page}>
      <ScrollView contentContainerStyle={e.content}>
        <View style={[e.row, { justifyContent: 'space-between' }]}>
          <Text style={e.sectionTitle}>OrderMori</Text>
          <TextAction title={automatic ? tr('略過') : tr('關閉')} onPress={close} />
        </View>
        <Text accessibilityRole="header" style={e.pageTitle}>{tr('新功能介紹')}</Text>
        <View style={[e.surface, e.inset, { padding: 20 }]}>
          <Ionicons name="layers-outline" color={color.ink} size={32} accessible={false} />
          <Text accessibilityRole="header" style={e.sectionTitle}>{tr('按批次管理團購和代購')}</Text>
          <Text style={e.body}>{tr('到「批次」新增一團，填上截單和預計到貨日期。開單時選擇批次，為商品填上顏色、尺碼等規格。')}</Text>
          <Text style={e.caption}>{tr('「採購匯總」按商品和規格合計件數。「批次收支」按貨幣分開顯示銷售額和利潤。')}</Text>
        </View>
        <Text accessibilityRole="header" style={e.sectionTitle}>{tr('你也可以試試')}</Text>
        {tips.map(tip => <View key={tip.icon} style={[e.row, { alignItems: 'flex-start', gap: 14 }]}>
          <Ionicons name={tip.icon} color={color.green} size={22} accessible={false} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={e.sectionTitle}>{tip.title}</Text>
            <Text style={e.caption}>{tip.body}</Text>
          </View>
        </View>)}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingVertical: 12 }}>
        <ActionButton title={automatic ? tr('開始使用') : tr('完成')} onPress={close} />
      </View>
    </SafeAreaView>
  </Modal>;
}
