import { AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { OrderStore } from './store';
import type { PaymentCopyKind } from '../domain/paymentMessage';
import { PaymentRequestCopier } from '../domain/paymentClipboard';
import { DomainError } from '../domain/model';
import { firstNoticeLocale } from '../domain/notice';
import type { NoticeLocale } from '../domain/notice';

const copier = new PaymentRequestCopier();
interface NativeClipboard {
  setStringAsync(text: string, options: Record<string, never>): Promise<boolean>;
}
export function loadNativeClipboardWriter(): (text: string) => Promise<boolean> {
  try {
    const clipboard = requireOptionalNativeModule<NativeClipboard>('ExpoClipboard');
    if (!clipboard || typeof clipboard.setStringAsync !== 'function') throw new Error();
    // SDK 58's public wrapper forwards text plus flattened options to this same
    // native method. Empty options preserve its default plain-text behavior.
    // Do not evaluate expo-clipboard's eager requireNativeModule entry point:
    // Metro can report that initialization error as fatal before a catch runs.
    return async text => clipboard.setStringAsync(text, {});
  } catch {
    throw new DomainError('clipboard_unavailable', '暫時無法使用系統剪貼簿，請稍後再試。');
  }
}
export function copyNativePaymentRequest(store: OrderStore, id: string, kind: PaymentCopyKind, active: () => boolean, initialLocale?: NoticeLocale) {
  const foreground = () => active() && AppState.currentState === 'active';
  return copier.run(store, id, kind, async () => {
    if (!foreground()) throw new DomainError('payment_copy', '請返回此頁後再複製付款資料。');
    const write = loadNativeClipboardWriter();
    // Match the existing first-notice language policy even when no PNG was
    // created. Once saved, the order's output language is independent of UI.
    if (kind === 'message' && initialLocale) {
      const [context, files] = await Promise.all([store.getNoticeContext(id), store.listNoticeFiles(id)]);
      const locale = firstNoticeLocale(context, files, initialLocale);
      if (!foreground()) throw new DomainError('payment_copy', '請返回此頁後再複製付款資料。');
      if (locale !== context.preferences.locale) await store.saveNoticePreferences(id, context.detail.order.revision, context.preferences.revision, { ...context.preferences, locale });
    }
    return write;
  }, foreground);
}
