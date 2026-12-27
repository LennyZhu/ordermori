import { DomainError } from '../domain/model.ts';
import type { Draft, OrderDetail, OrderInput } from '../domain/model.ts';
import type { PaymentLinkMethod, PaymentLinkSnapshotV2, PaymentLinkSha256, StagedPaymentSnapshot } from '../domain/paymentLink.ts';
import { validatePaymentLinkMethod, paymentLinkSnapshotOfMethod } from '../domain/paymentLink.ts';
import { validatePaymentLinkDraft } from '../domain/paymentLinkUrl.ts';

export interface PaymentLinkRuntime { sha256: PaymentLinkSha256; nonce(): string; nowMs(): number }
export const unavailablePaymentLinkRuntime: PaymentLinkRuntime = {
  sha256: async () => { throw linkError(); }, nonce: () => { throw linkError(); }, nowMs: () => performance.now(),
};
export function linkError() { return new DomainError('payment_link_data', '付款連結資料或確認會話無效，請重新核對。'); }
export type OrderWriteInput = Omit<OrderInput, 'payment'> & { payment?: StagedPaymentSnapshot | null };
export type StoredOrderDetail = Omit<OrderDetail, 'payment'> & { payment: StagedPaymentSnapshot | null };
export type LinkDraftSelection = Pick<PaymentLinkSnapshotV2, 'kind' | 'methodId' | 'shopId' | 'revision' | 'serviceName' | 'accountName' | 'paymentUrl'> & { draftVersion: 1 };
export type LinkDraftInput = Omit<OrderInput, 'payment'> & { payment: LinkDraftSelection };
export type DataDraft = Omit<Draft, 'input'> & { input: OrderInput | LinkDraftInput };
export type LinkReviewTarget = { requestId: string } | { orderId: string; revision: number };
export interface LinkCommitOptions { paymentLinkConfirmationToken?: string; expectedDraftEditSeq?: number }
export function isLinkDraftInput(input: OrderInput | LinkDraftInput): input is LinkDraftInput { return input.payment?.kind === 'payment_link'; }

// Retaining a stored selection permits unrelated edits. It grants no new
// confirmation or output eligibility; those always use current product policy.
export function samePaymentLinkSelection(next: PaymentLinkSnapshotV2, stored: StagedPaymentSnapshot | null | undefined): boolean {
  return stored?.kind === 'payment_link' && next.methodId === stored.methodId && next.shopId === stored.shopId &&
    next.revision === stored.revision && next.serviceName === stored.serviceName && next.accountName === stored.accountName && next.paymentUrl === stored.paymentUrl;
}

export function copyOrderWriteInput(input: OrderWriteInput): OrderWriteInput {
  // Capture without moving malformed-input errors ahead of the transaction's
  // ownership/revision/financial guards (legacy callers may submit partial data).
  if (!input || typeof input !== 'object') return input;
  const payment = input.payment;
  return { ...input, items: Array.isArray(input.items) ? input.items.map(item => ({ ...item })) : input.items, payment: payment?.kind === 'payment_link'
    ? { ...payment, confirmation: payment.confirmation && { ...payment.confirmation } }
    : payment && { ...payment } };
}
export function validateLinkDraft(value: unknown, shopId: string): LinkDraftInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw linkError();
  const input = value as Record<string, unknown>;
  const allowed = ['buyer','items','shipping','shippingFee','discount','note','payment','paymentChosen'];
  if (Object.keys(input).some(key => !allowed.includes(key)) ||
    !['buyer','shipping','shippingFee','discount','note'].every(key => typeof input[key] === 'string') ||
    (input.paymentChosen !== undefined && typeof input.paymentChosen !== 'boolean') || !Array.isArray(input.items) || input.items.length > 20) throw linkError();
  const items = input.items.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw linkError();
    const fields = item as Record<string, unknown>;
    const { id, name, price, quantity } = fields;
    const hasVariant=Object.hasOwn(fields,'variant');
    if ((hasVariant && typeof fields.variant!=='string') || Object.keys(fields).length !== (hasVariant?5:4) || typeof id !== 'string' || typeof name !== 'string' || typeof price !== 'string' || typeof quantity !== 'string') throw linkError();
    return { id, name, price, quantity, ...(typeof fields.variant==='string'?{variant:fields.variant}:{}) };
  });
  const raw = input.payment;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw linkError();
  const p = raw as Record<string, unknown>;
  const keys = ['kind','draftVersion','methodId','shopId','revision','serviceName','accountName','paymentUrl'];
  if (Object.keys(p).length !== keys.length || keys.some(key => !Object.hasOwn(p, key)) || p.kind !== 'payment_link' || p.draftVersion !== 1 || p.shopId !== shopId) throw linkError();
  // Reuse A1's exact service and identity validation without inventing consent.
  const service = validatePaymentLinkMethod({ kind: p.kind, methodId: p.methodId, shopId: p.shopId, revision: p.revision,
    serviceName: p.serviceName, accountName: p.accountName, confirmed: false, confirmedAt: null, updatedAt: '2000-01-01T00:00:00.000Z' });
  const paymentUrl = validatePaymentLinkDraft(p.paymentUrl);
  const { buyer, shipping, shippingFee, discount, note, paymentChosen } = input;
  if (typeof buyer !== 'string' || typeof shipping !== 'string' || !['included','sf_collect','pickup','custom'].includes(shipping) ||
    typeof shippingFee !== 'string' || typeof discount !== 'string' || typeof note !== 'string') throw linkError();
  // The four-value narrowing is explicit; partial money and quantities stay raw.
  if (shipping !== 'included' && shipping !== 'sf_collect' && shipping !== 'pickup' && shipping !== 'custom') throw linkError();
  return { buyer, items, shipping, shippingFee, discount, note, ...(typeof paymentChosen === 'boolean' ? { paymentChosen } : {}),
    payment: { kind: 'payment_link', draftVersion: 1, methodId: service.methodId, shopId, revision: service.revision,
      serviceName: service.serviceName, accountName: service.accountName, paymentUrl } };
}
export function linkDraftSelection(method: PaymentLinkMethod, paymentUrl = ''): LinkDraftSelection {
  const snapshot = paymentLinkSnapshotOfMethod(method);
  return { kind: snapshot.kind, draftVersion: 1, methodId: snapshot.methodId, shopId: snapshot.shopId,
    revision: snapshot.revision, serviceName: snapshot.serviceName, accountName: snapshot.accountName, paymentUrl: validatePaymentLinkDraft(paymentUrl) };
}
