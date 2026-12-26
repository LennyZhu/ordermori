import { WhatsNew } from '../../src/ui/WhatsNew';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../src/AppProvider';
import { errorMessage } from '../../src/domain/model';
import { Switch, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { tr, trMessage } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { color, s, ErrorNotice } from '../../src/ui/common';
import { SectionHeading, e } from '../../src/ui/editorial';
import { PrivacyPolicyLink, SupportLink } from '../../src/ui/PrivacyPolicyLink';

export default function SettingsScreen() {
  const router = useRouter();
  const [showNews, setShowNews] = useState(false);
  const { preference } = useLanguage();
  const language = preference === 'system' ? tr('跟隨系統') : preference === 'en' ? 'English' : '繁體中文（香港）';

  return <SafeAreaView edges={['left', 'right', 'bottom']} style={s.page}>
    <ScrollView contentContainerStyle={e.content}>
      <View style={{ gap: 8 }}>
        <SectionHeading title={tr('一般設定')} />
        <Pressable accessibilityRole="button" onPress={() => router.push('/shop/language')}
          style={({ pressed }) => [e.surface, e.inset, e.row, pressed && e.pressed]}>
          <Ionicons name="language-outline" size={21} color={color.ink} accessible={false} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={e.fieldLabel}>{tr('語言 / Language')}</Text>
            <Text style={e.caption}>{language}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false} />
        </Pressable>
        <ArrivalSetting />
      </View>
      <View style={{ gap: 8 }}>
        <SectionHeading title={tr('資料與備份')} />
        <Pressable accessibilityRole="button" onPress={() => router.push('/shop/backup')}
          style={({ pressed }) => [e.surface, e.inset, e.row, pressed && e.pressed]}>
          <Ionicons name="archive-outline" size={21} color={color.ink} accessible={false} />
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={e.fieldLabel}>{tr('備份與還原')}</Text>
            <Text style={e.caption}>{tr('完整本機備份，安全取代還原')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false} />
        </Pressable>
      </View>
      <View style={{ gap: 8 }}>
        <SectionHeading title={tr('關於與支援')} />
        <Pressable accessibilityRole="button" onPress={() => setShowNews(true)}
          style={({ pressed }) => [e.surface, e.inset, e.row, { minHeight: 52 }, pressed && e.pressed]}>
          <Ionicons name="sparkles-outline" size={21} color={color.ink} accessible={false} />
          <Text style={[e.fieldLabel, { flex: 1 }]}>{tr('新功能介紹')}</Text>
          <Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false} />
        </Pressable>
        <PrivacyPolicyLink />
        <SupportLink />
      </View>
      <View style={{ gap: 8 }}>
        <View style={e.row}>
          <Ionicons name="lock-closed-outline" size={15} color={color.muted} accessible={false} />
          <Text style={[e.fieldLabel, { flex: 1 }]}>{tr('本機資料，無需登入')}</Text>
        </View>
        <Text style={e.caption}>{tr('資料只儲存在此裝置，請自行保管備份；刪除 App 將移除本機資料。')}</Text>
      </View>
    </ScrollView>
    {showNews && <WhatsNew close={() => setShowNews(false)} />}
  </SafeAreaView>;
}

export function ArrivalSetting() {
  const { store, version } = useApp();
  const [settings,setSettings] = useState<Awaited<ReturnType<typeof store.getShopArrivalSettings>> | null>(null);
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  useEffect(() => {
    let active = true;
    store.getShopArrivalSettings().then(value => {
      if (active) { setSettings(value); setError(''); }
    }).catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; };
  }, [store,version,retry]);
  async function toggle(enabled: boolean) {
    if (lock.current || !settings) return;
    lock.current = true; setBusy(true);
    try {
      setSettings(await store.saveShopArrivalSettings(settings.shopId,settings.revision,enabled));
      setError('');
    } catch (cause) { setError(errorMessage(cause)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <View style={[e.surface,e.inset]}>
    <View style={e.row}>
      <Ionicons name="cube-outline" size={21} color={color.ink} accessible={false} />
      <View style={{flex:1,minWidth:0,gap:4}}>
        <Text style={e.fieldLabel}>{tr('商品到貨追蹤')}</Text>
        <Text style={e.caption}>{tr('適用於團購、預購及代購。關閉後會保留已有紀錄。')}</Text>
      </View>
      <Switch accessibilityLabel={tr('商品到貨追蹤')} disabled={!settings || busy || !!error}
        trackColor={{true:color.green}} value={settings?.enabled ?? false} onValueChange={toggle} />
    </View>
    {!!error && <ErrorNotice message={trMessage(error)} retry={() => setRetry(v => v+1)} />}
  </View>;
}
