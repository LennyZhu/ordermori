import { strFromU8, strToU8 } from 'fflate';
import { DomainError } from './model.ts';
import type { Order } from './model.ts';
import { NOTICE_TEMPLATES, noticeFileBranding, noticeFileLocale, validateV3NoticeAmounts } from './notice.ts';
import type { NoticeDocumentV3, NoticeFileRecord } from './notice.ts';
import { isNoticeLocale, noticeShippingText } from './noticeCopy.ts';
import { pngCrc } from './noticePixels.ts';
import { paymentStatus, snapshotOf } from './payment.ts';
import { paymentLinkBindingSource } from './paymentLink.ts';
import type { PaymentLinkSha256, PaymentLinkSnapshotV2 } from './paymentLink.ts';
import { validateCurrentPaymentUrl } from './paymentLinkUrl.ts';
import { currencyContext } from './currencyOrder.ts';

// Private ancillary PNG chunk. The unsafe-to-copy flag tells editors to drop
// it when they change image data. The archived original includes it in SHA-256.
const CHUNK = 'orMS';
export const NOTICE_V3_RECEIPT_OFFSET = 33; // Immediately after signature and IHDR.
const MAX_BYTES = 64 * 1024;
const uint = (b: Uint8Array, offset = 0) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(offset);
const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const integer = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const timestamp = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const identity = (value: unknown) => typeof value === 'string' && !!value && value.length <= 100 && !/[\s\x00-\x1f\x7f-\x9f]/u.test(value);
const chunkName = (b: Uint8Array) => String.fromCharCode(...b.slice(4, 8));
export const hasNoticeV3Receipt = (prefix: Uint8Array) => chunkName(prefix.subarray(NOTICE_V3_RECEIPT_OFFSET, NOTICE_V3_RECEIPT_OFFSET + 8)) === CHUNK;
const reject = (): never => { throw new DomainError('notice', '多幣種付款通知檔案的來源校驗失敗。'); };

export function noticeV3ReceiptChunk(source: string): Uint8Array {
  const bytes = strToU8(source);
  if (!bytes.length || bytes.length > MAX_BYTES) reject();
  const chunk = new Uint8Array(bytes.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, bytes.length);
  chunk.set(strToU8(CHUNK), 4);
  chunk.set(bytes, 8);
  view.setUint32(bytes.length + 8, (pngCrc(chunk.subarray(4, -4)) ^ 0xffffffff) >>> 0);
  return chunk;
}

type ReceiptFile = Pick<NoticeFileRecord, 'orderId' | 'shopId' | 'orderRevision' | 'preferencesRevision' | 'template' | 'locale' | 'branding' | 'dataHash'>;
type ReceiptOrder = Pick<Order, 'id' | 'shop_id' | 'creation_request_id' | 'order_number' | 'created_at' | 'revision' | 'currency' | 'minor_unit_digits' | 'prepaid_minor'>;
type ReceiptLink = Omit<PaymentLinkSnapshotV2, 'paymentUrl'> & { displayHost: string };
type ReceiptSource = Omit<NoticeDocumentV3, 'payment'> & { payment: Exclude<NoticeDocumentV3['payment'], PaymentLinkSnapshotV2> | ReceiptLink };
export interface NoticeV3ReceiptRef { file: ReceiptFile; order: ReceiptOrder; preferencesRevision: number }
type Read = (offset: number, length: number) => Promise<Uint8Array>;

function keys(value: unknown, expected: string): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).sort().join(' ') === expected.split(' ').sort().join(' ');
}

export async function verifyNoticeV3Receipt(read: Read, size: number, ref: NoticeV3ReceiptRef, sha256: PaymentLinkSha256) {
  const start = NOTICE_V3_RECEIPT_OFFSET;
  const header = await read(start, 8);
  if (header.length !== 8 || chunkName(header) !== CHUNK) reject();
  const length = uint(header);
  if (!length || length > MAX_BYTES || start + length + 24 > size) reject();
  const checksum = await read(start + 8, length + 4);
  if (checksum.length !== length + 4) reject();
  const bytes = checksum.subarray(0, length);
  if (((pngCrc(bytes, pngCrc(header.subarray(4))) ^ 0xffffffff) >>> 0) !== uint(checksum, length)) reject();
  const source = strFromU8(bytes), canonicalBytes = strToU8(source);
  if (canonicalBytes.length !== bytes.length || !canonicalBytes.every((byte, i) => byte === bytes[i])) reject();

  // Duplicate private metadata, truncation or trailing bytes are ambiguous.
  // Skip image payloads using bounded headers. File SHA and decoder separately
  // verify the full bytes and dimensions.
  let offset = start + length + 12, idat = false, ended = false;
  for (let chunks = 0; chunks < 4096 && offset + 12 <= size; chunks++) {
    const entry = await read(offset, 8);
    if (entry.length !== 8) reject();
    const name = chunkName(entry), sizeOfChunk = uint(entry);
    offset += sizeOfChunk + 12;
    if (name === CHUNK || name === 'IHDR' || offset > size) reject();
    if (name === 'IDAT') idat = true;
    if (name === 'IEND') {
      ended = sizeOfChunk === 0 && offset === size;
      break;
    }
  }
  if (!ended || !idat) reject();
  try {
    validateSource(source, ref);
    if (!hash(ref.file.dataHash) || await sha256(source) !== ref.file.dataHash) reject();
  } catch { reject(); } // Do not surface a JSON decoder error or source text.
}

