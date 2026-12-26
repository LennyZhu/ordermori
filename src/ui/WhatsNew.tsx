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
const seenKey = 'ordermori.whats-new.1.5';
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
    { icon: 'cube-outline', title: tr('商品到貨追蹤'), body: tr('在「我的店舖」的設定開啟追蹤，就能逐項標記到貨或斷貨。') },
    { icon: 'stats-chart-outline', title: tr('成本及利潤'), body: tr('在訂單詳情記錄商品和運費成本，再到「經營」按日期查看利潤。') },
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
          <Ionicons name="logo-paypal" color={color.ink} size={32} accessible={false} />
          <Text accessibilityRole="header" style={e.sectionTitle}>{tr('用 PayPal 收款')}</Text>
          <Text style={e.body}>{tr('開單時，在「本次收款方式」選擇 PayPal，貼上本單的收款連結。')}</Text>
          <Text style={e.caption}>{tr('請在 PayPal 核對收款人、金額及幣種，到帳後手動確認。')}</Text>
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
