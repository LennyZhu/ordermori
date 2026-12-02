import { DomainError, countChars, SHIPPING } from './model.ts';
import type { Order } from './model.ts';
import type { OrderWriteInput, LinkDraftInput, StoredOrderDetail } from '../data/paymentLinkData.ts';
import { copyOrderWriteInput, validateLinkDraft } from '../data/paymentLinkData.ts';
import { normalizePayment } from './payment.ts';
import { getCurrencyDefinition, validateCurrencyPrecision } from './staged/currency.ts';
import type { CurrencyCode } from './staged/currency.ts';
import { parseMoney } from './staged/money.ts';
import { calculateOrderAmounts } from './staged/orderAmounts.ts';

export const currencyError = () => new DomainError('currency_data', '幣種或金額資料不一致，未變更任何資料。');
export const currencyUnavailable = () => new DomainError('currency_unavailable', '此版本頁面暫未支援此幣種，請保留資料並稍後重試。');
export function currencyContext(value: { currency?: unknown; minor_unit_digits?: unknown }) {
  const currency = value.currency === undefined ? 'HKD' : value.currency, minorUnitDigits = value.minor_unit_digits === undefined && currency === 'HKD' ? 2 : value.minor_unit_digits;
  try { const definition = validateCurrencyPrecision(currency, minorUnitDigits); return { currency: definition.code, minorUnitDigits: definition.minorUnitDigits }; }
  catch { throw currencyError(); }
}
export function assertHkdRecord(value: { currency?: unknown; minor_unit_digits?: unknown }) {
  if (currencyContext(value).currency !== 'HKD') throw currencyUnavailable();
}
export function assertLegacyCurrency(value: unknown) {
  if (!value || typeof value !== 'object') return;
  const v = value as Record<string, unknown>;
  if ((v.currency !== undefined && v.currency !== 'HKD') || (v.minorUnitDigits !== undefined && v.minorUnitDigits !== 2) ||
    (v.minor_unit_digits !== undefined && v.minor_unit_digits !== 2) || v.version === 3) throw currencyError();
}
export function assertPaymentCurrency(kind: unknown, currency: CurrencyCode) {
  if (kind != null && (currency !== 'HKD' && kind !== 'bank' && kind !== 'payment_link')) throw currencyError();
}
export interface CurrencyOrderInput {
  version: 3; currency: CurrencyCode; minorUnitDigits: 0 | 2; input: OrderWriteInput;
}
export interface CurrencyDraftEnvelope extends Omit<CurrencyOrderInput, 'input'> { input: OrderWriteInput | LinkDraftInput }
export interface CurrencyDraft extends CurrencyDraftEnvelope { requestId: string; shopId: string; editSeq: number }
export type CurrencyOrder = Order & { currency: CurrencyCode; minor_unit_digits: 0 | 2 };
export type CurrencyOrderDetail = Omit<StoredOrderDetail, 'order'> & { order: CurrencyOrder };
function keys(value: unknown, allowed: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value)) ||
    Reflect.ownKeys(value).some(k => typeof k !== 'string' || !allowed.includes(k)) ||
    Object.values(Object.getOwnPropertyDescriptors(value)).some(d => !Object.hasOwn(d,'value'))) throw currencyError();
}
export function captureCurrencyInput(value: CurrencyOrderInput): CurrencyOrderInput {
  keys(value, ['version','currency','minorUnitDigits','input']);
  if (value.version !== 3) throw currencyError();
  try { validateCurrencyPrecision(value.currency,value.minorUnitDigits); } catch { throw currencyError(); }
  const input = value.input;
  keys(input,['buyer','items','shipping','shippingFee','discount','note','payment','paymentChosen']);
  if (!['buyer','shipping','shippingFee','discount','note'].every(key => typeof input[key as keyof OrderWriteInput] === 'string') ||
    !SHIPPING.includes(input.shipping) || !Array.isArray(input.items) || input.items.length>20 || (input.paymentChosen!==undefined && typeof input.paymentChosen!=='boolean')) throw currencyError();
  for (const item of input.items) {
    keys(item,['id','name','price','quantity']);
    if (![item.id,item.name,item.price,item.quantity].every(v=>typeof v==='string')) throw currencyError();
  }
  assertPaymentCurrency(input.payment?.kind, value.currency);
  return {version:3,currency:value.currency,minorUnitDigits:value.minorUnitDigits,input:copyOrderWriteInput(input)};
}
export function captureCurrencyDraft(value: CurrencyDraftEnvelope, shopId: string): CurrencyDraftEnvelope {
  // Draft link selections have raw URL text, never order consent or capabilities.
  const copy = captureCurrencyInput(value as CurrencyOrderInput);
  if (value.input.payment?.kind==='payment_link') {
    return {...copy,input:validateLinkDraft(value.input,shopId)};
  }
  if (copy.input.payment) {
    const p=copy.input.payment;
    keys(p,['fpsType','fpsValue','bankName','accountName','accountNumber','qrAssetId','confirmed','version','methodId','shopId','kind','revision','confirmedAt']);
    if (p.kind==='payment_link' || p.version!==1 || p.shopId!==shopId || typeof p.methodId!=='string' || !p.methodId ||
      !Number.isSafeInteger(p.revision) || p.revision<1 || (p.confirmed && (typeof p.confirmedAt!=='string' || !Number.isFinite(Date.parse(p.confirmedAt))))) throw currencyError();
    normalizePayment(p.kind,p);
  }
  return copy;
}
export function pristineCurrencyDraft(value: CurrencyDraftEnvelope): boolean {
  const i=value.input;
  return !i.buyer.trim() && !i.note.trim() && i.items.length===1 && !i.items[0].name.trim() && !i.items[0].price.trim() &&
    i.items[0].quantity==='1' && i.discount==='' && i.shipping==='included' && i.shippingFee==='0' && i.payment==null;
}
export function evaluateCurrencyOrder(value: CurrencyOrderInput) {
  const {input,currency}=captureCurrencyInput(value), fields: Record<string,string>={};
  if (!input.buyer.trim() || countChars(input.buyer.trim())>120) fields.buyer='請填寫 IG 用戶名、買家稱呼或客戶代號。';
  for (const item of input.items) if (!item.name.trim() || countChars(item.name.trim())>120) fields[`item.${item.id}.name`]='請填寫商品名稱。';
  if(countChars(input.note)>500) fields.note='訂單備註最多 500 個字符，請自行調整。';
  if(Object.keys(fields).length) throw new DomainError('validation','請檢查並修正標示的欄位。',fields);
  try {
    const amounts=calculateOrderAmounts({currency,shippingMethod:input.shipping,discount:parseMoney(input.discount.trim()?input.discount:'0',currency),
      shipping:parseMoney(input.shippingFee.trim()?input.shippingFee:'0',currency),items:input.items.map(item=>({id:item.id,unitPrice:parseMoney(item.price,currency),
        quantity:/^\d+$/.test(item.quantity.trim())?Number(item.quantity):NaN}))});
    return {buyer:input.buyer.trim(),note:input.note,shippingMethod:input.shipping,
      items:amounts.items.map((item,n)=>({name:input.items[n].name.trim(),quantity:item.quantity,price:item.unitPrice.minor,lineTotal:item.lineTotal.minor})),
      subtotal:amounts.subtotal.minor,discount:amounts.discount.minor,shipping:amounts.shipping.minor,total:amounts.total.minor};
  } catch { throw currencyError(); }
}
export function supportedCurrency(value: unknown): CurrencyCode {
  try { return getCurrencyDefinition(value).code; } catch { throw currencyError(); }
}
