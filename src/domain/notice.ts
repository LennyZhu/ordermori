import { itemLabel } from './variant.ts';
import { currencyContext, paymentSupportsCurrency } from './currencyOrder.ts';
import { isNoticeLocale, noticeCopy, noticeShippingText } from './noticeCopy.ts';
import type { NoticeLocale } from './noticeCopy.ts';
import { DomainError, countChars, canSetNoticePreferences, financialProtectionMessage } from './model.ts';
import type { FinancialState, Order, OrderDetail } from './model.ts';
import { hasOptionalPayee, paymentIssues, paymentStatus, snapshotOf } from './payment.ts';
import type { PaymentAsset, PaymentChoice, PaymentSnapshot } from './payment.ts';
import type { StoredOrderDetail } from '../data/paymentLinkData.ts';
import type { PaymentLinkSnapshotV2 } from './paymentLink.ts';
import { paymentLinkBindingSource } from './paymentLink.ts';
import { validatePaymentUrl, validateCurrentPaymentUrl } from './paymentLinkUrl.ts';
import type { CurrencyPrecision } from './staged/currency.ts';
import { formatMoney, moneyFromMinor } from './staged/money.ts';
export { NOTICE_LOCALES, noticeLocaleName } from './noticeCopy.ts';
export type { NoticeLocale } from './noticeCopy.ts';

export const NOTICE_TEMPLATES = ['editorial', 'soft'] as const;
export type NoticeTemplate = typeof NOTICE_TEMPLATES[number];
export const templateName: Record<NoticeTemplate, string> = { editorial: '黑白極簡', soft: '韓系柔和' };
export interface NoticePreferences { template: NoticeTemplate; includeNote: boolean; noteSnapshot: string; locale: NoticeLocale; revision: number; removeBranding?: boolean }
export const defaultNoticePreferences = (): NoticePreferences => ({ template: 'editorial', includeNote: false, noteSnapshot: '', locale: 'zh-HK', revision: 0 });
export interface NoticeContext { detail: StoredOrderDetail; payment: PaymentChoice | null; preferences: NoticePreferences; canRemoveBranding?: boolean }
interface LegacyNoticeContext extends NoticeContext { detail: OrderDetail }
export interface NoticeDocumentV1 {
  version: 1; orderId: string; shopId: string; orderRevision: number; preferencesRevision: number;
  template: NoticeTemplate; locale: NoticeLocale; number: string; createdAt: string; shopName: string; shopDescription: string; buyer: string;
  items: { id: string; position: number; name: string; quantity: number; unitCents: number; lineCents: number }[];
  subtotalCents: number; discountCents: number; shippingCents: number; totalCents: number; prepaidCents?: number;
  shipping: Order['shipping_method']; shippingText: string; customerNote: string;
  payment: NonNullable<OrderDetail['payment']>; qr: PaymentAsset | null;
  // Branding participates in the source identity. Runtime verified rights,
  // never a stored preference alone, may remove it from new documents.
  branding: '' | 'Made with OrderMori';
}
export interface NoticeDocumentV2 extends Omit<NoticeDocumentV1, 'version' | 'payment' | 'qr'> {
  version: 2; requestId: string; currency: 'HKD'; minorUnitDigits: 2; payment: PaymentLinkSnapshotV2; qr: null;
}
type NoticeCurrencyV3 = Exclude<CurrencyPrecision, { currency: 'HKD' }>;
type NoticeBankV3 = PaymentSnapshot & { kind: 'bank'; qrAssetId: null };
// The shared amount fields retain their historical names. In V3 every value
// is an integer in the document currency's declared minor unit.
export type NoticeDocumentV3 = Omit<NoticeDocumentV2, 'version' | 'currency' | 'minorUnitDigits' | 'payment'> &
  NoticeCurrencyV3 & { version: 3; payment: NoticeBankV3 | PaymentLinkSnapshotV2 };
