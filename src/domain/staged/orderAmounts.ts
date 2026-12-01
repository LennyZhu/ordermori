import { SHIPPING } from '../model.ts';
import type { Shipping } from '../model.ts';
import { StagedMoneyError } from './errors.ts';
import type { CurrencyCode } from './currency.ts';
import { moneyFromMinor, validateMoney, addMoney, subtractMoney, multiplyMoney, compareMoney } from './money.ts';
import type { StagedMoney } from './money.ts';

// Numeric domain input, deliberately incompatible with the production string
// OrderInput. Buyer/name/note validation remains with that existing model.
export interface StagedOrderAmountInput {
  currency: CurrencyCode;
  items: readonly { id: string; unitPrice: StagedMoney; quantity: number }[];
  discount: StagedMoney; shipping: StagedMoney; shippingMethod: Shipping;
}
export function calculateOrderAmounts(input: StagedOrderAmountInput, mode: 'formal' | 'draft' = 'formal') {
  if (mode !== 'formal' && mode !== 'draft') throw new StagedMoneyError('money_order');
  const zero = moneyFromMinor(input.currency, 0);
  const inCurrency = (value: StagedMoney) => {
    const amount = validateMoney(value);
    compareMoney(zero, amount); // Reject a different currency even when zero.
    return amount;
  };
  if (input.items.length > 20 || (mode === 'formal' && input.items.length < 1)) throw new StagedMoneyError('money_order');
  if (new Set(input.items.map(item => item.id)).size !== input.items.length) throw new StagedMoneyError('money_order');
  let subtotal = zero;
  const items = input.items.map(item => {
    const unitPrice = inCurrency(item.unitPrice), lineTotal = multiplyMoney(unitPrice, item.quantity);
    subtotal = addMoney(subtotal, lineTotal);
    return Object.freeze({ id: item.id, quantity: item.quantity, unitPrice, lineTotal });
  });
  const discount = inCurrency(input.discount), shipping = inCurrency(input.shipping);
  if (!SHIPPING.includes(input.shippingMethod) || (input.shippingMethod !== 'custom' && shipping.minor !== 0)) throw new StagedMoneyError('money_shipping');
  if (compareMoney(discount, subtotal) > 0) throw new StagedMoneyError('money_discount');
  const total = addMoney(subtractMoney(subtotal, discount), shipping);
  if (mode === 'formal' && total.minor <= 0) throw new StagedMoneyError('money_total');
  return Object.freeze({ currency: zero.currency, minorUnitDigits: zero.minorUnitDigits, items: Object.freeze(items),
    subtotal, discount, shipping, total, shippingMethod: input.shippingMethod });
}
