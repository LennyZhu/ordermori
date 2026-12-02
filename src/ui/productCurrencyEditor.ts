import type { CurrencyCode } from '../domain/staged/currency.ts';
import { getCurrencyDefinition } from '../domain/staged/currency.ts';
import { moneyFromMinor, moneyInputText } from '../domain/staged/money.ts';
import type { CatalogProduct, ProductInput } from '../domain/catalog.ts';
import { DomainError, errorMessage } from '../domain/model.ts';

export interface ProductCurrencyDraft {name:string;price:string;currency:CurrencyCode;fixed:boolean}
export function productCurrencyDraft(defaultCurrency:CurrencyCode, product?:CatalogProduct, initial?:ProductInput):ProductCurrencyDraft {
  if(product) {
    const {code}=getCurrencyDefinition(product.currency);
    return {name:product.name,price:moneyInputText(moneyFromMinor(code,product.unit_price_cents)),currency:code,fixed:true};
  }
  // The existing order-detail star passes an HKD snapshot, independent of shop defaults.
  return {name:initial?.name??'',price:initial?.price??'',currency:initial?'HKD':getCurrencyDefinition(defaultCurrency).code,fixed:!!initial};
}
export function productCurrencyDecision(draft:ProductCurrencyDraft,next:CurrencyCode):'unchanged'|'fixed'|'confirm'|'switch' {
  getCurrencyDefinition(next);
  if(next===draft.currency) return 'unchanged';
  if(draft.fixed) return 'fixed';
  return draft.price.length>0?'confirm':'switch';
}
export function applyProductCurrency(draft:ProductCurrencyDraft,expected:Pick<ProductCurrencyDraft,'currency'|'price'>,next:CurrencyCode,confirmed:boolean):ProductCurrencyDraft {
  if(!confirmed || draft.currency!==expected.currency || draft.price!==expected.price) return draft;
  const decision=productCurrencyDecision(draft,next);
  return decision==='switch'||decision==='confirm'?{...draft,currency:next,price:''}:draft;
}
export function legacyOrderCurrencyMessage(cause:unknown):string {
  return cause instanceof DomainError && cause.code==='currency_unavailable'
    ? '此開發階段尚未開放非 HKD 訂單編輯。請到「預設貨幣」選用 HKD 後新增訂單；已有 HKD 草稿及訂單不受影響。'
    : errorMessage(cause);
}