export type NoticeDocument = NoticeDocumentV1 | NoticeDocumentV2 | NoticeDocumentV3;
export type LinkNoticeDocument = NoticeDocumentV2 | (NoticeDocumentV3 & { payment: PaymentLinkSnapshotV2 });
export function isLinkNotice(document: NoticeDocument): document is LinkNoticeDocument {
  return document.payment.kind === 'payment_link';
}
export interface NoticeFileRecord {
  id: string; orderId: string; shopId: string; orderRevision: number; preferencesRevision: number;
  template: NoticeTemplate; locale?: NoticeLocale; branding?: '' | 'Made with OrderMori'; relativePath: string; width: number; height: number; bytes: number; sha256: string; dataHash: string; createdAt: string;
}
export function noticeStateReason(order: Order, protection?: FinancialState): string | null {
  if (protection === 'inconsistent') return financialProtectionMessage;
  if (order.order_status !== 'active') return '已取消訂單不能產生新的付款通知。';
  if (order.payment_status !== 'unpaid') return '已付款或已退款訂單不能產生新的付款通知；已有檔案只供歷史查看。';
  if (order.fulfillment_status !== 'pending') return '已履約訂單不能再次產生付款請求。';
  return null;
}
export function noticeProblems(context: NoticeContext): string[] {
  const { detail, payment } = context; const problems: string[] = [];
  const { currency, minorUnitDigits } = currencyContext(detail.order);
  const state = noticeStateReason(detail.order, detail.financialState); if (state) problems.push(state);
  if (!detail.order.shop_name_snapshot.trim()) problems.push('訂單尚未保存店舖名稱快照，請明確補齊後再產生。');
  if (context.preferences.includeNote && context.preferences.noteSnapshot !== detail.order.note) problems.push('訂單備註已改變，請重新確認客戶可見備註，或取消包含備註。');
  if (detail.payment?.kind === 'payment_link') {
    const p = detail.payment, proof = p.confirmation, o = detail.order;
    try {
      // The legacy binding validates shared identity, names and amount. Store
      // also verifies the actual persisted currency and raw-URL digest.
      paymentLinkBindingSource({ ...p, requestId: o.creation_request_id, totalMinor: o.total_cents-(o.prepaid_minor??0), currency: 'HKD', minorUnitDigits: 2 });
      if (p.version !== 2 || p.shopId !== o.shop_id || p.qrAssetId !== null || !p.confirmed || !Number.isFinite(Date.parse(p.confirmedAt ?? '')) ||
        !proof || proof.version !== 1 || proof.requestId !== o.creation_request_id || proof.totalMinor !== o.total_cents-(o.prepaid_minor??0) || proof.currency !== currency || proof.minorUnitDigits !== minorUnitDigits || !/^[a-f0-9]{64}$/.test(proof.sourceHash)) throw new Error();
    } catch { problems.push('付款連結尚未完成有效的本單確認，請修改訂單並重新核對。'); }
    try { validateCurrentPaymentUrl(p.paymentUrl); }
    catch (cause) {
      if (cause instanceof DomainError && cause.code === 'url_domain') problems.push('此付款連結不符合目前的網域格式要求。');
    }
  } else if (!detail.payment || !payment) problems.push('此訂單沒有收款快照，請修改訂單並明確選擇已確認的收款方式。');
  else if (paymentStatus(payment.snapshot.kind, payment.snapshot, payment.qrState) !== 'ready') {
    problems.push(...paymentIssues(payment.snapshot.kind, payment.snapshot, payment.qrState));
  }
  if (payment?.snapshot.confirmed && !Number.isFinite(Date.parse(payment.snapshot.confirmedAt ?? ''))) problems.push('收款快照缺少有效的商家確認紀錄，請明確重新選擇並儲存。');
  if (!paymentSupportsCurrency(detail.payment?.kind, currency)) problems.push('收款快照不一致，請重新開啟。');
  return problems;
}
export function buildNotice(context: NoticeContext): NoticeDocument {
  const precision = currencyContext(context.detail.order);
  if (precision.currency !== 'HKD') return buildCurrencyNotice(context, precision);
  return isLegacyNoticeContext(context) ? buildLegacyNotice(context) : buildLinkNotice(context);
}
function isLegacyNoticeContext(context: NoticeContext): context is LegacyNoticeContext { return context.detail.payment?.kind !== 'payment_link'; }
function buildLegacyNotice(context: LegacyNoticeContext): NoticeDocumentV1 {
  const problems = noticeProblems(context); if (problems.length) throw new DomainError('notice', problems.join('\n'));
  const { detail, preferences, payment } = context; const o = detail.order;
  if (!payment || !detail.payment || payment.snapshot.shopId !== o.shop_id || JSON.stringify(snapshotOf(detail.payment)) !== JSON.stringify(snapshotOf(payment.snapshot))) throw new DomainError('notice', '收款快照不一致，請重新開啟。');
  if (!NOTICE_TEMPLATES.includes(preferences.template) || !isNoticeLocale(preferences.locale) || typeof preferences.includeNote !== 'boolean') throw new DomainError('notice', '付款通知設定不支援。');
  const items = [...detail.items].sort((a, b) => a.position - b.position);
  const cents = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!items.length || items.length > 20 || !o.buyer_identifier.trim() || !Number.isFinite(Date.parse(o.created_at)) ||
    items.some((i, n) => i.order_id !== o.id || i.shop_id !== o.shop_id || i.position !== n || !i.name_snapshot.trim() || countChars(i.name_snapshot) > 120 ||
      !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999 || !cents(i.unit_price_cents) || !cents(i.line_total_cents) || i.line_total_cents !== i.unit_price_cents * i.quantity) ||
    ![o.subtotal_cents, o.discount_cents, o.shipping_cents, o.total_cents].every(cents) || o.total_cents <= 0 || o.discount_cents > o.subtotal_cents ||
    items.reduce((sum, i) => sum + i.line_total_cents, 0) !== o.subtotal_cents || o.total_cents !== o.subtotal_cents - o.discount_cents + o.shipping_cents ||
    !['included', 'sf_collect', 'pickup', 'custom'].includes(o.shipping_method) || (o.shipping_method !== 'custom' && o.shipping_cents !== 0)) {
    throw new DomainError('notice', '已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。');
  }
  if (payment.snapshot.qrAssetId && (!payment.asset || payment.asset.id !== payment.snapshot.qrAssetId || payment.asset.shopId !== o.shop_id || payment.asset.kind !== payment.snapshot.kind || payment.qrState !== 'available')) throw new DomainError('notice', '原收款圖片不可用，不能換成店舖最新圖片。');
  return {
    version: 1, orderId: o.id, shopId: o.shop_id, orderRevision: o.revision, preferencesRevision: preferences.revision,
    template: preferences.template, locale: preferences.locale, number: o.order_number, createdAt: o.created_at,
    shopName: o.shop_name_snapshot, shopDescription: o.shop_description_snapshot, buyer: o.buyer_identifier,
    items: items.map((i) => ({ id: i.id, position: i.position, name: itemLabel(i.name_snapshot,i.variant_snapshot), quantity: i.quantity, unitCents: i.unit_price_cents, lineCents: i.line_total_cents })),
    subtotalCents: o.subtotal_cents, discountCents: o.discount_cents, shippingCents: o.shipping_cents, totalCents: o.total_cents, ...(o.prepaid_minor?{prepaidCents:o.prepaid_minor}:{}),
    shipping: o.shipping_method, shippingText: noticeShippingText(preferences.locale, o.shipping_method),
    customerNote: preferences.includeNote ? preferences.noteSnapshot : '', payment: snapshotOf(detail.payment), qr: payment.asset ? { ...payment.asset } : null, branding: preferences.removeBranding && context.canRemoveBranding ? '' : 'Made with OrderMori',
  };
}
// Pure document construction is not authorization. Every output must re-enter
// Store, which verifies V2 with trusted SHA-256 against actual persisted rows.
function buildLinkNotice(context: NoticeContext): NoticeDocumentV2 {
  const problems = noticeProblems(context); if (problems.length) throw new DomainError('notice', problems.join('\n'));
  const { detail, preferences } = context, o = detail.order, payment = detail.payment;
  if (payment?.kind !== 'payment_link') throw new DomainError('notice', '收款快照不一致，請重新開啟。');
  if (!NOTICE_TEMPLATES.includes(preferences.template) || !isNoticeLocale(preferences.locale) || typeof preferences.includeNote !== 'boolean') throw new DomainError('notice', '付款通知設定不支援。');
  const items = [...detail.items].sort((a, b) => a.position - b.position);
  const cents = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (!items.length || items.length > 20 || !o.buyer_identifier.trim() || !Number.isFinite(Date.parse(o.created_at)) ||
    items.some((i, n) => i.order_id !== o.id || i.shop_id !== o.shop_id || i.position !== n || !i.name_snapshot.trim() || countChars(i.name_snapshot) > 120 ||
      !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999 || !cents(i.unit_price_cents) || !cents(i.line_total_cents) || i.line_total_cents !== i.unit_price_cents * i.quantity) ||
    ![o.subtotal_cents, o.discount_cents, o.shipping_cents, o.total_cents].every(cents) || o.total_cents <= 0 || o.discount_cents > o.subtotal_cents ||
    items.reduce((sum, i) => sum + i.line_total_cents, 0) !== o.subtotal_cents || o.total_cents !== o.subtotal_cents - o.discount_cents + o.shipping_cents ||
    !['included', 'sf_collect', 'pickup', 'custom'].includes(o.shipping_method) || (o.shipping_method !== 'custom' && o.shipping_cents !== 0)) throw new DomainError('notice', '已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。');
  return {
    version: 2, orderId: o.id, shopId: o.shop_id, requestId: o.creation_request_id, orderRevision: o.revision, preferencesRevision: preferences.revision,
    currency: 'HKD', minorUnitDigits: 2, template: preferences.template, locale: preferences.locale, number: o.order_number, createdAt: o.created_at,
    shopName: o.shop_name_snapshot, shopDescription: o.shop_description_snapshot, buyer: o.buyer_identifier,
    items: items.map(i => ({ id: i.id, position: i.position, name: itemLabel(i.name_snapshot,i.variant_snapshot), quantity: i.quantity, unitCents: i.unit_price_cents, lineCents: i.line_total_cents })),
    subtotalCents: o.subtotal_cents, discountCents: o.discount_cents, shippingCents: o.shipping_cents, totalCents: o.total_cents, ...(o.prepaid_minor?{prepaidCents:o.prepaid_minor}:{}),
    shipping: o.shipping_method, shippingText: noticeShippingText(preferences.locale, o.shipping_method), customerNote: preferences.includeNote ? preferences.noteSnapshot : '',
    payment: { ...payment, confirmation: payment.confirmation && { ...payment.confirmation } }, qr: null,
    branding: preferences.removeBranding && context.canRemoveBranding ? '' : 'Made with OrderMori',
  };
}

