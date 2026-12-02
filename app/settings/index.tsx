import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { tr } from '../../src/i18n';
import { useLanguage } from '../../src/i18n/react';
import { color, s } from '../../src/ui/common';
import { SectionHeading, e } from '../../src/ui/editorial';
import { PrivacyPolicyLink, SupportLink } from '../../src/ui/PrivacyPolicyLink';

export default function SettingsScreen() {
  const router = useRouter();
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
  </SafeAreaView>;
}
