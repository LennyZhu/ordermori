import { DomainError } from './model.ts';
import { noticeMoney } from './notice.ts';
import type { NoticeDocumentV2 } from './notice.ts';
import { validatePaymentUrl } from './paymentLinkUrl.ts';

export type PaymentCopyKind = 'message' | 'link';
export function buildPaymentMessage(document: NoticeDocumentV2): string {
  if (document.version !== 2 || document.currency !== 'HKD' || document.minorUnitDigits !== 2 || document.payment.kind !== 'payment_link') throw new DomainError('notice', '付款通知設定不支援。');
  const p = document.payment, english = document.locale === 'en';
  validatePaymentUrl(p.paymentUrl);
  return [document.shopName, english ? `Order no. ${document.number}` : `訂單編號：${document.number}`,
    english ? `Total due: HKD · ${noticeMoney(document.totalCents)}` : `應付金額：HKD · ${noticeMoney(document.totalCents)}`,
    english ? `Payment service: ${p.serviceName}` : `收款服務：${p.serviceName}`,
    ...(p.accountName.trim() ? [english ? `Payee: ${p.accountName}` : `收款人：${p.accountName}`] : []),
    p.paymentUrl, english ? 'Check the recipient, amount and currency before paying.' : '付款前請核對收款對象、金額及幣別。',
  ].join('\n');
}
