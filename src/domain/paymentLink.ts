import { validateCurrencyPrecision } from './staged/currency.ts';
import { DomainError, countChars } from './model.ts';
import type { PaymentKind, PaymentSnapshotV1 } from './payment.ts';
import { validatePaymentUrl } from './paymentLinkUrl.ts';

// Staged A1 types only. PAYMENT_KINDS/OrderInput/Store remain V1 until A2.
export type StagedPaymentKind = PaymentKind | 'payment_link';
export type StagedPaymentSnapshot = PaymentSnapshotV1 | PaymentLinkSnapshotV2;
export interface PaymentLinkMethod {
  kind: 'payment_link'; methodId: string; shopId: string; revision: number;
  serviceName: string; accountName: string; confirmed: boolean;
  confirmedAt: string | null; updatedAt: string;
}
// Explicit currency context for v13; A1 validation only accepts HKD/2.
export interface PaymentLinkOrderContext {
  requestId: string; totalMinor: number; currency: string; minorUnitDigits: number;
}
export interface PaymentLinkSnapshotContext extends PaymentLinkOrderContext { shopId: string }
export interface PaymentLinkConfirmation extends PaymentLinkOrderContext {
  version: 1; sourceHash: string;
}
export interface PaymentLinkSnapshotV2 {
  kind: 'payment_link'; version: 2; methodId: string; shopId: string; revision: number;
  serviceName: string; accountName: string; paymentUrl: string; qrAssetId: null;
  confirmed: boolean; confirmedAt: string | null; confirmation: PaymentLinkConfirmation | null;
}
export interface PaymentLinkBindingInput extends PaymentLinkOrderContext {
  shopId: string; methodId: string; revision: number;
  serviceName: string; accountName: string; paymentUrl: string;
}
// Trusted adapter must compute SHA-256 over the exact UTF-8 input. A2 can use
// the existing expo-crypto adapter; host tests use node:crypto, without native IO.
export type PaymentLinkSha256 = (source: string) => Promise<string>;
function invalid(): never { throw new DomainError('payment_link_structure', '付款連結資料結構不支援或不一致。'); }
function exact(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
    Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key)) ||
    Object.values(Object.getOwnPropertyDescriptors(value)).some(d => !Object.hasOwn(d, 'value'))) invalid();
}
function identity(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value || value.length > 100 || /[\s\x00-\x1f\x7f-\x9f]/u.test(value)) invalid();
}
function names(serviceName: unknown, accountName: unknown): asserts serviceName is string {
  for (const value of [serviceName, accountName]) if (typeof value !== 'string' || countChars(value) > 120 ||
    /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(value)) invalid();
  if (typeof serviceName !== 'string' || !serviceName.trim()) invalid();
}
const timestamp = (value: unknown): value is string => typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
function confirmationTime(confirmed: boolean, value: unknown): string | null {
  if (confirmed) { if (!timestamp(value)) invalid(); return value; }
  if (value !== null) invalid();
  return null;
}
const positiveInteger = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;
function context(value: PaymentLinkOrderContext, multi = false) {
  identity(value.requestId);
  if (!positiveInteger(value.totalMinor)) invalid();
  if (multi) { try { validateCurrencyPrecision(value.currency,value.minorUnitDigits); } catch { invalid(); } }
  else if (value.currency !== 'HKD' || value.minorUnitDigits !== 2) invalid();
}
function service(value: { shopId: unknown; methodId: unknown; revision: unknown; serviceName: unknown; accountName: unknown }) {
  identity(value.shopId); identity(value.methodId); names(value.serviceName, value.accountName);
  if (!positiveInteger(value.revision)) invalid();
}
const METHOD_KEYS = ['kind','methodId','shopId','revision','serviceName','accountName','confirmed','confirmedAt','updatedAt'] as const;
const SNAPSHOT_KEYS = ['kind','version','methodId','shopId','revision','serviceName','accountName','paymentUrl','qrAssetId','confirmed','confirmedAt','confirmation'] as const;
const CONFIRMATION_KEYS = ['version','requestId','totalMinor','currency','minorUnitDigits','sourceHash'] as const;

