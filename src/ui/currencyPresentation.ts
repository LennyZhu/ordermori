import { tr } from '../i18n/index.ts';
import { getCurrencyDefinition } from '../domain/staged/currency.ts';
import type { CurrencyCode } from '../domain/staged/currency.ts';
import { formatMoney, moneyFromMinor } from '../domain/staged/money.ts';
import type { CatalogProduct } from '../domain/catalog.ts';

// Names are UI copy; codes, symbols and precision come from the single domain definition.
export function currencyName(code:CurrencyCode):string {
  switch(code) {
    case 'HKD':return tr('港幣');
    case 'CNY':return tr('人民幣');
    case 'TWD':return tr('新台幣');
    case 'JPY':return tr('日圓');
    case 'KRW':return tr('韓圜');
  }
}
export function currencyProductPrice(product:CatalogProduct):string {
  const {code}=getCurrencyDefinition(product.currency);
  return `${code} · ${formatMoney(moneyFromMinor(code,product.unit_price_cents))}`;
}

export function orderMoney(minor:number,code:CurrencyCode,includeHkdCode=false):string {
  const amount=formatMoney(moneyFromMinor(code,minor));
  return code==='HKD'&&!includeHkdCode?amount:`${code} · ${amount}`;
}

// Use where the selected currency is already visible.
export function compactMoney(minor:number,code:CurrencyCode) {
  return formatMoney(moneyFromMinor(code,minor));
}
