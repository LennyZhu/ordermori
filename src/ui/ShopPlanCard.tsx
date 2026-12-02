import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import { FREE_LIMIT } from '../domain/model';
import { QUOTA_CLOCK_ERROR } from '../domain/quota';
import type { MonthlyQuota } from '../domain/quota';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { e } from './editorial';
import { color } from './theme';
import { usePro } from './usePro';

export function ShopPlanCard() {
  useLanguage();
  const router = useRouter();
  const { store, version } = useApp();
  const { hasPro } = usePro();
  const [quota, setQuota] = useState<MonthlyQuota | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    if (hasPro) return;
    let active = true;
    store.getQuota().then(value => { if (active) setQuota(value); })
      .catch(() => { if (active) setQuota(null); });
    return () => { active = false; };
  }, [hasPro, store, version]);

  return <View style={e.surface}>
    <Pressable accessibilityRole="button" onPress={() => router.push('/shop/pro')}
      style={({ pressed }) => [e.inset, pressed && e.pressed]}>
      <View style={e.row}>
        <Ionicons name="sparkles-outline" size={21} color={color.ink} accessible={false} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={e.fieldLabel}>OrderMori Pro</Text>
          <Text style={e.caption}>{hasPro ? tr('已解鎖 · 無限訂單') : tr('一次購買，永久解鎖')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false} />
      </View>
      {!hasPro && <View style={{ gap: 8 }}>
        <View style={[e.rowWrap, { justifyContent: 'space-between' }]}>
          <Text style={e.fieldLabel}>Free</Text>
          <Text style={e.numeric}>{tr`本月已建立 ${quota?.used ?? '—'} / ${quota?.limit ?? FREE_LIMIT} 張訂單`}</Text>
        </View>
        {quota && <View style={styles.track} accessible={false} importantForAccessibility="no-hide-descendants">
          <View style={[styles.fill, { width: `${Math.min(100, quota.used / quota.limit * 100)}%` }]} />
        </View>}
        <Text style={e.caption}>{tr('升級 Pro，解鎖無限開單。')}</Text>
      </View>}
    </Pressable>
    {!hasPro && <View style={styles.rules}>
      <View style={e.divider} />
      {quota?.clockRollback && <Text style={[e.caption, styles.note]}>{trMessage(QUOTA_CLOCK_ERROR)}</Text>}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: rulesOpen }}
        onPress={() => setRulesOpen(open => !open)}
        style={({ pressed }) => [e.textAction, { justifyContent: 'space-between', paddingHorizontal: 0 }, pressed && e.pressed]}>
        <Text style={e.actionText}>{tr('免費額度規則')}</Text>
        <Ionicons name={rulesOpen ? 'chevron-up' : 'chevron-down'} size={16} color={color.muted} accessible={false} />
      </Pressable>
      {rulesOpen && <View style={{ gap: 8, paddingBottom: 14 }}>
        <Text style={e.caption}>{tr('每月可免費建立 15 張正式訂單，取消、刪除及退款不退還當月額度。')}</Text>
        <Text style={e.caption}>{tr('每月 1 日重新計算，未用額度不累積。草稿及歷史訂單仍可使用。')}</Text>
      </View>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  track: { height: 5, borderRadius: 3, backgroundColor: color.mutedSurface, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: color.ink },
  rules: { paddingHorizontal: 14 },
  note: { paddingTop: 8 },
});
