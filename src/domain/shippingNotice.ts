import type { Order } from './model.ts';
import type { NoticeLocale } from './noticeCopy.ts';

export function canNotifyShipment(order:Order) {
  return order.order_status==='active' && order.payment_status==='paid' &&
    order.shipping_method!=='pickup' && order.fulfillment_status==='shipped' &&
    !!order.fulfilled_at && Number.isFinite(Date.parse(order.fulfilled_at));
}

// Only the fields shown in the customer preview may leave the app.
export interface ShippingNotice {
  shop:string;
  number:string;
  day:string;
  carrier:string;
  tracking:string;
  preferredLocale:NoticeLocale|null;
}

export function shippingMessage(notice:ShippingNotice,locale:NoticeLocale) {
  const en=locale==='en';
  return [
    notice.shop,
    en?'Your order has shipped!':'你的訂單已發貨！',
    '',
    (en?'Order no. ':'訂單編號：')+notice.number,
    (en?'Shipped on: ':'發貨日期：')+notice.day,
    ...(notice.carrier?[(en?'Carrier: ':'物流公司：')+notice.carrier]:[]),
    ...(notice.tracking?[(en?'Tracking number: ':'運單號碼：')+notice.tracking]:[]),
    '',
    en?'Thank you for your order!':'多謝惠顧！',
  ].join('\n').trim();
}