function buildCurrencyNotice(context: NoticeContext, precision: NoticeCurrencyV3): NoticeDocumentV3 {
  const problems = noticeProblems(context);
  if (problems.length) throw new DomainError('notice', problems.join('\n'));
  const { detail, preferences, payment: choice } = context;
  const o = detail.order, snapshot = detail.payment;
  let payment: NoticeDocumentV3['payment'];
  if (snapshot?.kind === 'payment_link') {
    payment = { ...snapshot, confirmation: snapshot.confirmation && { ...snapshot.confirmation } };
  } else if (snapshot?.kind === 'bank' && snapshot.version === 1 && snapshot.shopId === o.shop_id && snapshot.qrAssetId === null &&
    typeof snapshot.methodId === 'string' && !!snapshot.methodId && snapshot.methodId.length <= 100 &&
    !/[\s\x00-\x1f\x7f-\x9f]/u.test(snapshot.methodId) && Number.isSafeInteger(snapshot.revision) && snapshot.revision > 0 &&
    choice && !choice.asset && choice.qrState === 'none' && JSON.stringify(snapshotOf(snapshot)) === JSON.stringify(snapshotOf(choice.snapshot))) {
    payment = { ...snapshotOf(snapshot), kind: 'bank', qrAssetId: null };
  } else throw new DomainError('notice', '收款快照不一致，請重新開啟。');
  if (!NOTICE_TEMPLATES.includes(preferences.template) || !isNoticeLocale(preferences.locale) || typeof preferences.includeNote !== 'boolean') throw new DomainError('notice', '付款通知設定不支援。');
  const positions = [...detail.items].sort((a, b) => a.position - b.position);
  if (!o.buyer_identifier.trim() || !Number.isFinite(Date.parse(o.created_at)) || positions.some(i => i.order_id !== o.id || i.shop_id !== o.shop_id)) {
    throw new DomainError('notice', '已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。');
  }
  const document: NoticeDocumentV3 = {
    version: 3, orderId: o.id, shopId: o.shop_id, requestId: o.creation_request_id, orderRevision: o.revision, preferencesRevision: preferences.revision,
    ...precision, template: preferences.template, locale: preferences.locale, number: o.order_number, createdAt: o.created_at,
    shopName: o.shop_name_snapshot, shopDescription: o.shop_description_snapshot, buyer: o.buyer_identifier,
    items: positions.map(i => ({ id: i.id, position: i.position, name: itemLabel(i.name_snapshot,i.variant_snapshot), quantity: i.quantity, unitCents: i.unit_price_cents, lineCents: i.line_total_cents })),
    subtotalCents: o.subtotal_cents, discountCents: o.discount_cents, shippingCents: o.shipping_cents, totalCents: o.total_cents, ...(o.prepaid_minor?{prepaidCents:o.prepaid_minor}:{}),
    shipping: o.shipping_method, shippingText: noticeShippingText(preferences.locale, o.shipping_method), customerNote: preferences.includeNote ? preferences.noteSnapshot : '',
    payment, qr: null, branding: preferences.removeBranding && context.canRemoveBranding ? '' : 'Made with OrderMori',
  };
  validateV3NoticeAmounts(document);
  return document;
}

