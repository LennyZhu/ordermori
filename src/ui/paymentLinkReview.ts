import type { CurrencyCode } from '../domain/staged/currency.ts';
import { currencyOrderInput } from '../domain/currencyOrder.ts';
import type { CurrencyOrderInput } from '../domain/currencyOrder.ts';
import type { LinkCommitOptions, LinkReviewTarget, OrderWriteInput } from '../data/paymentLinkData.ts';
import { copyOrderWriteInput } from '../data/paymentLinkData.ts';
import { paymentLinkEditorKey } from './paymentLinkEditor.ts';

export interface ReviewDetails {
  reviewId: string; serviceName: string; accountName: string; paymentUrl: string; displayHost: string;
  totalMinor: number; currency: CurrencyCode; minorUnitDigits?: 0 | 2; expiresAtMs: number;
}
interface ReviewPort {
  preparePaymentLinkReview(target: LinkReviewTarget, input: OrderWriteInput): Promise<ReviewDetails>;
  prepareCurrencyPaymentLinkReview?(target:LinkReviewTarget,input:CurrencyOrderInput,prepaid?:number):Promise<ReviewDetails>;
  confirmPaymentLinkReview(id: string): Promise<{ confirmationToken: string }>;
  cancelPaymentLinkReview(id: string): Promise<void>;
}
export type ReviewPhase = 'idle' | 'preparing' | 'review' | 'confirming' | 'confirmed' | 'changed' | 'expired' | 'error';
export interface ReviewState { phase: ReviewPhase; details: ReviewDetails | null }

// The credential lives only in this controller. Drafts/forms never receive it.
export class PaymentLinkReviewController {
  private state: ReviewState = { phase: 'idle', details: null };
  private listeners = new Set<() => void>();
  private epoch = 0;
  private key: string | null = null;
  private token: string | null = null;
  private port: ReviewPort;
  private now: () => number;
  constructor(port: ReviewPort, now = () => performance.now()) { this.port = port; this.now = now; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.state;
  private publish(phase: ReviewPhase, details: ReviewDetails | null = this.state.details) {
    this.state = { phase, details }; this.listeners.forEach(listener => listener());
  }
  private revoke(id: string) { void this.port.cancelPaymentLinkReview(id).catch(() => { /* Local invalidation already fails closed. */ }); }
  invalidate(phase: ReviewPhase = 'changed') {
    this.epoch++; this.token = null; this.key = null;
    if (this.state.details) this.revoke(this.state.details.reviewId);
    this.publish(phase, null);
  }
  tick() {
    if (this.state.details && this.now() >= this.state.details.expiresAtMs) this.invalidate('expired');
  }
  async prepare(target: LinkReviewTarget, input: OrderWriteInput, currency?:CurrencyCode, prepaid=0) {
    if (['preparing','confirming'].includes(this.state.phase)) return;
    this.invalidate('idle');
    const epoch = this.epoch; this.key = paymentLinkEditorKey(input,currency);
    this.publish('preparing');
    try {
      const captured=copyOrderWriteInput(input);
      const details = currency && this.port.prepareCurrencyPaymentLinkReview
        ? await this.port.prepareCurrencyPaymentLinkReview(target,currencyOrderInput(captured,currency),prepaid)
        : await this.port.preparePaymentLinkReview(target,captured);
      if(details.currency!==(currency??'HKD')) {this.revoke(details.reviewId);throw new Error('Review currency mismatch');}
      if (epoch !== this.epoch) { this.revoke(details.reviewId); return; }
      this.publish('review', details); this.tick();
    } catch { if (epoch === this.epoch) this.invalidate('error'); }
  }
  // Called only by the review modal's explicit confirmation button.
  async confirm(input: OrderWriteInput, currency?:CurrencyCode) {
    this.tick();
    if (this.state.phase !== 'review' || !this.state.details) return;
    if (this.key !== paymentLinkEditorKey(input,currency)) { this.invalidate(); return; }
    const epoch = this.epoch, details = this.state.details;
    this.publish('confirming');
    try {
      const result = await this.port.confirmPaymentLinkReview(details.reviewId);
      if (epoch !== this.epoch) { this.revoke(details.reviewId); return; }
      this.token = result.confirmationToken; this.publish('confirmed'); this.tick();
    } catch { if (epoch === this.epoch) this.invalidate('error'); }
  }
  commitOptions(input: OrderWriteInput, currency?:CurrencyCode): LinkCommitOptions {
    this.tick();
    if (this.key !== paymentLinkEditorKey(input,currency) && this.token) this.invalidate();
    return this.state.phase === 'confirmed' && this.token ? { paymentLinkConfirmationToken: this.token } : {};
  }
}
