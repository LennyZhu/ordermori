// Internal B1A failure codes, deliberately separate from production DomainError
// and its user-facing/i18n contract. A future UI adapter must map these codes.
export type StagedMoneyErrorCode =
  | 'currency' | 'currency_precision' | 'money_range' | 'money_structure'
  | 'money_format' | 'money_currency' | 'money_quantity' | 'money_order'
  | 'money_shipping' | 'money_discount' | 'money_total'
  | 'payment_link_digest' | 'payment_link_structure';
export class StagedMoneyError extends Error {
  readonly code: StagedMoneyErrorCode;
  constructor(code: StagedMoneyErrorCode) {
    super(code);
    this.name = 'StagedMoneyError';
    this.code = code;
  }
}