export function validatePaymentLinkMethod(value: unknown): PaymentLinkMethod {
  exact(value, METHOD_KEYS);
  const { kind, methodId, shopId, revision, serviceName, accountName, confirmed, confirmedAt, updatedAt } = value;
  identity(methodId); identity(shopId); names(serviceName, accountName);
  if (kind !== 'payment_link' || !positiveInteger(revision) || typeof accountName !== 'string' || typeof confirmed !== 'boolean' ||
    !timestamp(updatedAt)) invalid();
  return { kind, methodId, shopId, revision, serviceName, accountName, confirmed,
    confirmedAt: confirmationTime(confirmed, confirmedAt), updatedAt };
}

// Built-in order-level source. No saved shop URL, default or reusable consent.
export const PAYPAL_METHOD_ID = 'builtin:paypal:v1';
export function paypalSelection(shopId:string):PaymentLinkSnapshotV2 {
  identity(shopId);
  return {kind:'payment_link',version:2,methodId:PAYPAL_METHOD_ID,shopId,revision:1,
    serviceName:'PayPal',accountName:'',paymentUrl:'',qrAssetId:null,
    confirmed:false,confirmedAt:null,confirmation:null};
}
export function isPaypalSource(value:Pick<PaymentLinkSnapshotV2,'methodId'|'revision'|'serviceName'|'accountName'>) {
  if(value.methodId!==PAYPAL_METHOD_ID) return false;
  if(value.revision!==1 || value.serviceName!=='PayPal' || value.accountName!=='') invalid();
  return true;
}
export function validatePaypalUrl(url:string) {
  const parsed=validatePaymentUrl(url);
  if(parsed.port || !['paypal.com','www.paypal.com','paypal.me','www.paypal.me'].includes(parsed.hostname)
    || !/[^/]/.test(new URL(url).pathname)) {
    throw new DomainError('url_domain','請貼上 paypal.com 或 paypal.me 的完整 HTTPS 收款連結。');
  }
  return parsed;
}

// Selecting a service never copies a URL or converts shop consent into order consent.
export function paymentLinkSnapshotOfMethod(value: unknown): PaymentLinkSnapshotV2 {
  const method = validatePaymentLinkMethod(value);
  return { kind: 'payment_link', version: 2, methodId: method.methodId, shopId: method.shopId,
    revision: method.revision, serviceName: method.serviceName, accountName: method.accountName,
    paymentUrl: '', qrAssetId: null, confirmed: false, confirmedAt: null, confirmation: null };
}

export function paymentLinkBindingSource(input: PaymentLinkBindingInput): string {
  return bindingSource(input, false);
}
function bindingSource(input: PaymentLinkBindingInput, multi: boolean): string {
  context(input, multi); service(input); validatePaymentUrl(input.paymentUrl);
  // Fixed versioned tuple: never log/diagnose this string (it contains the URL).
  return JSON.stringify([1, input.shopId, input.requestId, input.methodId, input.revision,
    input.serviceName, input.accountName, input.paymentUrl, input.totalMinor, input.currency, input.minorUnitDigits]);
}
async function digest(source: string, sha256: PaymentLinkSha256) {
  let result: string;
  try { result = await sha256(source); }
  catch { throw new DomainError('payment_link_digest', '付款連結一致性檢查未能完成。'); }
  if (typeof result !== 'string' || !/^[a-f0-9]{64}$/.test(result)) invalid();
  return result;
}

