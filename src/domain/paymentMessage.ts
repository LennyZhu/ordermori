import { DomainError } from './model.ts';
import { noticeMoney } from './notice.ts';
import type { LinkNoticeDocument } from './notice.ts';
import { validatePaymentUrl } from './paymentLinkUrl.ts';
import { validateCurrencyPrecision } from './staged/currency.ts';
import { formatMoney, moneyFromMinor } from './staged/money.ts';

export type PaymentCopyKind = 'message' | 'link';
export function buildPaymentMessage(document: LinkNoticeDocument): string {
  if (document.payment.kind !== 'payment_link') throw new DomainError('notice', '付款通知設定不支援。');
  const p = document.payment, english = document.locale === 'en';
  validatePaymentUrl(p.paymentUrl);
  if (document.version === 3) {
    if (validateCurrencyPrecision(document.currency, document.minorUnitDigits).code === 'HKD') throw new DomainError('notice', '付款通知設定不支援。');
    const amount = formatMoney(moneyFromMinor(document.currency, document.totalCents), { currencyDisplay: 'code' });
    return [document.shopName, english ? `Order no. ${document.number}` : `訂單編號：${document.number}`,
      english ? `Total due: ${amount}` : `應付總額：${amount}`,
      english ? 'Payment method: Payment link' : '付款方式：付款連結',
      english ? `Payment service: ${p.serviceName}` : `收款服務：${p.serviceName}`,
      ...(p.accountName.trim() ? [english ? `Payee: ${p.accountName}` : `收款人：${p.accountName}`] : []),
      english ? 'Payment link:' : '付款連結：', p.paymentUrl,
      english ? 'Check the recipient, amount and currency before paying.' : '付款前請核對收款對象、金額及幣別。',
    ].join('\n');
  }
  if (document.version !== 2 || document.currency !== 'HKD' || document.minorUnitDigits !== 2) throw new DomainError('notice', '付款通知設定不支援。');
  return [document.shopName, english ? `Order no. ${document.number}` : `訂單編號：${document.number}`,
    english ? `Total due: HKD · ${noticeMoney(document.totalCents)}` : `應付金額：HKD · ${noticeMoney(document.totalCents)}`,
    english ? `Payment service: ${p.serviceName}` : `收款服務：${p.serviceName}`,
    ...(p.accountName.trim() ? [english ? `Payee: ${p.accountName}` : `收款人：${p.accountName}`] : []),
    p.paymentUrl, english ? 'Check the recipient, amount and currency before paying.' : '付款前請核對收款對象、金額及幣別。',
  ].join('\n');
}
