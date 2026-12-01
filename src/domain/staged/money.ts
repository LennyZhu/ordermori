import { StagedMoneyError } from './errors.ts';
import { getCurrencyDefinition, validateCurrencyPrecision } from './currency.ts';
import type { CurrencyCode, CurrencyPrecision } from './currency.ts';

// Nonnegative obligations, prices, discounts and refunds. Discount/refund
// direction belongs to the operation, never to a negative stored amount.
export type StagedMoney = CurrencyPrecision & Readonly<{ minor: number }>;
export const MAX_MINOR = Number.MAX_SAFE_INTEGER;
function validMinor(value: unknown): asserts value is number {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new StagedMoneyError('money_range');
}
export function moneyFromMinor(currency: CurrencyCode, minor: number): StagedMoney {
  const definition = getCurrencyDefinition(currency);
  validMinor(minor);
  return Object.freeze({ currency: definition.code, minorUnitDigits: definition.minorUnitDigits, minor }) as StagedMoney;
}
export function validateMoney(value: unknown): StagedMoney {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new StagedMoneyError('money_structure');
  }
  const fields = value as Record<string, unknown>;
  if (Reflect.ownKeys(fields).length !== 3 || !['currency', 'minorUnitDigits', 'minor'].every(key => Object.hasOwn(fields, key)) ||
    Object.values(Object.getOwnPropertyDescriptors(fields)).some(d => !Object.hasOwn(d, 'value'))) {
    throw new StagedMoneyError('money_structure');
  }
  const definition = validateCurrencyPrecision(fields.currency, fields.minorUnitDigits);
  validMinor(fields.minor);
  return moneyFromMinor(definition.code, fields.minor);
}

// Concatenate decimal digits rather than multiply a floating major-unit value.
// No rounding, locale separators, exponent notation or decimal suffix for JPY/KRW.
export function parseMoney(text: string, currency: CurrencyCode): StagedMoney {
  const definition = getCurrencyDefinition(currency);
  if (typeof text !== 'string') throw new StagedMoneyError('money_format');
  const value = text.trim();
  const pattern = definition.minorUnitDigits === 2 ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/;
  if (!pattern.test(value)) throw new StagedMoneyError('money_format');
  const [whole, fraction = ''] = value.split('.');
  return moneyFromMinor(currency, Number(whole + fraction.padEnd(definition.minorUnitDigits, '0')));
}
export type MoneyInputState =
  | { state: 'empty' | 'incomplete'; text: string }
  | { state: 'invalid'; text: string; code: string }
  | { state: 'valid'; text: string; money: StagedMoney };
export function inspectMoneyInput(text: string, currency: CurrencyCode): MoneyInputState {
  const definition = getCurrencyDefinition(currency);
  if (typeof text !== 'string') throw new StagedMoneyError('money_format');
  const value = text.trim();
  if (!value) return { state: 'empty', text };
  if (definition.minorUnitDigits === 2 && /^\d*\.$/.test(value)) return { state: 'incomplete', text };
  try { return { state: 'valid', text, money: parseMoney(text, currency) }; }
  catch (error) {
    if (!(error instanceof StagedMoneyError)) throw error;
    return { state: 'invalid', text, code: error.code };
  }
}

function pair(left: StagedMoney, right: StagedMoney): [StagedMoney, StagedMoney] {
  const a = validateMoney(left), b = validateMoney(right);
  if (a.currency !== b.currency || a.minorUnitDigits !== b.minorUnitDigits) throw new StagedMoneyError('money_currency');
  return [a, b];
}
export function addMoney(left: StagedMoney, right: StagedMoney): StagedMoney {
  const [a, b] = pair(left, right);
  if (a.minor > MAX_MINOR - b.minor) throw new StagedMoneyError('money_range');
  return moneyFromMinor(a.currency, a.minor + b.minor);
}
export function subtractMoney(left: StagedMoney, right: StagedMoney): StagedMoney {
  const [a, b] = pair(left, right);
  if (b.minor > a.minor) throw new StagedMoneyError('money_range');
  return moneyFromMinor(a.currency, a.minor - b.minor);
}
export function compareMoney(left: StagedMoney, right: StagedMoney): -1 | 0 | 1 {
  const [a, b] = pair(left, right);
  return a.minor < b.minor ? -1 : a.minor > b.minor ? 1 : 0;
}
export function multiplyMoney(value: StagedMoney, quantity: number): StagedMoney {
  const amount = validateMoney(value);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) throw new StagedMoneyError('money_quantity');
  if (amount.minor > Math.floor(MAX_MINOR / quantity)) throw new StagedMoneyError('money_range');
  return moneyFromMinor(amount.currency, amount.minor * quantity);
}

// String-only decimal placement also preserves every digit at MAX_MINOR.
export function moneyInputText(value: StagedMoney): string {
  const amount = validateMoney(value), digits = amount.minorUnitDigits;
  const text = String(amount.minor).padStart(digits + 1, '0');
  return digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}
export function formatMoney(value: StagedMoney, options: { locale?: 'zh-HK' | 'en'; currencyDisplay?: 'symbol' | 'code' } = {}): string {
  const amount = validateMoney(value), { locale = 'zh-HK', currencyDisplay = 'symbol' } = options;
  if (!['zh-HK', 'en'].includes(locale) || !['symbol', 'code'].includes(currencyDisplay)) throw new StagedMoneyError('money_format');
  const [whole, fraction] = moneyInputText(amount).split('.');
  const number = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction === undefined ? '' : `.${fraction}`);
  return (currencyDisplay === 'code' ? `${amount.currency} ` : getCurrencyDefinition(amount.currency).symbol) + number;
}
