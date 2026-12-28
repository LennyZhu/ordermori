import type { ArrivalStatus } from '../data/orderManagement.ts';
import type { Order } from './model.ts';
import type { NoticeLocale } from './noticeCopy.ts';
import type { CurrencyCode } from './staged/currency.ts';
import { formatMoney, moneyFromMinor } from './staged/money.ts';

export function canNotifyArrival(order:Order,summary:{arrived:number;out_of_stock:number}){
  return order.order_status==='active' && order.fulfillment_status==='pending' && order.fulfilled_at===null &&
    (order.payment_status==='paid'||order.payment_status==='unpaid') && (summary.arrived>0||summary.out_of_stock>0);
}

// Only public item labels, quantities and the current order balance reach the preview.
export interface ArrivalNotice {
  shop:string;
  number:string;
  preferredLocale:NoticeLocale|null;
  currency:CurrencyCode;
  due:number|null;
  pickup:boolean;
  lines:{label:string;quantity:number;status:ArrivalStatus|null}[];
}

export function arrivalMessage(notice:ArrivalNotice,locale:NoticeLocale){
  const en=locale==='en';
  const all=notice.lines.every(line=>line.status==='arrived');
  const shortage=notice.lines.some(line=>line.status==='out_of_stock');
  const heading=all?(en?'All your items have arrived!':'你的商品已全部到貨！'):
    notice.lines.some(line=>line.status==='arrived')?(en?'Some of your items have arrived.':'你的商品已部分到貨。'):
    (en?'Order availability update':'商品供應情況更新');
  const text=[notice.shop,heading,(en?'Order no. ':'訂單編號：')+notice.number];
  const labels=en?{arrived:'Arrived',out_of_stock:'Out of stock',pending:'Awaiting arrival'}:
      {arrived:'已到貨',out_of_stock:'斷貨',pending:'未到貨'};
  for(const status of ['arrived','out_of_stock','pending'] as const){
    const group=notice.lines.filter(line=>line.status===status);
    if(!group.length)continue;
    text.push('',labels[status],...group.map(line=>'• '+line.label+' × '+line.quantity));
  }
  text.push('',notice.due===null?(en?'Paid in full':'已付款'):
    (en?'Order balance: ':'整單尚需支付：')+notice.currency+' · '+formatMoney(moneyFromMinor(notice.currency,notice.due)));
  if(shortage)text.push(en?'Please contact us to confirm how to handle unavailable items and the final amount.':'請聯絡我們確認斷貨安排及最終金額。');
  else if(all)text.push(notice.pickup?(en?'Please contact us to arrange pickup.':'請聯絡我們安排面交。'):
    (en?'Please contact us to arrange shipping.':'請聯絡我們安排寄送。'));
  text.push(en?'Thank you!':'多謝惠顧！');
  return text.join('\n').trim();
}
