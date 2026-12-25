import { currencyContext, captureCurrencyDraft } from '../domain/currencyOrder.ts';
import type { BackupData } from './data.ts';
import { failBackup } from './archive.ts';
import { isPaypalSource, PAYPAL_METHOD_ID, validatePaymentLinkMethod, validateCurrencyPaymentLinkSnapshot } from '../domain/paymentLink.ts';
import type { PaymentLinkMethod, PaymentLinkSha256 } from '../domain/paymentLink.ts';
import { validateLinkDraft } from '../data/paymentLinkData.ts';

export function hasPaymentLinks(data: BackupData) {
  return [...data.payment_methods, ...data.order_payment_snapshots].some(row => row.kind === 'payment_link') ||
    data.drafts.some(row => {const e=JSON.parse(String(row.payload));return e.version===2 || (e.version===3 && e.input?.payment?.kind==='payment_link');});
}
export async function validateBackupPaymentLinks(data: BackupData, sha256: PaymentLinkSha256) {
  try {
    const methods = new Map<string, PaymentLinkMethod>();
    for (const row of data.payment_methods.filter(row => row.kind === 'payment_link')) {
      const method = validatePaymentLinkMethod(JSON.parse(String(row.payload)));
      if (method.methodId === PAYPAL_METHOD_ID || method.methodId !== row.id || method.shopId !== row.shop_id || method.revision !== row.revision ||
        method.updatedAt !== row.updated_at || row.qr_asset_id !== null || methods.has(method.shopId)) throw Error();
      methods.set(method.shopId, method);
    }
    for (const row of data.shop_payment_defaults) {
      if (data.payment_methods.some(method => method.id === row.method_id && method.kind === 'payment_link')) throw Error();
    }
    for (const row of data.order_payment_snapshots.filter(row => row.kind === 'payment_link')) {
      const order = data.orders.find(order => order.id === row.order_id && order.shop_id === row.shop_id);
      if (!order || row.qr_asset_id !== null) throw Error();
      const snapshot = await validateCurrencyPaymentLinkSnapshot(JSON.parse(String(row.payload)), { shopId: String(order.shop_id),
        requestId: String(order.creation_request_id), totalMinor: Number(order.total_cents)+Number(data.order_credit_events.find(e=>e.order_id===order.id && e.kind==='apply')?.delta??0), ...currencyContext(order) }, sha256);
      if (isPaypalSource(snapshot)) continue;
      const method = methods.get(snapshot.shopId);
      if (!method || snapshot.methodId !== method.methodId || snapshot.revision > method.revision ||
        (snapshot.revision === method.revision && (snapshot.serviceName !== method.serviceName || snapshot.accountName !== method.accountName))) throw Error();
    }
    for (const row of data.drafts) {
      const envelope = JSON.parse(String(row.payload));
      if (envelope.version !== 2 && envelope.version !== 3) continue;
      if (envelope.version === 2 && (Object.keys(envelope).length !== 2 || !Object.hasOwn(envelope, 'input'))) throw Error();
      const shop = String(row.shop_id);
      const {payment} = envelope.version === 3 ? captureCurrencyDraft(envelope,shop).input : validateLinkDraft(envelope.input,shop);
      if (payment?.kind !== 'payment_link' || isPaypalSource(payment)) continue;
      const method = methods.get(shop);
      if (!method || method.methodId !== payment.methodId || method.revision < payment.revision) throw Error();
    }
  } catch {
    // Never expose parser/digest errors, payloads or URL-bearing context.
    failBackup('備份付款連結、確認綁定或來源不一致，未還原。');
  }
}