export function validateV3NoticeAmounts(d: Pick<NoticeDocumentV3, 'items' | 'subtotalCents' | 'discountCents' | 'shippingCents' | 'totalCents' | 'prepaidCents' | 'shipping'>) {
  const minor = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if ((d.prepaidCents!==undefined && (!minor(d.prepaidCents)||!d.prepaidCents||d.prepaidCents>=d.totalCents)) || !Array.isArray(d.items) || !d.items.length || d.items.length > 20 ||
    d.items.some((i, n) => i.position !== n || typeof i.name !== 'string' || !i.name.trim() || countChars(i.name) > 120 ||
      !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 999 || !minor(i.unitCents) || !minor(i.lineCents) || i.lineCents !== i.unitCents * i.quantity) ||
    ![d.subtotalCents, d.discountCents, d.shippingCents, d.totalCents].every(minor) || d.totalCents <= 0 || d.discountCents > d.subtotalCents ||
    d.items.reduce((sum, i) => sum + i.lineCents, 0) !== d.subtotalCents || d.totalCents !== d.subtotalCents - d.discountCents + d.shippingCents ||
    !['included', 'sf_collect', 'pickup', 'custom'].includes(d.shipping) || (d.shipping !== 'custom' && d.shippingCents !== 0)) {
    throw new DomainError('notice', '已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。');
  }
}
// Missing locale is accepted only for pre-v8 in-memory file records. SQLite v8
// assigns zh-HK to every legacy file without changing its bytes or data hash.
export const noticeFileBranding = (file: Pick<NoticeFileRecord, 'branding'>) => file.branding ?? 'Made with OrderMori';
export const noticeFileLocale = (file: Pick<NoticeFileRecord,'locale'>): NoticeLocale => file.locale ?? 'zh-HK';
export function firstNoticeLocale(context: NoticeContext, files: readonly NoticeFileRecord[], appLocale: NoticeLocale): NoticeLocale {
  return context.preferences.revision === 0 && files.length === 0 && canSetNoticePreferences(context.detail.order, context.detail.financialState) && !noticeStateReason(context.detail.order, context.detail.financialState) ? appLocale : context.preferences.locale;
}
export function noticeSourceKey(document: NoticeDocument): string {
  if (document.version !== 3 || document.payment.kind !== 'payment_link') return JSON.stringify(document);
  // The verified confirmation digest commits to the original URL, including
  // its exact query and fragment. Persist only its public display host with
  // that proof so the V3 receipt can travel with the PNG.
  const { paymentUrl, ...bound } = document.payment;
  return JSON.stringify({ ...document, payment: { ...bound, displayHost: validateCurrentPaymentUrl(paymentUrl).displayHost } });
}
export function noticeMoney(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new DomainError('notice', '金額必須為非負整數分。');
  return `HK$ ${Math.floor(cents / 100).toLocaleString('en-US')}.${String(cents % 100).padStart(2, '0')}`;
}
export function noticeDate(iso: string): string {
  const date = new Date(Date.parse(iso) + 8 * 3600000);
  return `${date.getUTCFullYear()}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')} ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} HKT`;
}
// A confirmation can use the paper renderer but never the payment-file pipeline.
export type OrderConfirmation = Omit<NoticeDocumentV1,'version'|'payment'|'qr'|'customerNote'> &
  CurrencyPrecision & {version:3; payment:null; qr:null; paid:boolean};
