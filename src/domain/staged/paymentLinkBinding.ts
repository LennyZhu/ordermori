import { StagedMoneyError } from './errors.ts';
import { paymentLinkBindingSource } from '../paymentLink.ts';
import type { PaymentLinkBindingInput, PaymentLinkConfirmation, PaymentLinkSha256 } from '../paymentLink.ts';
import { validateCurrencyPrecision } from './currency.ts';
import type { CurrencyPrecision } from './currency.ts';

export type StagedPaymentLinkBindingInput = Omit<PaymentLinkBindingInput, 'currency' | 'minorUnitDigits'> & CurrencyPrecision;
export type StagedPaymentLinkConfirmation = Omit<PaymentLinkConfirmation, 'currency' | 'minorUnitDigits'> & CurrencyPrecision;

// B1A consistency evidence only; never a Store capability or output permission.
export function stagedPaymentLinkBindingSource(input: StagedPaymentLinkBindingInput): string {
  validateCurrencyPrecision(input.currency, input.minorUnitDigits);
  // Reuse all Module A identity/name/URL/positive-total validation without
  // widening its production HKD gate. The probe creates no consent or token.
  const legacy = paymentLinkBindingSource({ ...input, currency: 'HKD', minorUnitDigits: 2 });
  if (input.currency === 'HKD') return legacy;
  // Same versioned tuple and field order; currency and precision are retained.
  return JSON.stringify([1, input.shopId, input.requestId, input.methodId, input.revision,
    input.serviceName, input.accountName, input.paymentUrl, input.totalMinor, input.currency, input.minorUnitDigits]);
}
export async function buildStagedPaymentLinkConfirmation(input: StagedPaymentLinkBindingInput, sha256: PaymentLinkSha256): Promise<StagedPaymentLinkConfirmation> {
  // Capture before async hashing, as in Module A. Never log this URL-bearing source.
  const source = stagedPaymentLinkBindingSource(input);
  const { requestId, totalMinor, currency, minorUnitDigits } = input;
  let sourceHash: string;
  try { sourceHash = await sha256(source); }
  catch { throw new StagedMoneyError('payment_link_digest'); }
  if (typeof sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(sourceHash)) throw new StagedMoneyError('payment_link_structure');
  return Object.freeze({ version: 1, requestId, totalMinor, currency, minorUnitDigits, sourceHash }) as StagedPaymentLinkConfirmation;
}
export async function stagedPaymentLinkBindingMatches(value: unknown, input: StagedPaymentLinkBindingInput, sha256: PaymentLinkSha256): Promise<boolean> {
  try {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const keys = ['version', 'requestId', 'totalMinor', 'currency', 'minorUnitDigits', 'sourceHash'] as const;
    if (Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key)) ||
      Object.values(Object.getOwnPropertyDescriptors(value)).some(d => !Object.hasOwn(d, 'value'))) return false;
    const candidate = { ...value } as Record<string, unknown>;
    const expected = await buildStagedPaymentLinkConfirmation(input, sha256);
    return keys.every(key => candidate[key] === expected[key]);
  } catch { return false; }
}