function validateSource(source: string, { file, order, preferencesRevision }: NoticeV3ReceiptRef) {
  const d = JSON.parse(source) as ReceiptSource;
  const { currency, minorUnitDigits } = currencyContext(order);
  if (!keys(d, 'version orderId shopId requestId orderRevision preferencesRevision currency minorUnitDigits template locale number createdAt shopName shopDescription buyer items subtotalCents discountCents shippingCents totalCents shipping shippingText customerNote payment qr branding'+(order.prepaid_minor?' prepaidCents':'')) || d.prepaidCents!==order.prepaid_minor ||
    source !== JSON.stringify(d) || d.version !== 3 || currency === 'HKD' || d.currency !== currency || d.minorUnitDigits !== minorUnitDigits ||
    !identity(d.orderId) || !identity(d.shopId) || !identity(d.requestId) || d.orderId !== order.id || d.orderId !== file.orderId ||
    d.shopId !== order.shop_id || d.shopId !== file.shopId || d.requestId !== order.creation_request_id ||
    d.number !== order.order_number || !timestamp(d.createdAt) || d.createdAt !== order.created_at ||
    !integer(d.orderRevision) || d.orderRevision < 1 || d.orderRevision > order.revision || d.orderRevision !== file.orderRevision ||
    !integer(d.preferencesRevision) || d.preferencesRevision > preferencesRevision || d.preferencesRevision !== file.preferencesRevision ||
    !NOTICE_TEMPLATES.includes(d.template) || d.template !== file.template || !isNoticeLocale(d.locale) || d.locale !== noticeFileLocale(file) ||
    !['', 'Made with OrderMori'].includes(d.branding) || d.branding !== noticeFileBranding(file) || d.qr !== null ||
    typeof d.shopName !== 'string' || !d.shopName.trim() || typeof d.shopDescription !== 'string' ||
    typeof d.buyer !== 'string' || !d.buyer.trim() || typeof d.customerNote !== 'string' ||
    d.shippingText !== noticeShippingText(d.locale, d.shipping)) reject();
  validateV3NoticeAmounts(d);
  if (d.items.some(item => !keys(item, 'id position name quantity unitCents lineCents') || !identity(item.id)) ||
    new Set(d.items.map(item => item.id)).size !== d.items.length) reject();
  const p = d.payment;
  if (!p || p.shopId !== d.shopId || !identity(p.methodId) || !integer(p.revision) || !p.revision ||
    p.confirmed !== true || !timestamp(p.confirmedAt) || p.qrAssetId !== null) reject();
  if (p.kind === 'bank') {
    if (!keys(p, 'version methodId shopId kind revision fpsType fpsValue bankName accountName accountNumber qrAssetId confirmed confirmedAt') ||
      p.version !== 1 || paymentStatus('bank', p, 'none') !== 'ready' ||
      JSON.stringify(snapshotOf(p)) !== JSON.stringify(p)) reject();
  } else if (p.kind === 'payment_link') {
    const { displayHost, confirmation } = p;
    if (!keys(p, 'kind version methodId shopId revision serviceName accountName qrAssetId confirmed confirmedAt confirmation displayHost') ||
      p.version !== 2 || typeof displayHost !== 'string' || !confirmation ||
      !keys(confirmation, 'version requestId totalMinor currency minorUnitDigits sourceHash') ||
      confirmation.version !== 1 || confirmation.requestId !== d.requestId || confirmation.currency !== d.currency ||
      confirmation.minorUnitDigits !== d.minorUnitDigits || confirmation.totalMinor !== d.totalCents-(d.prepaidCents??0) || !hash(confirmation.sourceHash)) reject();
    // Validate the public host and shared identity/name syntax. Only the
    // original Store gate can verify the URL preimage when the notice is made.
    const hostOnly = `https://${displayHost}`;
    if (validateCurrentPaymentUrl(hostOnly).displayHost !== displayHost) reject();
    paymentLinkBindingSource({ ...p, paymentUrl: hostOnly, requestId: d.requestId, totalMinor: d.totalCents-(d.prepaidCents??0), currency: 'HKD', minorUnitDigits: 2 });
  } else reject();
}
