import { variantFields } from '../domain/variant.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { getCurrencyDefinition } from '../domain/staged/currency.ts';
import { moneyFromMinor, moneyInputText } from '../domain/staged/money.ts';
import type { CatalogProduct, ProductInput } from '../domain/catalog.ts';

export interface ProductCurrencyDraft {variant?:string;name:string;price:string;currency:CurrencyCode;fixed:boolean}
export function productCurrencyDraft(defaultCurrency:CurrencyCode, product?:CatalogProduct, initial?:ProductInput):ProductCurrencyDraft {
  if(product) {
    const {code}=getCurrencyDefinition(product.currency);
    return {name:product.name,...variantFields(product.variant),price:moneyInputText(moneyFromMinor(code,product.unit_price_cents)),currency:code,fixed:true};
  }
  // The existing order-detail star passes an HKD snapshot, independent of shop defaults.
  return {name:initial?.name??'',...variantFields(initial?.variant),price:initial?.price??'',currency:initial?'HKD':getCurrencyDefinition(defaultCurrency).code,fixed:!!initial};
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
export interface OrderProductSeed {variant?:string;name:string;currency:CurrencyCode;unitMinor:number}
export function orderProductDraft(seed:OrderProductSeed):ProductCurrencyDraft {
  const {code}=getCurrencyDefinition(seed.currency);
  return {name:seed.name,...variantFields(seed.variant),price:moneyInputText(moneyFromMinor(code,seed.unitMinor)),currency:code,fixed:true};
}
