import { readFileSync } from 'node:fs';
import { emptyPayment, snapshotOf } from '../../src/domain/payment.ts';

const original = JSON.parse(readFileSync(new URL('../fixtures/notice-legacy-zh.json', import.meta.url), 'utf8')).document;
// Stable synthetic context derived from the existing frozen V1 fixture. This
// helper never writes SQLite or treats document construction as authorization.
export function legacyNoticeContext(kind, template, locale, removeBranding) {
  const d = structuredClone(original), assetId = '11111111-1111-4111-8111-111111111111';
  const payment = snapshotOf({ ...emptyPayment(), kind, methodId: `golden-${kind}`, shopId: d.shopId, revision: 7,
    confirmed: true, confirmedAt: d.createdAt, qrAssetId: kind === 'bank' ? null : assetId,
    fpsType: 'id', fpsValue: kind === 'fps' ? '1234567' : '', bankName: kind === 'bank' ? 'Golden Bank' : '',
    accountName: 'Golden Payee', accountNumber: kind === 'bank' ? '12345678' : '' });
  const asset = kind === 'bank' ? null : { id: assetId, shopId: d.shopId, kind, relativePath: `payment-assets/${assetId}.png`, mime: 'image/png', bytes: 68, sha256: 'a'.repeat(64), width: 1, height: 1 };
  return { detail: { order: { id: d.orderId, shop_id: d.shopId, revision: d.orderRevision, order_number: d.number, created_at: d.createdAt,
    creation_request_id: 'golden-request', shop_name_snapshot: d.shopName, shop_description_snapshot: d.shopDescription, buyer_identifier: d.buyer,
    order_status: 'active', payment_status: 'unpaid', fulfillment_status: 'pending', financial_locked_at: null,
    subtotal_cents: d.subtotalCents, discount_cents: d.discountCents, shipping_cents: d.shippingCents, total_cents: d.totalCents, shipping_method: d.shipping, note: '' },
  items: d.items.map(i => ({ id: i.id, order_id: d.orderId, shop_id: d.shopId, position: i.position, name_snapshot: i.name,
    quantity: i.quantity, unit_price_cents: i.unitCents, line_total_cents: i.lineCents })), history: [], payment },
  payment: { snapshot: payment, asset, qrState: asset ? 'available' : 'none', status: 'ready' },
  preferences: { template, locale, revision: 3, includeNote: false, noteSnapshot: '', removeBranding }, canRemoveBranding: removeBranding };
}
