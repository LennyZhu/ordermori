import { DomainError, editable } from '../domain/model.ts';
import { noticeProblems, noticeStateReason } from '../domain/notice.ts';
import type { NoticeContext } from '../domain/notice.ts';
import { validateCurrentPaymentUrl } from '../domain/paymentLinkUrl.ts';

export interface NoticePreviewProblem {
  reason: string;
  action?: 'edit' | 'shopSnapshot' | 'note' | 'legacyPayment' | 'retry';
  guidance?: string;
}

const unavailable = '未能準備付款通知，請返回訂單查看。';
const invalidData = '本單付款資料未能通過一致性檢查。';

// Only called after buildNotice has refused the context. Presentation cannot
// authorize an output or reinterpret unreadable snapshots as editable data.
export function noticePreviewProblem(context: NoticeContext): NoticePreviewProblem {
  const { detail, preferences } = context;
  const { order, payment, financialState } = detail;
  const state = noticeStateReason(order, financialState);
  if (state) {
    if (financialState === 'inconsistent' || order.order_status !== 'active') return { reason: state };
    if (order.payment_status === 'paid') return { reason: '此訂單已付款，不能製作新的付款通知。' };
    if (order.payment_status === 'refunded') return { reason: '此訂單已退款，不能製作新的付款通知。' };
    return { reason: state };
  }
  const canEdit = editable(order, financialState);
  if (payment?.kind === 'payment_link') {
    const edit = (reason: string, guidance?: string): NoticePreviewProblem =>
      canEdit ? { reason, action: 'edit', guidance } : { reason };
    if (!payment.paymentUrl) return edit('本單尚未填寫付款連結。');
    try { validateCurrentPaymentUrl(payment.paymentUrl); }
    catch (cause) {
      return cause instanceof DomainError && cause.code === 'url_domain'
        ? edit('此付款連結不符合目前的網域格式要求。', '請修改本單付款連結，並重新核對付款資料。')
        : { reason: invalidData };
    }
    if (!payment.confirmed) {
      return edit('本單尚未完成付款資料核對。', '如曾修改付款資料或應付金額，請重新核對本單付款資料。');
    }
  }
  if (!order.shop_name_snapshot.trim()) {
    return { reason: '訂單尚未保存店舖名稱快照，請明確補齊後再產生。', action: canEdit ? 'shopSnapshot' : undefined };
  }
  if (preferences.includeNote && preferences.noteSnapshot !== order.note) {
    return { reason: '訂單備註已改變，請重新確認客戶可見備註，或取消包含備註。', action: canEdit ? 'note' : undefined };
  }
  if (payment?.kind === 'payment_link') return { reason: invalidData };
  const [reason] = noticeProblems(context);
  return reason ? { reason, action: canEdit ? 'legacyPayment' : undefined } : { reason: unavailable };
}

export function noticePreviewLoadProblem(cause: unknown): NoticePreviewProblem {
  if (cause instanceof DomainError) {
    if(cause.code==='notice_currency') return {reason:cause.message};
    if (cause.code === 'payment_link_structure' || cause.code === 'payment_link_data' || cause.code.startsWith('url_')) return { reason: invalidData };
    if (cause.code === 'conflict' || cause.code === 'payment_link_digest') return { reason: '暫時未能讀取付款通知資料。', action: 'retry' };
    if (!cause.code.startsWith('notice_settings-') && cause.code !== 'notice_file-list') return { reason: unavailable };
  }
  return { reason: '暫時未能讀取付款通知資料。', action: 'retry' };
}
