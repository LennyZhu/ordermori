import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES, getCurrencyDefinition, getMinorUnitDigits,
  isSupportedCurrency, validateCurrencyPrecision } from '../src/domain/staged/currency.ts';
import { MAX_MINOR, moneyFromMinor, validateMoney, parseMoney, inspectMoneyInput, moneyInputText,
  formatMoney, addMoney, subtractMoney, multiplyMoney, compareMoney } from '../src/domain/staged/money.ts';
import { calculateOrderAmounts } from '../src/domain/staged/orderAmounts.ts';
import { stagedPaymentLinkBindingSource, buildStagedPaymentLinkConfirmation,
  stagedPaymentLinkBindingMatches } from '../src/domain/staged/paymentLinkBinding.ts';
import { money, parseCents, evaluate, blankInput, toInput } from '../src/domain/model.ts';
import { noticeMoney, buildNotice, noticeSourceKey } from '../src/domain/notice.ts';
import { productPriceInput } from '../src/domain/catalog.ts';
import { paymentLinkBindingSource, buildPaymentLinkConfirmation, paymentLinkBindingMatches,
  paymentLinkSnapshotOfMethod, validatePaymentLinkSnapshot } from '../src/domain/paymentLink.ts';
import { SCHEMA_VERSION, MIGRATIONS } from '../src/data/migrations.ts';
import { checkSchema, readBackupData, validateData, validateDataAsync } from '../src/backup/data.ts';
import { fixture, order, port, DATE } from './helpers/notice-bilingual.mjs';
import { DatabaseSync } from 'node:sqlite';

const hash = source => createHash('sha256').update(source, 'utf8').digest('hex');
const sha256 = async source => hash(source);
const fails = code => error => error.code === code;
const numericInput = (currency, patch = {}) => ({ currency,
  items: [{ id: 'a', unitPrice: moneyFromMinor(currency, 8850), quantity: 2 }, { id: 'b', unitPrice: moneyFromMinor(currency, 3990), quantity: 1 }],
  discount: moneyFromMinor(currency, 1690), shipping: moneyFromMinor(currency, 3000), shippingMethod: 'custom', ...patch });
const linkInput = (currency = 'HKD') => ({ shopId: 'synthetic-shop', requestId: 'synthetic-request', methodId: 'synthetic-method', revision: 1,
  serviceName: 'Synthetic Service 合成', accountName: 'Synthetic Merchant',
  paymentUrl: 'HTTPS://Checkout.Example.invalid:443/pay/%2f?sig=synthetic+%2B%25&n=1&n=2#token=%2f',
  totalMinor: 12345, currency, minorUnitDigits: getMinorUnitDigits(currency) });
const method = () => ({ kind: 'payment_link', methodId: 'synthetic-method', shopId: 'synthetic-shop', revision: 1,
  serviceName: 'Synthetic Service 合成', accountName: 'Synthetic Merchant', confirmed: true, confirmedAt: DATE, updatedAt: DATE });

test('[B1A definition] fixed five currencies, HKD default, immutable definitions and precision', () => {
  assert.deepEqual(SUPPORTED_CURRENCIES, ['HKD', 'CNY', 'TWD', 'JPY', 'KRW']);
  assert.equal(DEFAULT_CURRENCY, 'HKD');
  for (const [currency, symbol, digits] of [['HKD', 'HK$', 2], ['CNY', 'CN¥', 2], ['TWD', 'NT$', 2], ['JPY', '¥', 0], ['KRW', '₩', 0]]) {
    assert.equal(isSupportedCurrency(currency), true);
    assert.deepEqual(getCurrencyDefinition(currency), { code: currency, symbol, minorUnitDigits: digits });
    assert.equal(getMinorUnitDigits(currency), digits);
    assert.equal(validateCurrencyPrecision(currency, digits), getCurrencyDefinition(currency));
    assert.throws(() => { getCurrencyDefinition(currency).minorUnitDigits = 3; }, TypeError);
    for (const wrong of [digits === 2 ? 0 : 2, -1, 3, String(digits), NaN, null]) {
      assert.throws(() => validateCurrencyPrecision(currency, wrong), fails('currency_precision'));
    }
  }
  assert.throws(() => { SUPPORTED_CURRENCIES.push('USD'); }, TypeError);
});

