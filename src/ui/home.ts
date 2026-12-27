import type { CurrencyDraftEnvelope } from '../domain/currencyOrder.ts';

// Display-only: an automatically created blank draft is not unfinished work.
export function hasDraftInput(input: CurrencyDraftEnvelope['input'] | null): boolean {
  if (!input) return false;
  return Boolean(
    input.buyer.trim() || input.note.trim() || input.discount.trim() || input.paymentChosen || input.payment?.kind === 'payment_link' ||
    input.shipping !== 'included' ||
    (input.shippingFee.trim() && input.shippingFee.trim() !== '0') ||
    input.items.some((item) => item.name.trim() || item.variant?.trim() || item.price.trim() || item.quantity.trim() !== '1')
  );
}
