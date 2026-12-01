import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../AppProvider';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { countChars, errorMessage } from '../domain/model';
import type { PaymentLinkMethod } from '../domain/paymentLink';
import { ErrorNotice, Loading, color, s } from './common';
import { ActionButton, CompactField, TextAction, e } from './editorial';
import { usePaymentKeyboard } from './usePaymentKeyboard';

export function PaymentLinkSettingsScreen() {
  useLanguage();
  const { store } = useApp(); const router = useRouter();
  const [method, setMethod] = useState<PaymentLinkMethod | null>(null);
  const [form, setForm] = useState({ serviceName: '', accountName: '', confirmed: false });
  const [loaded, setLoaded] = useState(false), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0), [reviewSaved, setReviewSaved] = useState(false);
  const lock = useRef(false), alive = useRef(true);
  const { scroll, frame, insets, keyboardVisible, keyboardOffset, measureFrame, field, scrollProps } = usePaymentKeyboard();
  useEffect(() => {
    alive.current = true; let active = true;
    store.getPaymentLinkMethod().then(value => {
      if (active) { setMethod(value); setForm(value ? { serviceName: value.serviceName, accountName: value.accountName, confirmed: value.confirmed } : { serviceName: '', accountName: '', confirmed: false }); setLoaded(true); setError(''); }
    }).catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; alive.current = false; };
  }, [store, retry]);
  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/shop/payments'); };
  function askBack() {
    if (lock.current) return;
    if (!dirty) { back(); return; }
    Alert.alert(tr('離開未儲存的設定？'), tr('原有收款設定及訂單快照不會改變。'), [
      { text: tr('繼續編輯'), style: 'cancel' }, { text: tr('捨棄修改'), style: 'destructive', onPress: back },
    ]);
  }
  const changed = !!method && (method.serviceName !== form.serviceName || method.accountName !== form.accountName);
  const invalidService = !form.serviceName.trim() || countChars(form.serviceName) > 120;
  const invalidPayee = countChars(form.accountName) > 120;
  async function save() {
    if (lock.current || !loaded) return;
    if (invalidService || invalidPayee) { setError('收款服務名稱必填；名稱最多 120 個字元。'); return; }
    lock.current = true; setBusy(true); setError(''); Keyboard.dismiss();
    try {
      const saved = await store.savePaymentLinkMethod(form, method?.revision ?? null);
      if (!alive.current) return;
      setMethod(saved); setForm({ serviceName: saved.serviceName, accountName: saved.accountName, confirmed: saved.confirmed }); setDirty(false);
      if (changed) { setReviewSaved(true); return; }
      back();
    } catch (cause) { if (alive.current) setError(errorMessage(cause)); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  const header = <Stack.Screen options={{ title: tr('付款連結'), gestureEnabled: !dirty && !busy,
    headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel={tr('返回收款方式')} disabled={busy} onPress={askBack} style={e.iconButton}><Ionicons name="chevron-back" size={23} color={color.ink} /></Pressable> }} />;
  if (!loaded) return <>{header}{error ? <View style={e.content}><ErrorNotice message={trMessage(error)} retry={() => setRetry(n => n + 1)} /></View> : <Loading />}</>;
  return <>{header}<View ref={frame} style={s.page} onLayout={measureFrame}>
    <KeyboardAvoidingView style={[s.page, { paddingLeft: insets.left, paddingRight: insets.right }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={keyboardOffset}>
      <ScrollView ref={scroll} {...scrollProps} contentContainerStyle={e.content}>
        <Text style={e.caption}>{tr('建立訂單時，請貼上由收款服務商提供的付款連結。每張訂單需獨立核對。')}</Text>
        <Text accessibilityLiveRegion="polite" style={e.fieldLabel}>{form.confirmed ? dirty ? tr('已填妥，待儲存') : tr('已填妥 · 商家已確認') : tr('資料未完成')}</Text>
        {!!error && <ErrorNotice message={trMessage(error)} retry={() => {
          const reload = () => { setLoaded(false); setDirty(false); setReviewSaved(false); setRetry(n => n + 1); };
          if (!dirty) reload();
          else Alert.alert(tr('離開未儲存的設定？'), tr('原有收款設定及訂單快照不會改變。'), [
            { text: tr('繼續編輯'), style: 'cancel' }, { text: tr('捨棄修改'), style: 'destructive', onPress: reload },
          ]);
        }} />}
        <CompactField {...field('serviceName')} label={tr('收款服務名稱（必填）')} value={form.serviceName} editable={!busy} autoCorrect={false}
          error={countChars(form.serviceName) > 120 ? tr('名稱最多 120 個字元。') : undefined}
          onChangeText={serviceName => { setForm(old => ({ ...old, serviceName, confirmed: false })); setDirty(true); setReviewSaved(false); setError(''); }} />
        <CompactField {...field('accountName')} label={tr('收款人名稱（選填）')} value={form.accountName} editable={!busy} autoCorrect={false}
          error={invalidPayee ? tr('名稱最多 120 個字元。') : undefined}
          onChangeText={accountName => { setForm(old => ({ ...old, accountName, confirmed: false })); setDirty(true); setReviewSaved(false); setError(''); }} />
        {(changed || reviewSaved) && <Text accessibilityLiveRegion="polite" style={e.caption}>{changed ? tr('請先儲存變更，再核對並確認新的收款資料。') : tr('變更已儲存。請核對新資料，勾選商家確認後再儲存。')}</Text>}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: form.confirmed, disabled: busy || changed || invalidService || invalidPayee }} disabled={busy || changed || invalidService || invalidPayee}
          onPress={() => { setForm(old => ({ ...old, confirmed: !old.confirmed })); setDirty(true); }} style={({ pressed }) => [e.row, { minHeight: 44, alignItems: 'flex-start', paddingVertical: 8 }, (pressed || busy || changed) && e.pressed]}>
          <Ionicons name={form.confirmed ? 'checkbox' : 'square-outline'} size={23} color={color.ink} />
          <Text style={[e.body, { flex: 1 }]}>{tr('我已核對收款服務及收款人資料屬於本店。')}</Text>
        </Pressable>
        <Text style={e.caption}>{tr('店舖確認不代表本單確認。App 不驗證支付服務、連結金額、有效期或真實到帳。')}</Text>
        <Text style={e.caption}>{tr('付款連結不能設為預設；此處不儲存付款網址。')}</Text>
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: keyboardVisible ? 6 : Math.max(insets.bottom, 12), borderTopWidth: 0.5, borderTopColor: color.line, backgroundColor: color.surface }}>
        {keyboardVisible ? <TextAction title={tr('完成輸入')} onPress={Keyboard.dismiss} /> : <ActionButton title={tr('儲存收款資料')} busy={busy} onPress={save} />}
      </View>
    </KeyboardAvoidingView>
  </View></>;
}