test('[B3D money] exact yuan and fen, no CNH alias, rounding or unsafe input', () => {
  for (const [raw, minor, shown] of [['289.50', 28950, 'CN¥289.50'], ['100', 10000, 'CN¥100.00'], ['0.01', 1, 'CN¥0.01']]) {
    const amount = parseMoney(raw, 'CNY');
    assert.equal(amount.minor, minor);
    assert.equal(formatMoney(amount), shown);
  }
  assert.equal(isSupportedCurrency('CNH'), false);
  for (const raw of ['0.001', '-1', '1e4', '¥100', '90,000', '90071992547409.92']) assert.throws(() => parseMoney(raw, 'CNY'));
});
test('[B1A definition] unsupported and inherited names fail every currency entry', () => {
  for (const currency of ['USD', 'hkd', ' HKD', '', '__proto__', 'constructor', null, {}, 2]) {
    assert.equal(isSupportedCurrency(currency), false);
    for (const run of [() => getCurrencyDefinition(currency), () => getMinorUnitDigits(currency),
      () => validateCurrencyPrecision(currency, 2), () => parseMoney('1', currency),
      () => inspectMoneyInput('', currency), () => moneyFromMinor(currency, 1), () => calculateOrderAmounts(numericInput('HKD', { currency }))]) {
      assert.throws(run, fails('currency'));
    }
  }
});

