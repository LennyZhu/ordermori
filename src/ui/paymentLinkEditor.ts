import { PAYPAL_METHOD_ID, validatePaypalUrl } from '../domain/paymentLink.ts';
import type { CurrencyDraftEnvelope } from '../domain/currencyOrder.ts';
import { currencyOrderInput, evaluateCurrencyOrder } from '../domain/currencyOrder.ts';
import { getCurrencyDefinition } from '../domain/staged/currency.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { evaluate, toInput } from '../domain/model.ts';
import type { OrderInput } from '../domain/model.ts';
import type { LinkDraftInput, OrderWriteInput, StoredOrderDetail } from '../data/paymentLinkData.ts';
import type { PaymentLinkSnapshotV2, StagedPaymentSnapshot } from '../domain/paymentLink.ts';
import { samePaymentLinkSelection } from '../data/paymentLinkData.ts';
import { validateCurrentPaymentUrl } from '../domain/paymentLinkUrl.ts';

export function validateEditorPaymentLink(input: OrderWriteInput, stored: StagedPaymentSnapshot | null = null) {
  const payment = input.payment;
  if (payment?.kind === 'payment_link' && payment.paymentUrl && !samePaymentLinkSelection(payment, stored)) {
    if(payment.methodId===PAYPAL_METHOD_ID) validatePaypalUrl(payment.paymentUrl);
    else validateCurrentPaymentUrl(payment.paymentUrl);
  }
}

export function pendingLink(payment: PaymentLinkSnapshotV2): PaymentLinkSnapshotV2 {
  return { ...payment, confirmed: false, confirmedAt: null, confirmation: null };
}
export function editorFromDraft(input: CurrencyDraftEnvelope['input']): OrderWriteInput {
  const { payment, ...rest } = input;
  if (payment?.kind !== 'payment_link') return 'payment' in input ? { ...rest, payment } : rest;
  return { ...input, payment: { kind: payment.kind, version: 2, methodId: payment.methodId, shopId: payment.shopId,
    revision: payment.revision, serviceName: payment.serviceName, accountName: payment.accountName,
    paymentUrl: payment.paymentUrl, qrAssetId: null, confirmed: false, confirmedAt: null, confirmation: null } };
}
export function editorFromOrder(detail: StoredOrderDetail): OrderWriteInput {
  return { ...toInput({ ...detail, payment: detail.payment?.kind === 'payment_link' ? null : detail.payment }), payment: detail.payment };
}
export function draftFromEditor(input: OrderWriteInput): OrderInput | LinkDraftInput {
  const { payment, ...rest } = input;
  if (payment?.kind !== 'payment_link') return 'payment' in input ? { ...rest, payment } : rest;
  return { ...input, payment: { kind: payment.kind, draftVersion: 1, methodId: payment.methodId, shopId: payment.shopId,
    revision: payment.revision, serviceName: payment.serviceName, accountName: payment.accountName, paymentUrl: payment.paymentUrl } };
}
export function evaluateEditor(input: OrderWriteInput, strict = true, currency:CurrencyCode='HKD') {
  return currency==='HKD'?evaluate({...input,payment:undefined},strict):evaluateCurrencyOrder(currencyOrderInput({...input,payment:undefined},currency),strict);
}
// Memory-only identity. Never serialize this key or log it: it contains the raw URL.
export function paymentLinkEditorKey(input: OrderWriteInput, currency:CurrencyCode='HKD'): string | null {
  const p = input.payment;
  if (p?.kind !== 'payment_link') return null;
  let total: number | null = null;
  try { total = evaluateEditor(input, false, currency).total; } catch { /* Invalid amounts revoke review. */ }
  return JSON.stringify([p.methodId, p.shopId, p.revision, p.serviceName, p.accountName, p.paymentUrl, total, currency, getCurrencyDefinition(currency).minorUnitDigits]);
}
export function changeEditorPayment(previous: OrderWriteInput, next: OrderWriteInput, currency:CurrencyCode='HKD'): OrderWriteInput {
  return next.payment?.kind === 'payment_link' && paymentLinkEditorKey(previous,currency) !== paymentLinkEditorKey(next,currency)
    ? { ...next, payment: pendingLink(next.payment) } : next;
}
