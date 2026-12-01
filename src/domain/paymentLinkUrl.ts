import { DomainError } from './model.ts';

export const PAYMENT_URL_MAX_BYTES = 8192;
export type PaymentUrlErrorCode = 'url_too_long' | 'url_characters' | 'url_scheme' | 'url_authority' | 'url_credentials' | 'url_format' | 'url_domain';
const messages: Record<PaymentUrlErrorCode, string> = {
  url_too_long: '付款連結最多 8,192 個 UTF-8 位元組；未截斷內容。',
  url_characters: '付款連結不能包含空白、控制字元、方向控制字元或反斜線。',
  url_scheme: '請提供完整的 HTTPS 付款連結。',
  url_authority: '付款連結的主機或連接埠格式不支援，請核對原始連結。',
  url_credentials: '付款連結不能包含使用者名稱或密碼。',
  url_format: '付款連結格式不完整，請核對原始連結。',
  url_domain: '請輸入包含完整網域的 HTTPS 付款連結。',
};
function fail(code: PaymentUrlErrorCode): never { throw new DomainError(code, messages[code]); }

// No TextEncoder/native dependency. Reject lone surrogates rather than silently
// replacing them when encoding or handing text to another runtime.
export function validatePaymentLinkDraft(value: unknown): string {
  if (typeof value !== 'string') fail('url_format');
  let bytes = 0;
  for (const char of value) {
    const point = char.codePointAt(0)!;
    if (point >= 0xd800 && point <= 0xdfff) fail('url_characters');
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (bytes > PAYMENT_URL_MAX_BYTES) fail('url_too_long');
  }
  if (/[\s\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\\]/u.test(value)) fail('url_characters');
  return value;
}

export interface ValidatedPaymentUrl {
  original: string;
  hostname: string;
  port: string | null;
  displayHost: string;
}

// Pure syntax inspection: never resolves hosts or fetches any part of a URL.
// ASCII host case and IDNA/Punycode are display representations only. The raw
// URL, including an explicit :443, is always returned unchanged.
export function validatePaymentUrl(value: unknown): ValidatedPaymentUrl {
  const original = validatePaymentLinkDraft(value);
  if (!/^https:/i.test(original)) fail('url_scheme');
  const authority = /^https:\/\/([^/?#]*)/i.exec(original)?.[1];
  if (!authority) fail('url_authority');
  if (authority.includes('@')) fail('url_credentials');
  if (/%(?![0-9a-f]{2})/i.test(original)) fail('url_format');
  // Reject encoded hosts, Unicode dot aliases, empty ports and noncanonical
  // numeric ports. These must not be silently repaired by a permissive parser.
  if (/[%\u3002\uff0e\uff61]/u.test(authority)) fail('url_authority');
  const parts = authority.startsWith('[')
    ? /^(\[[^\]]+\])(?::(0|[1-9]\d{0,4}))?$/.exec(authority)
    : /^([^:\[\]]+)(?::(0|[1-9]\d{0,4}))?$/.exec(authority);
  if (!parts || (parts[2] !== undefined && Number(parts[2]) > 65535)) fail('url_authority');
  const rawHost = parts[1];
  let parsed: URL;
  try { parsed = new URL(original); } catch { return fail('url_format'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail('url_credentials');
  const hostname = parsed.hostname;
  if (!hostname || /[^\x00-\x7f]/.test(hostname)) fail('url_authority');
  if (!rawHost.startsWith('[')) {
    if (/^(?:\d+\.){3}\d+$/.test(hostname)) {
      // WHATWG also accepts decimal integers, hex, octal and short IPv4 forms.
      if (rawHost !== hostname) fail('url_authority');
    } else {
      const labels = hostname.split('.'), rawLabels = rawHost.split('.');
      if (hostname.length > 253 || labels.length !== rawLabels.length || labels.some((label, i) =>
        !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label) ||
        (/[^\x00-\x7f]/.test(rawLabels[i]) ? !label.startsWith('xn--') : rawLabels[i].toLowerCase() !== label))) fail('url_authority');
    }
  }
  const port = parsed.port || null;
  return { original, hostname, port, displayHost: hostname + (port === null ? '' : `:${port}`) };
}

// Current product policy, separate from historical snapshot/backup integrity.
// Standard IP literals retain their existing policy; this adds no reachability,
// public suffix, payment-provider or trust check. Return the untouched input.
export function validateCurrentPaymentUrl(value: unknown): ValidatedPaymentUrl {
  const parsed = validatePaymentUrl(value), host = parsed.hostname;
  const ipLiteral = host.startsWith('[') || /^(?:\d+\.){3}\d+$/.test(host);
  if (!ipLiteral && host.split('.').length < 2) fail('url_domain');
  return parsed;
}