for (const currency of SUPPORTED_CURRENCIES) {
  const digits = getMinorUnitDigits(currency), factor = digits === 2 ? 100 : 1;
  test(`[B1A parse] ${currency} exact integer/string conversion and leading zeros`, () => {
    for (const [text, minor] of [['0', 0], ['00', 0], ['1', factor], ['000123', 123 * factor], [' 128 ', 128 * factor],
      ...(digits === 2 ? [['128.50', 12850], ['520.25', 52025], ['1.1', 110], ['01.01', 101], ['000.00', 0], ['0.29', 29]] : [['3000', 3000], ['25000', 25000]])]) {
      assert.deepEqual(parseMoney(text, currency), { currency, minorUnitDigits: digits, minor });
    }
  });
  test(`[B1A parse] ${currency} rejects malformed input and never rounds`, () => {
    for (const text of ['', ' ', '-1', '-0', '+1', 'NaN', 'Infinity', '1e3', '1E+3', '1,000', '1_000', '1 000', '1,00',
      '.1', '1.', '1.001', '1.999', '１', '1\n2', '1/2', '0x10', '1.2.3', ...(digits === 0 ? ['100.00', '100.0', '0.00', '1.1'] : [])]) {
      assert.throws(() => parseMoney(text, currency), fails('money_format'));
    }
    for (const value of [1, NaN, Infinity, null, undefined, {}]) assert.throws(() => parseMoney(value, currency), fails('money_format'));
  });
  test(`[B1A parse] ${currency} maximum safe minor unit is exact; next integer is rejected`, () => {
    const maxText = digits === 2 ? '90071992547409.91' : '9007199254740991';
    const overflowText = digits === 2 ? '90071992547409.92' : '9007199254740992';
    assert.equal(parseMoney(maxText, currency).minor, MAX_MINOR);
    assert.equal(moneyInputText(parseMoney(maxText, currency)), maxText);
    for (const text of [overflowText, '99999999999999999999999999', '9'.repeat(400)]) assert.throws(() => parseMoney(text, currency), fails('money_range'));
  });
  test(`[B1A draft] ${currency} raw text remains separate from savable and display values`, () => {
    for (const text of ['', ' \t ']) assert.deepEqual(inspectMoneyInput(text, currency), { state: 'empty', text });
    for (const text of ['.', '12.']) {
      const result = inspectMoneyInput(text, currency);
      assert.equal(result.state, digits === 2 ? 'incomplete' : 'invalid');
      assert.equal(result.text, text); assert.ok(!('money' in result));
      assert.throws(() => parseMoney(text, currency));
    }
    const text = digits === 2 ? ' 001.20 ' : ' 00120 ';
    const result = inspectMoneyInput(text, currency);
    assert.equal(result.state, 'valid'); assert.equal(result.text, text); assert.equal(result.money.minor, 120);
    for (const bad of ['1.234', '1,000', '-1', '9'.repeat(30)]) {
      const invalid = inspectMoneyInput(bad, currency);
      assert.equal(invalid.state, 'invalid'); assert.equal(invalid.text, bad); assert.ok(!('money' in invalid));
    }
  });
  test(`[B1A format] ${currency} deterministic symbol/code, grouping, precision and zero in both locales`, () => {
    const examples = { HKD: ['128.50', 'HK$128.50', 'HK$3,000.00', 'HK$0.00', '90,071,992,547,409.91'],
      CNY: ['520.25', 'CN¥520.25', 'CN¥3,000.00', 'CN¥0.00', '90,071,992,547,409.91'],
      TWD: ['520.25', 'NT$520.25', 'NT$3,000.00', 'NT$0.00', '90,071,992,547,409.91'],
      JPY: ['3000', '¥3,000', '¥3,000', '¥0', '9,007,199,254,740,991'],
      KRW: ['25000', '₩25,000', '₩3,000', '₩0', '9,007,199,254,740,991'] };
    const [text, shown, grouped, zero, maximum] = examples[currency];
    const amount = parseMoney(text, currency), snapshot = JSON.stringify(amount);
    for (const locale of ['zh-HK', 'en']) {
      assert.equal(formatMoney(amount, { locale }), shown);
      assert.equal(formatMoney(parseMoney('3000', currency), { locale }), grouped);
      assert.equal(formatMoney(moneyFromMinor(currency, 0), { locale }), zero);
      assert.equal(formatMoney(moneyFromMinor(currency, MAX_MINOR), { locale, currencyDisplay: 'code' }), `${currency} ${maximum}`);
      assert.equal(formatMoney(amount, { locale, currencyDisplay: 'code' }), `${currency} ${shown.slice(getCurrencyDefinition(currency).symbol.length)}`);
    }
    assert.equal(JSON.stringify(amount), snapshot);
  });
  test(`[B1A arithmetic] ${currency} checked nonnegative add/subtract/compare and integer quantity`, () => {
    const amount = moneyFromMinor(currency, 29), zero = moneyFromMinor(currency, 0);
    assert.equal(addMoney(amount, amount).minor, 58);
    assert.equal(subtractMoney(amount, amount).minor, 0);
    assert.equal(compareMoney(amount, zero), 1); assert.equal(compareMoney(zero, amount), -1); assert.equal(compareMoney(amount, amount), 0);
    assert.equal(multiplyMoney(amount, 999).minor, 28971);
    assert.equal(multiplyMoney(zero, 999).minor, 0);
    assert.throws(() => subtractMoney(zero, amount), fails('money_range'));
    for (const quantity of [0, -1, 1000, 1.5, NaN, Infinity, '1']) assert.throws(() => multiplyMoney(amount, quantity), fails('money_quantity'));
  });
  test(`[B1A arithmetic] ${currency} multiplication and addition overflow cannot become a result`, () => {
    const max = moneyFromMinor(currency, MAX_MINOR), one = moneyFromMinor(currency, 1);
    assert.equal(addMoney(max, moneyFromMinor(currency, 0)).minor, MAX_MINOR);
    assert.equal(multiplyMoney(max, 1).minor, MAX_MINOR);
    assert.throws(() => addMoney(max, one), fails('money_range'));
    assert.throws(() => multiplyMoney(max, 2), fails('money_range'));
    const near = Math.floor(MAX_MINOR / 999);
    assert.equal(multiplyMoney(moneyFromMinor(currency, near), 999).minor, Number(BigInt(near) * 999n));
    assert.throws(() => multiplyMoney(moneyFromMinor(currency, near + 1), 999), fails('money_range'));
  });
  test(`[B1A order] ${currency} line totals, fixed discount and custom delivery match existing formula`, () => {
    const v = calculateOrderAmounts(numericInput(currency));
    assert.deepEqual(v.items.map(item => item.lineTotal.minor), [17700, 3990]);
    assert.deepEqual([v.subtotal.minor, v.discount.minor, v.shipping.minor, v.total.minor], [21690, 1690, 3000, 23000]);
    for (const amount of [v.subtotal, v.discount, v.shipping, v.total, ...v.items.map(item => item.unitPrice)]) {
      assert.equal(amount.currency, currency); assert.equal(amount.minorUnitDigits, digits);
    }
    assert.throws(() => { v.total.minor = 1; }, TypeError);
    assert.throws(() => { v.currency = 'USD'; }, TypeError);
  });
  test(`[B1A order] ${currency} zero draft, formal positive total and discount never absorbs delivery`, () => {
    const zero = moneyFromMinor(currency, 0), whole = moneyFromMinor(currency, 21690);
    const fullDiscount = numericInput(currency, { discount: whole, shipping: zero });
    assert.equal(calculateOrderAmounts(fullDiscount, 'draft').total.minor, 0);
    assert.throws(() => calculateOrderAmounts(fullDiscount), fails('money_total'));
    assert.equal(calculateOrderAmounts({ ...fullDiscount, shipping: moneyFromMinor(currency, 1) }).total.minor, 1);
    assert.throws(() => calculateOrderAmounts(numericInput(currency, { discount: moneyFromMinor(currency, 21691) })), fails('money_discount'));
    for (const shippingMethod of ['included', 'sf_collect', 'pickup']) {
      assert.equal(calculateOrderAmounts(numericInput(currency, { shippingMethod, shipping: zero })).total.minor, 20000);
      assert.throws(() => calculateOrderAmounts(numericInput(currency, { shippingMethod })), fails('money_shipping'));
    }
    assert.throws(() => calculateOrderAmounts(numericInput(currency, { shippingMethod: 'unknown' })), fails('money_shipping'));
    const empty = numericInput(currency, { items: [], shipping: zero, discount: zero });
    assert.equal(calculateOrderAmounts(empty, 'draft').total.minor, 0);
    assert.throws(() => calculateOrderAmounts(empty), fails('money_order'));
    assert.throws(() => calculateOrderAmounts(empty, 'unknown'), fails('money_order'));
  });
  test(`[B1A order] ${currency} item/quantity limits and all three overflow sites`, () => {
    const base = numericInput(currency, { discount: moneyFromMinor(currency, 0), shipping: moneyFromMinor(currency, 0) });
    const item = (id, minor = 1, quantity = 1) => ({ id, unitPrice: moneyFromMinor(currency, minor), quantity });
    assert.equal(calculateOrderAmounts({ ...base, items: Array.from({ length: 20 }, (_, i) => item(String(i))) }).total.minor, 20);
    assert.throws(() => calculateOrderAmounts({ ...base, items: Array.from({ length: 21 }, (_, i) => item(String(i))) }), fails('money_order'));
    assert.throws(() => calculateOrderAmounts({ ...base, items: [item('a'), item('a')] }), fails('money_order'));
    assert.equal(calculateOrderAmounts({ ...base, items: [item('a', MAX_MINOR)] }).total.minor, MAX_MINOR);
    for (const patch of [{ items: [item('a', MAX_MINOR, 2)] }, { items: [item('a', MAX_MINOR), item('b')] },
      { items: [item('a', MAX_MINOR)], shipping: moneyFromMinor(currency, 1) }]) {
      assert.throws(() => calculateOrderAmounts({ ...base, ...patch }), fails('money_range'));
    }
    // Subtract first: a valid discount can make room for shipping at the limit.
    assert.equal(calculateOrderAmounts({ ...base, items: [item('a', MAX_MINOR)], discount: moneyFromMinor(currency, 1), shipping: moneyFromMinor(currency, 1) }).total.minor, MAX_MINOR);
    for (const quantity of [0, 1000, 1.2, Infinity]) assert.throws(() => calculateOrderAmounts({ ...base, items: [item('a', 1, quantity)] }), fails('money_quantity'));
  });
}

