import type { NoticeLocale } from '../domain/notice.ts';

// Six CJK characters at the existing 15pt button size, plus the existing
// horizontal padding/icon/gap. Stack rather than shrink or truncate labels.
export function stackPaymentCopyButtons(locale: NoticeLocale, availableWidth: number, fontScale: number): boolean {
  return locale === 'en' || fontScale > 1.2 || availableWidth < 2 * (32 + 18 + 8 + 90 * fontScale) + 10;
}
