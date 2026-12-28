import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { useApp } from '../AppProvider';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { errorMessage } from '../domain/model';
import type { PaymentCopyKind } from '../domain/paymentMessage';
import type { NoticeFileRecord } from '../domain/notice';
import { isLinkNotice } from '../domain/notice';
import { copyNativePaymentRequest } from '../data/paymentClipboardNative';
import { NoticeFilesModal } from './NoticeFilesModal';
import { ActionButton, TextAction, e } from './editorial';
import { ErrorNotice } from './common';
import { color, tokens } from './theme';
import { stackPaymentCopyButtons } from './paymentRequestLayout';
import { noticePreviewLoadProblem } from './noticePreviewProblem';

export function PaymentRequestActions({ id, sourceRevision, createNotice = false, canEdit = false, confirmation }: { confirmation?: ReactNode; id: string; sourceRevision: string; createNotice?: boolean; canEdit?: boolean }) {
  const { locale } = useLanguage();
  const { width, fontScale } = useWindowDimensions(); const insets = useSafeAreaInsets();
  const stacked = stackPaymentCopyButtons(locale, width - insets.left - insets.right - tokens.page * 2, fontScale);
  const { store, version } = useApp(); const router = useRouter();
  const [refresh, setRefresh] = useState(0), [busy, setBusy] = useState<PaymentCopyKind | null>(null);
  const [feedback, setFeedback] = useState({ scope: '', message: '', error: '' });
  const [result, setResult] = useState<{ key: string; eligible: boolean; reason: string; retryReason?: string } | null>(null);
  const [files, setFiles] = useState<NoticeFileRecord[]>([]), [history, setHistory] = useState(false);
  const alive = useRef(true), focused = useRef(false), lock = useRef(false);
  const key = `${id}:${sourceRevision}:${version}:${refresh}`;
  const scope = `${id}:${sourceRevision}`;
  useEffect(() => {
    alive.current = true;
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') setRefresh(n => n + 1); });
    return () => { alive.current = false; subscription.remove(); };
  }, []);
  useFocusEffect(useCallback(() => { focused.current = true; setRefresh(n => n + 1); return () => { focused.current = false; }; }, []));
  useEffect(() => {
    let active = true;
    void store.getPaymentRequest(id).then(document => {
      if (active) setResult({ key, eligible: isLinkNotice(document), reason: '' });
    }).catch((cause: unknown) => {
      const problem = noticePreviewLoadProblem(cause);
      if (active) setResult({ key, eligible: false, reason: errorMessage(cause),
        retryReason: problem.action === 'retry' ? problem.reason : undefined });
    });
    void store.listNoticeFiles(id).then(value => { if (active) setFiles(value); }).catch(() => { if (active) setFiles([]); });
    return () => { active = false; };
  }, [store, id, key]);
  async function copy(kind: PaymentCopyKind) {
    if (lock.current || result?.key !== key || !result.eligible) return;
    lock.current = true; setBusy(kind); setFeedback({ scope, message: '', error: '' });
    try {
      const text = await copyNativePaymentRequest(store, id, kind, () => alive.current && focused.current, locale);
      if (alive.current && focused.current) setFeedback({ scope, message: text, error: '' });
    } catch (cause) { if (alive.current && focused.current) { setFeedback({ scope, message: '', error: errorMessage(cause) }); setRefresh(n => n + 1); } }
    finally { lock.current = false; if (alive.current) setBusy(null); }
  }
  const checking = result?.key !== key, eligible = !checking && result?.eligible;
  const paymentButton=createNotice && <ActionButton title={tr('付款通知')} icon="card-outline" secondary={!!confirmation}
    disabled={!!busy} onPress={() => router.push({ pathname: '/order/notice/[id]', params: { id } })} />;
  return <View style={{ gap: 8 }}>
    {!eligible && confirmation}
    {checking ? <Text style={e.caption}>{tr('正在核對付款請求資格…')}</Text> : eligible ? <>
      {confirmation ? <View style={{flexDirection:stacked?'column':'row',gap:10}}>
        <View style={{flex:stacked?undefined:1}}>{confirmation}</View>
        <View style={{flex:stacked?undefined:1}}>{paymentButton}</View>
      </View> : paymentButton}
      <View style={{ flexDirection: stacked || !createNotice ? 'column' : 'row', gap: 10, alignItems: 'stretch' }}>
        <View style={{ flex: stacked || !createNotice ? undefined : 1, minWidth: 0 }}><ActionButton title={tr('複製付款訊息')} icon="copy-outline" secondary busy={busy === 'message'} disabled={!!busy} onPress={() => { void copy('message'); }} /></View>
        {createNotice && <View style={{ flex: stacked ? undefined : 1, minWidth: 0 }}><ActionButton title={tr('複製付款連結')} icon="link-outline" secondary busy={busy === 'link'} disabled={!!busy} onPress={() => { void copy('link'); }} /></View>}
      </View>
      <Text style={e.caption}>{createNotice ? tr('請將付款訊息或連結傳送給客人。') : tr('圖片不包含完整付款連結，請另行傳送付款訊息給客人。')}</Text>
    </> : createNotice ? <>
      <Text style={e.caption}>{trMessage(result?.reason ?? '')}</Text>
      {createNotice && canEdit && <TextAction title={tr('完善資料')} icon="create-outline" onPress={() => router.push({ pathname: '/order/notice/[id]', params: { id } })} />}
      <TextAction title={tr('重試')} onPress={() => setRefresh(n => n + 1)} />
      {createNotice && files.length > 0 && <TextAction title={tr('歷史付款通知')} icon="folder-open-outline" onPress={() => setHistory(true)} />}
    </> : result?.retryReason ? <ErrorNotice message={trMessage(result.retryReason)} retry={() => setRefresh(n => n + 1)} /> : null}
    {busy && <Text accessibilityLiveRegion="polite" style={e.caption}>{tr('正在複製…')}</Text>}
    {feedback.scope === scope && !!feedback.message && <Text accessibilityLiveRegion="polite" style={[e.caption, { color: color.green }]}>{trMessage(feedback.message)}</Text>}
    {feedback.scope === scope && !!feedback.error && <Text accessibilityRole="alert" style={e.error}>{trMessage(feedback.error)}</Text>}
    {history && <NoticeFilesModal store={store} files={files} onClose={() => setHistory(false)} onRemoved={() => setRefresh(n => n + 1)} />}
  </View>;
}