test('[B1A validation] unsafe/noninteger/negative amounts and forged precision fail every money operation', () => {
  const good = moneyFromMinor('HKD', 1);
  const invalid = [NaN, Infinity, -Infinity, -1, 0.1, MAX_MINOR + 1, '1', null];
  for (const minor of invalid) {
    assert.throws(() => moneyFromMinor('HKD', minor), fails('money_range'));
    const bad = { ...good, minor };
    for (const run of [() => validateMoney(bad), () => formatMoney(bad), () => moneyInputText(bad), () => addMoney(good, bad),
      () => subtractMoney(bad, good), () => compareMoney(good, bad), () => multiplyMoney(bad, 1)]) assert.throws(run, fails('money_range'));
  }
  for (const currency of SUPPORTED_CURRENCIES) {
    const bad = { currency, minorUnitDigits: getMinorUnitDigits(currency) === 2 ? 0 : 2, minor: 1 };
    for (const run of [() => validateMoney(bad), () => formatMoney(bad), () => addMoney(good, bad), () => multiplyMoney(bad, 1)]) assert.throws(run, fails('currency_precision'));
  }
  for (const bad of [null, [], {}, { ...good, extra: 1 }, { ...good, [Symbol('extra')]: 1 },
    { ...good, get minor() { throw Error('must not read accessors'); } }, Object.assign(Object.create({ inherited: true }), good)]) {
    assert.throws(() => validateMoney(bad), fails('money_structure'));
  }
  for (const options of [{ locale: 'ja' }, { currencyDisplay: 'name' }]) assert.throws(() => formatMoney(good, options), fails('money_format'));
});
test('[B1A isolation] mixed currencies, including equal integers and zero, cannot be added/subtracted/compared or placed in any order amount', () => {
  for (const a of SUPPORTED_CURRENCIES) for (const b of SUPPORTED_CURRENCIES.filter(value => value !== a)) {
    for (const minor of [0, 100]) {
      const left = moneyFromMinor(a, minor), right = moneyFromMinor(b, minor);
      for (const operation of [addMoney, subtractMoney, compareMoney]) assert.throws(() => operation(left, right), fails('money_currency'));
      for (const patch of [{ discount: right }, { shipping: right }, { items: [{ id: 'a', unitPrice: right, quantity: 1 }] }]) {
        assert.throws(() => calculateOrderAmounts(numericInput(a, patch)), fails('money_currency'));
      }
    }
  }
});
test('[B1A arithmetic oracle] deterministic safe integer cases agree with independent BigInt sums/products for every currency', () => {
  for (const currency of SUPPORTED_CURRENCIES) for (let n = 1; n <= 100; n++) {
    const minor = n * 7919, quantity = n % 999 + 1;
    const amount = moneyFromMinor(currency, minor), line = multiplyMoney(amount, quantity);
    assert.equal(line.minor, Number(BigInt(minor) * BigInt(quantity)));
    const extra = moneyFromMinor(currency, n * 37);
    assert.equal(addMoney(line, extra).minor, Number(BigInt(minor) * BigInt(quantity) + BigInt(extra.minor)));
    assert.equal(subtractMoney(addMoney(line, extra), extra).minor, line.minor);
    assert.deepEqual(parseMoney(moneyInputText(amount), currency), amount);
  }
});
test('[B1A arithmetic oracle] every allowed quantity has an exact safe upper boundary', () => {
  for (let quantity = 1; quantity <= 999; quantity++) {
    const bound = Number(BigInt(MAX_MINOR) / BigInt(quantity));
    assert.equal(multiplyMoney(moneyFromMinor('HKD', bound), quantity).minor, Number(BigInt(bound) * BigInt(quantity)));
    assert.throws(() => multiplyMoney(moneyFromMinor('HKD', bound + 1), quantity), fails('money_range'));
  }
});
test('[B1A HKD compatibility] legacy parser, display, product price text and order evaluator retain results', () => {
  const texts = ['0', '000.01', '0.29', '88.50', '39.90', '16.90', '30', '128.50', '90071992547409.91'];
  for (let n = 0; n < 200; n++) texts.push(`${n * 7919}.${String(n % 100).padStart(2, '0')}`);
  for (const text of texts) {
    const amount = parseMoney(text, 'HKD');
    assert.equal(amount.minor, parseCents(text));
    assert.equal(formatMoney(amount), money(amount.minor));
    assert.equal(noticeMoney(amount.minor), formatMoney(amount).replace('HK$', 'HK$ '));
    assert.equal(moneyInputText(amount), productPriceInput(amount.minor));
  }
  for (const shipping of ['custom', 'included', 'sf_collect', 'pickup']) {
    const input = { buyer: '@synthetic', note: '', items: [{ id: 'a', name: 'A', price: '88.50', quantity: '2' }, { id: 'b', name: 'B', price: '39.90', quantity: '1' }],
      discount: '16.90', shipping, shippingFee: shipping === 'custom' ? '30' : '0' };
    const old = evaluate(input), staged = calculateOrderAmounts(numericInput('HKD', { shippingMethod: shipping, shipping: moneyFromMinor('HKD', old.shipping) }));
    assert.deepEqual([staged.subtotal.minor, staged.discount.minor, staged.shipping.minor, staged.total.minor], [old.subtotal, old.discount, old.shipping, old.total]);
  }
});

