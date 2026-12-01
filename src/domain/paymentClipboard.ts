import { DomainError } from './model.ts';
import type { PaymentCopyKind } from './paymentMessage.ts';

export interface PaymentCopyStore {
  copyPaymentRequest(id: string, kind: PaymentCopyKind, write: (text: string) => Promise<boolean>, active: () => boolean): Promise<void>;
}
export class PaymentRequestCopier {
  private running = false;
  async run(store: PaymentCopyStore, id: string, kind: PaymentCopyKind, loadWriter: () => Promise<(text: string) => Promise<boolean>>, active: () => boolean) {
    if (this.running) throw new DomainError('payment_copy_busy', '複製操作正在進行，請稍候。');
    this.running = true;
    try {
      const write = await loadWriter();
      await store.copyPaymentRequest(id, kind, write, active);
      return kind === 'link' ? '付款連結已複製，請自行傳送給客人。' : '付款訊息已複製，請自行傳送給客人。';
    } catch (cause) {
      if (cause instanceof DomainError) throw cause;
      throw new DomainError('payment_copy', '未能複製付款資料，請重試。');
    } finally { this.running = false; }
  }
}
