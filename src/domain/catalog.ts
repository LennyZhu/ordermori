import { validVariant, variantError, variantFields } from './variant.ts';
import { DomainError, countChars, parseCents } from './model.ts';
import type { OrderInput } from './model.ts';
import { assertHkdRecord, assertLegacyCurrency, currencyError } from './currencyOrder.ts';
import { validateCurrencyPrecision } from './staged/currency.ts';
import type { CurrencyCode } from './staged/currency.ts';
import { moneyFromMinor, moneyInputText, parseMoney } from './staged/money.ts';

export interface CatalogProduct {
  variant?: string;
  currency?: import('./staged/currency.ts').CurrencyCode;
  id: string; shop_id: string; name: string; unit_price_cents: number;
  revision: number; created_at: string; updated_at: string;
}
export interface ProductInput { variant?: string; name: string; price: string }
export interface CurrencyProductInput extends ProductInput { version:1; currency:CurrencyCode; minorUnitDigits:0|2 }
export function normalizeCurrencyProduct(input:CurrencyProductInput) {
  const definition=validateCurrencyPrecision(input.currency,input.minorUnitDigits);
  if(input.version!==1) throw new DomainError('product_validation','商品資料無效，請重新選擇。');
  const name=typeof input.name==='string'?input.name.trim():'',fields:Record<string,string>={};
  if(!name || countChars(name)>120 || /[\x00-\x1f]/.test(name)) fields.name='請填寫 1 至 120 個字符的商品名稱，並移除換行。';
  const variant=input.variant===undefined?'':typeof input.variant==='string'?input.variant.trim():null;
  if(!validVariant(name,variant)) fields.variant=variantError;
  let cents=0;
  try {cents=parseMoney(input.price,definition.code).minor;} catch {
    fields.price=definition.minorUnitDigits===0?'請輸入非負整數單價，並保持在安全金額範圍內。':'請輸入非負單價，最多兩位小數，並保持在安全金額範圍內。';
  }
  if(Object.keys(fields).length) throw new DomainError('product_validation','請檢查商品名稱及單價。',fields);
  return {name,...variantFields(variant??''),cents,currency:definition.code};
}
export function validProductValues(name: unknown, cents: unknown): boolean {
  return typeof name === 'string' && name === name.trim() && countChars(name) >= 1 && countChars(name) <= 120 &&
    !/[\x00-\x1f]/.test(name) && Number.isSafeInteger(cents) && Number(cents) >= 0;
}
export function normalizeProduct(input: ProductInput) {
  const name = input.name.trim(); const fields: Record<string,string> = {};
  if (!name || countChars(name) > 120 || /[\x00-\x1f]/.test(name)) fields.name = '請填寫 1 至 120 個字符的商品名稱，並移除換行。';
  let cents = 0;
  try { cents = parseCents(input.price); } catch { fields.price = '請輸入非負單價，最多兩位小數，並保持在安全金額範圍內。'; }
  if (Object.keys(fields).length) throw new DomainError('product_validation','請檢查商品名稱及單價。',fields);
  return { name, cents };
}
export function productPriceInput(cents: number) {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new DomainError('product_validation','商品單價無效。');
  return `${Math.floor(cents/100)}.${String(cents%100).padStart(2,'0')}`;
}
function pristinePlaceholder(input: Pick<OrderInput,'items'>) {
  return input.items.length === 1 && !input.items[0].variant?.trim() && !input.items[0].name.trim() && !input.items[0].price.trim() && input.items[0].quantity === '1';
}
export function productSlots(input: Pick<OrderInput,'items'>) { return 20 - input.items.length + (pristinePlaceholder(input) ? 1 : 0); }
// Copy values, not a product ID or a live reference. Every selection gets a new
// row, including repeat selections. Existing user edits are never coalesced.
export function appendCatalogProduct(input: OrderInput, product: CatalogProduct, rowId: string): OrderInput {
  assertHkdRecord(product);
  assertLegacyCurrency(input);
  return appendProduct(input,product,rowId,()=>productPriceInput(product.unit_price_cents));
}
export function appendCurrencyCatalogProduct<T extends Pick<OrderInput,'items'>>(input:T,product:CatalogProduct,rowId:string,currency:CurrencyCode):T {
  if(product.currency!==currency) throw currencyError();
  return appendProduct(input,product,rowId,()=>moneyInputText(moneyFromMinor(currency,product.unit_price_cents)));
}
function appendProduct<T extends Pick<OrderInput,'items'>>(input:T,product:CatalogProduct,rowId:string,price:()=>string):T {
  if (!validProductValues(product.name,product.unit_price_cents)) throw new DomainError('product_validation','商品資料無效，請重新選擇。');
  if (productSlots(input) <= 0) throw new DomainError('validation','每張訂單最多 20 項商品。');
  if (!rowId || input.items.some(item => item.id === rowId)) throw new DomainError('validation','商品行標識重複，請重試。');
  return { ...input, items: [...(pristinePlaceholder(input) ? [] : input.items), { id:rowId,name:product.name,...variantFields(product.variant),price:price(),quantity:'1' }] };
}