test('[B1A binding] HKD tuple bytes and SHA-256 remain exactly Module A format', async () => {
  const input = linkInput(), source = JSON.stringify([1, 'synthetic-shop', 'synthetic-request', 'synthetic-method', 1,
    'Synthetic Service 合成', 'Synthetic Merchant', input.paymentUrl, 12345, 'HKD', 2]);
  assert.equal(stagedPaymentLinkBindingSource(input), source);
  assert.equal(stagedPaymentLinkBindingSource(input), paymentLinkBindingSource(input));
  assert.deepEqual(await buildStagedPaymentLinkConfirmation(input, sha256), await buildPaymentLinkConfirmation(input, sha256));
  assert.equal((await buildStagedPaymentLinkConfirmation(input, sha256)).sourceHash, hash(source));
});
for (const currency of SUPPORTED_CURRENCIES) {
  test(`[B1A binding] ${currency} amount/currency/precision and all payment identities bind independently`, async () => {
    const input = linkInput(currency), proof = await buildStagedPaymentLinkConfirmation(input, sha256);
    assert.equal(await stagedPaymentLinkBindingMatches(proof, input, sha256), true);
    assert.equal(JSON.parse(stagedPaymentLinkBindingSource(input))[7], input.paymentUrl);
    const different = SUPPORTED_CURRENCIES.find(c => c !== currency);
    for (const patch of [{ currency: different, minorUnitDigits: getMinorUnitDigits(different) }, { totalMinor: input.totalMinor + 1 },
      { requestId: 'other-request' }, { shopId: 'other-shop' }, { methodId: 'other-method' }, { revision: 2 },
      { serviceName: 'Other Service' }, { accountName: '' }, { paymentUrl: input.paymentUrl + '&synthetic-change=1' }]) {
      assert.equal(await stagedPaymentLinkBindingMatches(proof, { ...input, ...patch }, sha256), false);
    }
    const badDigits = getMinorUnitDigits(currency) === 2 ? 0 : 2;
    assert.equal(await stagedPaymentLinkBindingMatches(proof, { ...input, minorUnitDigits: badDigits }, sha256), false);
    assert.equal(await stagedPaymentLinkBindingMatches({ ...proof, minorUnitDigits: badDigits }, input, sha256), false);
    assert.throws(() => stagedPaymentLinkBindingSource({ ...input, minorUnitDigits: badDigits }), fails('currency_precision'));
    for (const bad of [{ ...proof, version: 2 }, { ...proof, sourceHash: '0'.repeat(64) }, { ...proof, extra: true }, null]) {
      assert.equal(await stagedPaymentLinkBindingMatches(bad, input, sha256), false);
    }
  });
}
test('[B1A binding] invalid currency/URL/identity/amount cannot bypass Module A structural validation', () => {
  for (const patch of [{ currency: 'USD' }, { currency: 'JPY', minorUnitDigits: 2 }, { currency: 'KRW', minorUnitDigits: 2 },
    { totalMinor: 0 }, { totalMinor: -1 }, { totalMinor: NaN }, { totalMinor: MAX_MINOR + 1 },
    { paymentUrl: 'javascript:synthetic' }, { paymentUrl: 'https://user:synthetic@example.invalid' }, { requestId: '' }, { serviceName: '' }, { revision: 1.5 }]) {
    assert.throws(() => stagedPaymentLinkBindingSource({ ...linkInput('TWD'), ...patch }));
  }
});
test('[B1A binding] async hashing captures the complete obligation before caller mutation', async () => {
  const input = linkInput('JPY'), before = await buildStagedPaymentLinkConfirmation(input, sha256);
  const proof = await buildStagedPaymentLinkConfirmation(input, async source => {
    input.currency = 'KRW'; input.totalMinor++; input.paymentUrl += '&changed=1'; return sha256(source);
  });
  assert.deepEqual(proof, before);
  assert.equal(await stagedPaymentLinkBindingMatches(proof, input, sha256), false);
});
test('[B1A binding] digest failures/malformed results stay sanitized and match fails closed', async () => {
  for (const digest of [async () => { throw Error(linkInput().paymentUrl); }, async () => 'not-a-sha256', async () => null]) {
    await assert.rejects(buildStagedPaymentLinkConfirmation(linkInput('KRW'), digest), error =>
      error.message && !error.message.includes('https:') && !error.message.includes('synthetic') && ['payment_link_digest', 'payment_link_structure'].includes(error.code));
    assert.equal(await stagedPaymentLinkBindingMatches({}, linkInput(), digest), false);
  }
});

