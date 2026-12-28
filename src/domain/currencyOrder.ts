import { validVariant, variantError, variantFields } from './variant.ts';
import { DomainError, countChars, SHIPPING } from './model.ts';
import type { HomeData, Order } from './model.ts';
import type { OrderWriteInput, LinkDraftInput, StoredOrderDetail } from '../data/paymentLinkData.ts';
import { copyOrderWriteInput, validateLinkDraft } from '../data/paymentLinkData.ts';
import { normalizePayment } from './payment.ts';
import { getCurrencyDefinition, validateCurrencyPrecision } from './staged/currency.ts';
import type { CurrencyCode, CurrencyPrecision } from './staged/currency.ts';
import { moneyFromMinor, moneyInputText, parseMoney } from './staged/money.ts';
import { StagedMoneyError } from './staged/errors.ts';
import { calculateOrderAmounts } from './staged/orderAmounts.ts';

export const currencyError = () => new DomainError('currency_data', '幣種或金額資料不一致，未變更任何資料。');
export const currencyUnavailable = () => new DomainError('currency_unavailable', '此版本頁面暫未支援此幣種，請保留資料並稍後重試。');
export function currencyContext(value: { currency?: unknown; minor_unit_digits?: unknown }): CurrencyPrecision {
  const currency = value.currency === undefined ? 'HKD' : value.currency, minorUnitDigits = value.minor_unit_digits === undefined && currency === 'HKD' ? 2 : value.minor_unit_digits;
  try { const definition = validateCurrencyPrecision(currency, minorUnitDigits); return { currency: definition.code, minorUnitDigits: definition.minorUnitDigits } as CurrencyPrecision; }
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
export function paymentSupportsCurrency(kind: unknown, currency: CurrencyCode) {
  return kind == null || currency === 'HKD' || kind === 'bank' || kind === 'payment_link';
}
export function assertPaymentCurrency(kind: unknown, currency: CurrencyCode) {
  if (!paymentSupportsCurrency(kind,currency)) throw currencyError();
}
export interface CurrencyOrderInput {
  version: 3; currency: CurrencyCode; minorUnitDigits: 0 | 2; input: OrderWriteInput;
}
export interface CurrencyDraftEnvelope extends Omit<CurrencyOrderInput, 'input'> { customerId?: string; batch?: import('../data/batches.ts').BatchRef; input: OrderWriteInput | LinkDraftInput }
export interface CurrencyDraft extends CurrencyDraftEnvelope { requestId: string; shopId: string; editSeq: number }
export type CurrencyOrder = Order & { currency: CurrencyCode; minor_unit_digits: 0 | 2 };
export type CurrencyHomeData = Omit<HomeData,'orders'> & {orders:(CurrencyOrder & {batch_name?:string|null})[]};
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
    keys(item,['id','name','variant','price','quantity']);
    if (Object.hasOwn(item,'variant') && typeof item.variant!=='string') throw currencyError();
    if (![item.id,item.name,item.price,item.quantity].every(v=>typeof v==='string')) throw currencyError();
  }
  assertPaymentCurrency(input.payment?.kind, value.currency);
  return {version:3,currency:value.currency,minorUnitDigits:value.minorUnitDigits,input:copyOrderWriteInput(input)};
}
export function captureCurrencyDraft(value: CurrencyDraftEnvelope, shopId: string): CurrencyDraftEnvelope {
  // Draft link selections have raw URL text, never order consent or capabilities.
  keys(value,['version','currency','minorUnitDigits','input','customerId','batch']);
  const {customerId,batch,...source}=value;
  const copy: CurrencyDraftEnvelope = captureCurrencyInput(source as CurrencyOrderInput);
  if(batch!==undefined){
    keys(batch,['id','revision']);
    if(typeof batch.id!=='string'||!batch.id.trim()||batch.id.length>128||!Number.isSafeInteger(batch.revision)||batch.revision<1) throw currencyError();
    copy.batch={id:batch.id,revision:batch.revision};
  }
  if (customerId!==undefined) {
    if (typeof customerId!=='string' || !customerId.trim() || customerId.length>128) throw currencyError();
    copy.customerId=customerId;
  }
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
export function pristineCurrencyDraft(value: Pick<CurrencyDraftEnvelope,'input'>): boolean {
  const i=value.input;
  return !i.buyer.trim() && !i.note.trim() && i.items.length===1 && !i.items[0].variant?.trim() && !i.items[0].name.trim() && !i.items[0].price.trim() &&
    i.items[0].quantity==='1' && i.discount==='' && i.shipping==='included' && i.shippingFee==='0' && i.payment==null;
}
// Opening an editor may populate the shop default before any user input.
export function untouchedDraft({input,customerId,batch}:Pick<CurrencyDraftEnvelope,'input'|'customerId'|'batch'>,editSeq:number) {
  return editSeq===0 && !batch && !customerId && !input.paymentChosen && input.payment?.kind!=='payment_link' &&
    pristineCurrencyDraft({input:{...input,payment:null}});
}
export function evaluateCurrencyOrder(value: CurrencyOrderInput, strict = true) {
  const {input,currency}=captureCurrencyInput(value);
  const fields:Record<string,string>={};
  if (strict && !input.buyer.trim()) fields.buyer='請填寫 IG 用戶名、買家稱呼或客戶代號。';
  if (strict && countChars(input.buyer.trim())>120) fields.buyer='買家標識最多 120 個字符。';
  if (strict && !input.items.length) fields.items='每張訂單需有 1 至 20 項商品。';
  if (new Set(input.items.map(item=>item.id)).size!==input.items.length) fields.items='商品標識重複，請重新開啟草稿。';
  if (strict && countChars(input.note)>500) fields.note='訂單備註最多 500 個字符，請自行調整。';
  const amount=(text:string,key:string,optional=false)=>{
    try { return parseMoney(optional&&!text.trim()?'0':text,currency); }
    catch(error) {
      fields[key]=error instanceof StagedMoneyError && error.code==='money_range'
        ? '金額超出可安全計算的範圍。'
        : value.minorUnitDigits===0?'請輸入非負整數金額。':'請輸入非負金額，最多兩位小數。';
      return moneyFromMinor(currency,0);
    }
  };
  const items=input.items.map(item=>{
    const key=`item.${item.id}`;
    if(strict && !validVariant(item.name.trim(),item.variant?.trim() ?? '')) fields[key+'.variant']=variantError;
    if(strict && !item.name.trim()) fields[`${key}.name`]='請填寫商品名稱。';
    if(strict && countChars(item.name.trim())>120) fields[`${key}.name`]='商品名稱最多 120 個字符，請自行調整，不會自動截斷。';
    const unitPrice=amount(item.price,`${key}.price`);
    const quantity=/^\d+$/.test(item.quantity.trim())?Number(item.quantity):0;
    if(!Number.isInteger(quantity)||quantity<1||quantity>999) fields[`${key}.quantity`]='數量需為 1 至 999 的整數。';
    return {id:item.id,unitPrice,quantity};
  });
  const discount=amount(input.discount,'discount',true),shipping=amount(input.shippingFee,'shippingFee',true);
  if(Object.keys(fields).length) throw new DomainError('validation','請檢查並修正標示的欄位。',fields);
  try {
    const amounts=calculateOrderAmounts({currency,shippingMethod:input.shipping,discount,shipping,items},strict?'formal':'draft');
    return {buyer:input.buyer.trim(),note:input.note,shippingMethod:input.shipping,
      items:amounts.items.map((item,n)=>({name:input.items[n].name.trim(),...variantFields(input.items[n].variant?.trim()),quantity:item.quantity,price:item.unitPrice.minor,lineTotal:item.lineTotal.minor})),
      subtotal:amounts.subtotal.minor,discount:amounts.discount.minor,shipping:amounts.shipping.minor,total:amounts.total.minor};
  } catch(error) {
    if(error instanceof StagedMoneyError) {
      if(error.code==='money_shipping') fields.shippingFee='此配送方式的商家運費必須為 0。';
      else if(error.code==='money_discount') fields.discount='折扣不能超過商品小計，亦不能抵扣運費。';
      else if(error.code==='money_total') fields.total='正式訂單應付總額必須大於 0。';
      else fields.total='訂單總額超出安全範圍。';
      throw new DomainError('validation','請檢查並修正標示的欄位。',fields);
    }
    throw error;
  }
}
export function currencyOrderInput<T extends CurrencyDraftEnvelope['input']>(input:T,currency:CurrencyCode):Omit<CurrencyOrderInput,'input'> & {input:T} {
  return {version:3,currency,minorUnitDigits:getCurrencyDefinition(currency).minorUnitDigits,input};
}
export function currencyOrderToInput(detail:Pick<CurrencyOrderDetail,'order'|'items'|'payment'>):OrderWriteInput {
  const order=detail.order,{currency}=currencyContext(order);
  const decimal=(minor:number)=>moneyInputText(moneyFromMinor(currency,minor));
  return {buyer:order.buyer_identifier,shipping:order.shipping_method,shippingFee:decimal(order.shipping_cents),
    discount:decimal(order.discount_cents),note:order.note,payment:detail.payment,
    items:detail.items.map(line=>({id:line.id,name:line.name_snapshot,...variantFields(line.variant_snapshot),price:decimal(line.unit_price_cents),quantity:String(line.quantity)}))};
}
export function draftCurrencyChangeNeedsConfirmation(input:OrderWriteInput) {
  return Boolean(input.payment || input.items.some(item=>item.price.length>0) || input.discount.length>0 ||
    (input.shippingFee!=='' && (input.shipping==='custom' || input.shippingFee!=='0')));
}
export function resetDraftCurrency(input:OrderWriteInput,currency:CurrencyCode):CurrencyDraftEnvelope {
  return currencyOrderInput({...input,items:input.items.map(item=>({...item,price:''})),
    discount:'',shippingFee:input.shipping==='custom'?'':'0',payment:null,paymentChosen:false},currency);
}
export function supportedCurrency(value: unknown): CurrencyCode {
  try { return getCurrencyDefinition(value).code; } catch { throw currencyError(); }
}
