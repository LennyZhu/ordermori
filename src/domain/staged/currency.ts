import { StagedMoneyError } from './errors.ts';

const DEFINITIONS = Object.freeze({
  HKD: Object.freeze({ code: 'HKD', symbol: 'HK$', minorUnitDigits: 2 } as const),
  CNY: Object.freeze({ code: 'CNY', symbol: 'CN¥', minorUnitDigits: 2 } as const),
  TWD: Object.freeze({ code: 'TWD', symbol: 'NT$', minorUnitDigits: 2 } as const),
  JPY: Object.freeze({ code: 'JPY', symbol: '¥', minorUnitDigits: 0 } as const),
  KRW: Object.freeze({ code: 'KRW', symbol: '₩', minorUnitDigits: 0 } as const),
});
export type CurrencyCode = keyof typeof DEFINITIONS;
export type CurrencyDefinition = typeof DEFINITIONS[CurrencyCode];
export type CurrencyPrecision = { [C in CurrencyCode]: Readonly<{
  currency: C; minorUnitDigits: typeof DEFINITIONS[C]['minorUnitDigits'];
}> }[CurrencyCode];
export const SUPPORTED_CURRENCIES = Object.freeze(['HKD', 'CNY', 'TWD', 'JPY', 'KRW'] as const);
export const DEFAULT_CURRENCY = 'HKD';

export function isSupportedCurrency(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && Object.hasOwn(DEFINITIONS, value);
}
export function getCurrencyDefinition(value: unknown): CurrencyDefinition {
  if (!isSupportedCurrency(value)) throw new StagedMoneyError('currency');
  return DEFINITIONS[value];
}
export function getMinorUnitDigits(value: unknown): 0 | 2 {
  return getCurrencyDefinition(value).minorUnitDigits;
}
export function validateCurrencyPrecision(currency: unknown, digits: unknown): CurrencyDefinition {
  const definition = getCurrencyDefinition(currency);
  if (digits !== definition.minorUnitDigits) throw new StagedMoneyError('currency_precision');
  return definition;
}
