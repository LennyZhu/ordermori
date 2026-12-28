import { currencyContext } from './currencyOrder.ts';
import { DomainError, financialProtectionMessage } from './model.ts';
import type { FinancialState, Order, OrderItem } from './model.ts';
import { NOTICE_TEMPLATES, validateV3NoticeAmounts } from './notice.ts';
import type { NoticeLocale, NoticeTemplate, OrderConfirmation } from './notice.ts';
import { isNoticeLocale, noticeShippingText } from './noticeCopy.ts';
import { itemLabel, validVariant } from './variant.ts';

export type ConfirmationOptions = {template:NoticeTemplate;locale:NoticeLocale;removeBranding:boolean};

// Allow-list the customer-facing snapshot. Do not pass a payment context to the renderer.
export function buildConfirmation(o:Order, rows:OrderItem[], state:FinancialState,
  options:ConfirmationOptions, pro:boolean):OrderConfirmation {
  if(state==='inconsistent') throw new DomainError('locked',financialProtectionMessage);
  if(o.order_status!=='active' || !['paid','unpaid'].includes(o.payment_status) ||
    (o.payment_status==='unpaid' && o.fulfillment_status!=='pending'))
    throw new DomainError('state','此訂單目前不能製作訂單通知。');
  const {template,locale,removeBranding}=options;
  if(!NOTICE_TEMPLATES.includes(template)||!isNoticeLocale(locale)||typeof removeBranding!=='boolean')
    throw new DomainError('validation','此訂單目前不能製作訂單通知。');
  if(removeBranding && !pro) throw new DomainError('pro_required','請先透過 Apple 解鎖 Pro，才可移除新圖片的品牌署名。');
  const credit=o.prepaid_minor??0,paid=o.payment_status==='paid';
  if(!o.buyer_identifier.trim() || !Number.isFinite(Date.parse(o.created_at)) ||
    !Number.isSafeInteger(credit) || credit<0 || credit>o.total_cents || (!paid && credit===o.total_cents) ||
    rows.some(i=>i.shop_id!==o.shop_id || i.order_id!==o.id || !i.name_snapshot.trim() ||
      !validVariant(i.name_snapshot,i.variant_snapshot??'')) || new Set(rows.map(i=>i.id)).size!==rows.length)
    throw new DomainError('notice','已保存的商品或金額資料不一致，已停止輸出；不會重新計價或裁切內容。');
  const doc:OrderConfirmation={
    version:3,...currencyContext(o),orderId:o.id,shopId:o.shop_id,orderRevision:o.revision,preferencesRevision:0,
    number:o.order_number,createdAt:o.created_at,shopName:o.shop_name_snapshot,buyer:o.buyer_identifier,
    shopDescription:'',template,locale,paid,branding:removeBranding?'':'Made with OrderMori',
    shipping:o.shipping_method,shippingText:noticeShippingText(locale,o.shipping_method),
    items:rows.map(i=>({id:i.id,position:i.position,name:itemLabel(i.name_snapshot,i.variant_snapshot),
      quantity:i.quantity,unitCents:i.unit_price_cents,lineCents:i.line_total_cents})),
    subtotalCents:o.subtotal_cents,discountCents:o.discount_cents,shippingCents:o.shipping_cents,totalCents:o.total_cents,
    ...(credit?{prepaidCents:credit}:{}),payment:null,qr:null,
  };
  // Validate gross amounts separately. A fully prepaid order is valid here only.
  validateV3NoticeAmounts({...doc,prepaidCents:undefined});
  return doc;
}