test('[B1A production] original confirmation and snapshot validators still accept only HKD/2', async () => {
  const proof = await buildStagedPaymentLinkConfirmation(linkInput(), sha256);
  assert.equal(await paymentLinkBindingMatches(proof, linkInput(), sha256), true);
  for (const currency of ['CNY', 'TWD', 'JPY', 'KRW']) {
    const input = linkInput(currency), staged = await buildStagedPaymentLinkConfirmation(input, sha256);
    assert.throws(() => paymentLinkBindingSource(input), fails('payment_link_structure'));
    await assert.rejects(buildPaymentLinkConfirmation(input, sha256), fails('payment_link_structure'));
    assert.equal(await paymentLinkBindingMatches(staged, input, sha256), false);
    const snapshot = { ...paymentLinkSnapshotOfMethod(method()), paymentUrl: input.paymentUrl,
      confirmed: true, confirmedAt: DATE, confirmation: staged };
    await assert.rejects(validatePaymentLinkSnapshot(snapshot, { shopId: input.shopId, requestId: input.requestId,
      totalMinor: input.totalMinor, currency, minorUnitDigits: input.minorUnitDigits }, sha256), fails('payment_link_structure'));
  }
});
test('[B1A production] numeric staged orders cannot pass Store writes; v14 currency immutability remains active', async () => {
  const f = await fixture();
  try {
    const draft = await f.store.openDraft();
    for (const currency of ['CNY', 'TWD', 'JPY', 'KRW']) {
      await assert.rejects(f.store.createOrder(draft.requestId, numericInput(currency)));
      assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n, 0);
      assert.equal(f.db.prepare('SELECT count(*) n FROM quota_events').get().n, 0);
      assert.equal(f.db.prepare('SELECT created_count FROM app_state').get().created_count, 0);
    }
    const id = await order(f), before = await f.store.getOrder(id);
    for (const currency of ['CNY', 'TWD', 'JPY', 'KRW']) {
      await assert.rejects(f.store.updateOrder(id, before.order.revision, numericInput(currency)));
      assert.throws(() => f.db.prepare('UPDATE orders SET currency=? WHERE id=?').run(currency, id), /currency is immutable/);
      assert.deepEqual(await f.store.getOrder(id), before);
    }
    assert.deepEqual(f.db.prepare('SELECT DISTINCT currency FROM orders').all().map(row => row.currency), ['HKD']);
    assert.equal(f.db.prepare('PRAGMA user_version').get().user_version, 15);
    assert.equal(SCHEMA_VERSION, 15); assert.equal(MIGRATIONS.at(-1).version, 15);
    assert.deepEqual(f.db.prepare('PRAGMA foreign_key_check').all(), []);
  } finally { f.db.close(); }
});
test('[B1A production boundary] legacy string OrderInput rejects extra non-HKD currency metadata', async () => {
  const f = await fixture();
  try {
    const draft = await f.store.openDraft(), input = { ...blankInput('a'), buyer: 'Synthetic',
      items: [{ id: 'a', name: 'Synthetic', price: '12.34', quantity: '1' }], currency: 'JPY', minorUnitDigits: 0 };
    await assert.rejects(f.store.createOrder(draft.requestId,input),{code:'currency_data'});
    assert.equal(f.db.prepare('SELECT count(*) n FROM orders').get().n,0);
  } finally { f.db.close(); }
});
test('[B3 production] backup business validation rejects unsupported currency and mismatched precision at v15', async () => {
  const f = await fixture();
  try {
    await order(f);
    const data = await readBackupData(f.adapter);
    assert.equal(validateData(data).schemaVersion, 15);
    for (const currency of ['USD', 'JPY', 'KRW']) {
      const forged = structuredClone(data); forged.orders[0].currency = currency;
      await assert.rejects(validateDataAsync(forged), { code: 'backup' });
    }
    assert.equal(await checkSchema(f.adapter, async () => {
      const db = new DatabaseSync(':memory:'); return { db: port(db), close: async () => db.close() };
    }), 15);
  } finally { f.db.close(); }
});
test('[B1A production] permanent financial lock, full refund and notice source survive staged calculations', async () => {
  const f = await fixture();
  try {
    const id = await order(f), context = await f.store.getNoticeContext(id);
    const source = noticeSourceKey(buildNotice(context));
    for (const currency of SUPPORTED_CURRENCIES) calculateOrderAmounts(numericInput(currency));
    assert.equal(noticeSourceKey(buildNotice(await f.store.getNoticeContext(id))), source);
    const old = await f.store.getOrder(id), oldInput = toInput(old);
    await f.store.changeStatus(id, old.order.revision, 'mark_paid', '');
    let detail = await f.store.getOrder(id);
    await f.store.changeStatus(id, detail.order.revision, 'correct_payment', 'Synthetic correction');
    detail = await f.store.getOrder(id);
    assert.equal(detail.financialState, 'locked');
    await assert.rejects(f.store.updateOrder(id, detail.order.revision, oldInput), fails('locked'));
    await f.store.changeStatus(id, detail.order.revision, 'mark_paid', '');
    detail = await f.store.getOrder(id);
    await f.store.changeStatus(id, detail.order.revision, 'refund', 'Synthetic external full refund');
    detail = await f.store.getOrder(id);
    assert.equal(detail.order.refunded_amount_cents, old.order.total_cents);
    assert.equal(detail.order.total_cents, old.order.total_cents);
    assert.equal(detail.financialState, 'locked');
  } finally { f.db.close(); }
});
test('[B1A production] HKD notice route does not directly import the multicurrency domain', () => {
  const root = new URL('../', import.meta.url);
  const walk = url => readdirSync(url, { withFileTypes: true }).flatMap(entry => {
    const child = new URL(entry.name + (entry.isDirectory() ? '/' : ''), url);
    return entry.isDirectory() ? walk(child) : /\.(ts|tsx)$/.test(entry.name) ? [child] : [];
  });
  for (const file of walk(new URL('app/order/notice/',root))) {
    if (file.pathname.includes('/domain/staged/')) continue;
    const source = ts.preProcessFile(readFileSync(file, 'utf8'), true);
    for (const imported of source.importedFiles) assert.ok(!new URL(imported.fileName, file).pathname.includes('/domain/staged/'), file.pathname);
  }
});