// Builds consistency evidence ONLY. This does not record merchant consent or
// mint an A2 Store session capability, and must never enable output by itself.
export async function buildPaymentLinkConfirmation(input: PaymentLinkBindingInput, sha256: PaymentLinkSha256): Promise<PaymentLinkConfirmation> {
  return buildConfirmation(input, sha256, false);
}
export async function buildCurrencyPaymentLinkConfirmation(input: PaymentLinkBindingInput, sha256: PaymentLinkSha256): Promise<PaymentLinkConfirmation> {
  return buildConfirmation(input, sha256, true);
}
async function buildConfirmation(input: PaymentLinkBindingInput, sha256: PaymentLinkSha256, multi: boolean): Promise<PaymentLinkConfirmation> {
  // Capture all fields before yielding, so mutation cannot mix hash and context.
  const source = bindingSource(input, multi);
  const { requestId, totalMinor, currency, minorUnitDigits } = input;
  const sourceHash = await digest(source, sha256);
  return { version: 1, requestId, totalMinor, currency, minorUnitDigits, sourceHash };
}

export async function paymentLinkBindingMatches(value: unknown, input: PaymentLinkBindingInput, sha256: PaymentLinkSha256): Promise<boolean> {
  try {
    exact(value, CONFIRMATION_KEYS);
    const candidate = { ...value };
    const expected = await buildPaymentLinkConfirmation(input, sha256);
    return CONFIRMATION_KEYS.every(key => candidate[key] === expected[key]);
  } catch { return false; }
}

// Formal snapshot validation is not a formal-request/financial eligibility gate.
// Callers must supply the actual order context, not context taken from the payload.
export async function validatePaymentLinkSnapshot(value: unknown, order: PaymentLinkSnapshotContext, sha256: PaymentLinkSha256): Promise<PaymentLinkSnapshotV2> {
  return validateSnapshot(value,order,sha256,false);
}
export async function validateCurrencyPaymentLinkSnapshot(value: unknown, order: PaymentLinkSnapshotContext, sha256: PaymentLinkSha256): Promise<PaymentLinkSnapshotV2> {
  return validateSnapshot(value,order,sha256,true);
}
async function validateSnapshot(value: unknown, order: PaymentLinkSnapshotContext, sha256: PaymentLinkSha256, multi: boolean): Promise<PaymentLinkSnapshotV2> {
  exact(value, SNAPSHOT_KEYS);
  const { kind, version, methodId, shopId, revision, serviceName, accountName, paymentUrl, qrAssetId, confirmed, confirmedAt, confirmation } = value;
  identity(methodId); identity(shopId); names(serviceName, accountName); context(order,multi);
  if (kind !== 'payment_link' || version !== 2 || shopId !== order.shopId || !positiveInteger(revision) || typeof accountName !== 'string' ||
    typeof paymentUrl !== 'string' || qrAssetId !== null || typeof confirmed !== 'boolean') invalid();
  if (isPaypalSource({methodId,revision,serviceName,accountName})) {
    if(paymentUrl) validatePaypalUrl(paymentUrl);
  } else if (paymentUrl !== '') validatePaymentUrl(paymentUrl);
  if (!confirmed) {
    if (confirmedAt !== null || confirmation !== null) invalid();
    return { kind, version, methodId, shopId, revision, serviceName, accountName, paymentUrl, qrAssetId, confirmed, confirmedAt, confirmation };
  }
  if (!paymentUrl || !timestamp(confirmedAt)) invalid();
  const bindingInput = { methodId, shopId, revision, serviceName, accountName, paymentUrl,
    requestId: order.requestId, totalMinor: order.totalMinor, currency: order.currency, minorUnitDigits: order.minorUnitDigits };
  // Do not retain a mutable payload reference across the asynchronous digest.
  exact(confirmation, CONFIRMATION_KEYS);
  const candidate = { ...confirmation };
  const checked = await buildConfirmation(bindingInput, sha256, multi);
  if (!CONFIRMATION_KEYS.every(key => candidate[key] === checked[key])) invalid();
  return { kind, version, methodId, shopId, revision, serviceName, accountName, paymentUrl, qrAssetId, confirmed, confirmedAt, confirmation: checked };
}