export type PaperDocument = NoticeDocument | OrderConfirmation;

export function noticeTextBlocks(d: PaperDocument): Record<string, string> {
  const c = noticeCopy[d.locale];
  const money = (minor: number) => d.version === 3 ? formatMoney(moneyFromMinor(d.currency, minor)) : noticeMoney(minor);
  const blocks: Record<string, string> = {
    shop: d.shopName, title: c.title, number: d.locale === 'en' ? `Order no. ${d.number}` : d.number, date: noticeDate(d.createdAt),
    thanks: c.thanks, greeting: c.greeting, buyerLabel: c.buyerLabel, buyer: d.buyer,
    shippingLabel: c.shippingLabel, shipping: d.shippingText,
    itemLabel: c.itemLabel, quantityLabel: c.quantityLabel, unitLabel: c.unitLabel, lineLabel: c.lineLabel,
    subtotalLabel: c.subtotalLabel, subtotal: money(d.subtotalCents),
    totalLabel: d.version === 3 ? `${c.totalLabel} · ${d.currency}` : c.totalLabel, total: money(d.totalCents),
    paymentTitle: !d.payment ? '' : d.payment.kind === 'payment_link' ? c.linkTitle : ({ fps: c.fpsTitle, payme: c.paymeTitle, bank: c.bankTitle, alipayhk: c.alipayhkTitle, wechat_pay_hk: c.wechatPayHkTitle })[d.payment.kind],
    reminder: c.reminder,
    legal: c.legal, brand: d.branding,
  };
  if(d.prepaidCents) {
    const en=d.locale==='en';
    blocks.grossLabel=en?'Order total':'訂單總額';
    blocks.gross=money(d.totalCents);
    blocks.creditLabel=en?'Prepayment applied':'預付款抵扣';
    blocks.credit='− '+money(d.prepaidCents);
    blocks.totalLabel=(en?'Remaining due':'尚需支付')+(d.version===3?' · '+d.currency:'');
    blocks.total=money(d.totalCents-d.prepaidCents);
  }
  if (!d.branding) delete blocks.brand;
  if (d.shopDescription.trim()) blocks.description = d.shopDescription;
  if (d.discountCents > 0) { blocks.discountLabel = c.discountLabel; blocks.discount = `− ${money(d.discountCents)}`; }
  if (d.shipping === 'custom') { blocks.deliveryLabel = c.deliveryLabel; blocks.delivery = money(d.shippingCents); }
  for (const [n, item] of d.items.entries()) {
    blocks[`item-${n}-serial`] = String(n + 1).padStart(2, '0'); blocks[`item-${n}-name`] = item.name;
    blocks[`item-${n}-quantity`] = String(item.quantity); blocks[`item-${n}-unit`] = money(item.unitCents); blocks[`item-${n}-line`] = money(item.lineCents);
  }
  if (d.payment===null) {
    delete blocks.paymentTitle;
    const en=d.locale==='en';
    const title=en?'Order Summary':'訂單通知';
    blocks.shop=d.shopName.trim() || title;
    blocks.title=(d.shopName.trim()?title+' · ':'')+(d.paid?(en?'Paid':'已付款'):(en?'Unpaid':'未付款'));
    blocks.reminder=en?'Please check the items, variants and amounts.':'請核對商品、規格及金額。';
    blocks.legal=en?'For order review only. This is not a payment request or receipt.':'只供核對訂單，並非付款通知或收據。';
    if (!d.prepaidCents) blocks.totalLabel=(en?'Order total':'訂單總額')+' · '+d.currency;
    else if (d.paid) {
      if(d.prepaidCents<d.totalCents){
        blocks.receivedLabel=en?'Other payment received':'其他已收款項';
        blocks.received=money(d.totalCents-d.prepaidCents);
      }
      blocks.totalLabel=(en?'Remaining due':'尚需支付')+' · '+d.currency;
      blocks.total=money(0);
    }
    return blocks;
  }
  if (d.customerNote) { blocks.noteLabel = c.noteLabel; blocks.note = d.customerNote; }
  if (d.payment.kind === 'payment_link') {
    blocks.serviceLabel = c.linkService; blocks.service = d.payment.serviceName;
    blocks.domainLabel = c.linkDomain; blocks.domain = validatePaymentUrl(d.payment.paymentUrl).displayHost;
    blocks.linkInstruction = c.linkInstruction; blocks.linkCheck = c.linkCheck;
    if (d.payment.accountName.trim()) { blocks.payeeLabel = c.qrPayeeLabel; blocks.payee = d.payment.accountName; }
  } else if (d.payment.kind === 'fps' && d.payment.fpsValue) {
    blocks.paymentLabel = { id: c.fpsId, phone: c.fpsPhone, email: c.fpsEmail }[d.payment.fpsType]; blocks.paymentValue = d.payment.fpsValue;
  } else if (d.payment.kind === 'bank') {
    blocks.bankLabel = c.bankLabel; blocks.bank = d.payment.bankName; blocks.payeeLabel = c.payeeLabel; blocks.payee = d.payment.accountName; blocks.accountLabel = c.accountLabel; blocks.account = d.payment.accountNumber;
    if (d.version === 3) blocks.bankCheck = d.locale === 'en'
      ? 'Check that the account is suitable, and verify the amount and currency before transferring.'
      : '轉帳前請核對適用的銀行帳戶、金額及幣別。';
  } else if (hasOptionalPayee(d.payment.kind) && d.payment.accountName.trim()) {
    blocks.payeeLabel = c.qrPayeeLabel; blocks.payee = d.payment.accountName;
  }
  if (d.qr) { blocks.qrLabel = c.qrLabel; blocks.qrReminder = c.qrReminder; }
  return blocks;
}
