import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import React from 'react';
import ts from 'typescript';
import * as i18n from '../src/i18n/index.ts';
import { fixture, order } from './helpers/notice-bilingual.mjs';

const require = createRequire(import.meta.url);
const settle = () => new Promise(resolve => setImmediate(resolve));
const translations = (preference, system = preference) => i18n.language.initialize({
  getItem: async () => preference, setItem: async () => {},
}, [system]);
const modules = new Map();
function ui({ store, pro, changes } = {}) {
  const paths = [], opened = [];
  const router = { push: path => paths.push(path), replace: path => paths.splice(-1, 1, path) };
  let hooks;
  const native = Object.fromEntries(['Pressable', 'ScrollView', 'Text', 'View', 'TextInput', 'KeyboardAvoidingView'].map(name => [name, name]));
  const platform = {
    react: {
      ...React,
      useEffect: (...args) => hooks.effect(...args),
      useRef: current => hooks.value(() => ({ current })),
      useState: initial => {
        const slot = hooks.value(() => ({ current: initial }));
        return [slot.current, value => { slot.current = typeof value === 'function' ? value(slot.current) : value; }];
      },
    },
    'react-native': { ...native, Platform: { OS: 'ios' }, StyleSheet: { create: value => value, hairlineWidth: 1 },
      useWindowDimensions: () => ({ fontScale: 2 }), Linking: { openURL: async url => { opened.push(url); } } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 34 }) },
    'expo-router': { useRouter: () => router, Stack: { Screen: 'StackScreen' }, Tabs: { Screen: 'TabScreen' } },
    'expo-status-bar': { StatusBar: 'StatusBar' },
    'expo-constants': { expoConfig: { extra: { legal: require('../config/release.json') } } },
    '@expo/vector-icons/Ionicons': 'Ionicons',
  };
  const load = file => {
    if (!modules.has(file)) modules.set(file, ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
    }).outputText);
    const exports = {};
    runInNewContext(modules.get(file), { React, exports, require(name) {
      if (Object.hasOwn(platform, name)) return platform[name];
      if (name.endsWith('/i18n')) return i18n;
      if (name.endsWith('/i18n/react')) return { useLanguage: () => i18n.language, LanguageProvider: 'LanguageProvider' };
      if (name.endsWith('/AppProvider')) return { useApp: () => ({ store, version: changes?.version }), AppProvider: 'AppProvider' };
      if (name.endsWith('/usePro')) return { usePro: () => pro };
      if (name.endsWith('/proNative')) return { proEntitlements: changes?.entitlements };
      if (name.endsWith('/common')) return { s: {}, color: {}, Loading: 'Loading', ErrorNotice: 'ErrorNotice' };
      const path = resolve(dirname(file), name);
      return /(?:editorial|ShopPlanCard|PrivacyPolicyLink)$/.test(path) ? load(path + '.tsx') : require(path + '.ts');
    } });
    return exports;
  };
  function mount(Component, props) {
    const slots = [];
    return () => {
      let index = 0;
      const effects = [];
      hooks = {
        value: initialize => slots[index++] ??= initialize(),
        effect(callback, deps) {
          const current = index++, prior = slots[current];
          if (!prior || deps.some((value, i) => value !== prior.deps[i])) effects.push(() => {
            prior?.cleanup?.();
            slots[current] = { deps, cleanup: callback() };
          });
        },
      };
      const tree = Component(props);
      effects.forEach(commit => commit());
      return tree;
    };
  }
  return { load, mount, paths, opened };
}

function elements(node) {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!React.isValidElement(node)) return [];
  return [node, ...elements(node.props.children)];
}
function content(node) {
  if (Array.isArray(node)) return node.map(content).join('');
  return React.isValidElement(node) ? content(node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
}
const find = (tree, predicate) => elements(tree).find(predicate);
const button = (tree, copy) => find(tree, node => node.props.accessibilityRole === 'button' && content(node).includes(copy));
const title = (tree, value) => find(tree, node => node.props.title === value);

test('[B2C page + SQLite] the shop keeps its Pro entry and unsaved form, currency and catalog paths', async t => {
  await translations('zh-HK');
  const data = await fixture();
  const { db, store } = data;
  t.after(() => db.close());
  await order(data);
  await order(data);
  const currency = await store.getShopCurrency();
  await store.saveShopCurrency(currency.shopId, currency.revision, 'TWD');
  const screen = ui({ store, pro: { hasPro: false } });
  const render = screen.mount(screen.load('app/(tabs)/shop.tsx').default);
  render();
  await settle();
  let tree = render();
  const gear = find(tree, node => node.props.accessibilityLabel === '設定');
  assert.equal(gear.props.accessibilityRole, 'button');
  assert.ok(gear.props.style({ pressed: false }).some(style => style?.minHeight === 44 && style.minWidth === 44));
  const sections = React.Children.toArray(find(tree, node => node.type === 'ScrollView').props.children);
  const plan = sections.at(-1);
  assert.equal(plan.type?.name, 'ShopPlanCard');
  assert.match(content(sections.at(-2)), /常用商品庫/);
  const renderPlan = screen.mount(plan.type, plan.props);
  renderPlan();
  await settle();
  assert.match(content(renderPlan()), /本月已建立 2 \/ 15 張訂單/);
  const field = label => find(tree, node => node.props.label === label).props;
  field('店舖名稱').onChangeText('仍未儲存的名稱');
  field('店舖簡介（選填）').onChangeText('仍未儲存的簡介');
  gear.props.onPress();
  assert.deepEqual(screen.paths, ['/settings']);
  const header = screen.load('src/ui/editorial.tsx').TaskHeader;
  const settingHeader = screen.mount(header, {
    options: { title: '設定' }, back: {}, navigation: { canGoBack: () => true, goBack: () => screen.paths.pop() },
  })();
  find(settingHeader, node => node.props.accessibilityLabel === '返回').props.onPress();
  assert.deepEqual(screen.paths, []);
  tree = render();
  assert.equal(field('店舖名稱').value, '仍未儲存的名稱');
  assert.equal(field('店舖簡介（選填）').value, '仍未儲存的簡介');
  assert.equal((await store.getShop()).name, '小滿手作');
  assert.match(content(tree), /TWD 新台幣/);
  for (const label of ['管理收款方式及官方二維碼', '預設貨幣，TWD 新台幣', '管理常用商品名稱與預設單價']) {
    find(tree, node => node.props.accessibilityLabel === label).props.onPress();
  }
  assert.deepEqual(screen.paths, ['/shop/payments', '/shop/currency', '/shop/products']);
  assert.doesNotMatch(content(tree), /語言|備份與還原|本機資料，無需登入/);
  assert.equal(find(tree, node => ['PrivacyPolicyLink', 'SupportLink'].includes(node.type?.name)), undefined);
  await i18n.language.select('en');
  assert.ok(find(render(), node => node.props.accessibilityLabel === 'Settings'));
});

test('[B2C page adapters] settings group order, language updates, unchanged child routes and legal destinations', async () => {
  await translations('system', 'en-HK');
  const screen = ui();
  const render = screen.mount(screen.load('app/settings/index.tsx').default);
  let tree = render();
  assert.deepEqual([...tree.props.edges], ['left', 'right', 'bottom']);
  assert.deepEqual(elements(tree).filter(node => node.type?.name === 'SectionHeading').map(node => node.props.title), [
    'General', 'Data & backup', 'About & support',
  ]);
  assert.match(content(tree), /Follow system/);
  assert.match(content(tree), /delet/i);
  assert.doesNotMatch(content(tree), /OrderMori Pro|15 orders/);
  assert.equal(find(tree, node => node.type?.name === 'ShopPlanCard'), undefined);
  button(tree, 'Language').props.onPress();
  button(tree, i18n.tr('備份與還原')).props.onPress();
  assert.deepEqual(screen.paths, ['/shop/language', '/shop/backup']);
  const showLinks = async () => {
    for (const name of ['PrivacyPolicyLink', 'SupportLink']) {
      const link = find(tree, node => node.type?.name === name).type();
      const target = screen.mount(link.type, link.props)();
      assert.equal(target.props.accessibilityRole, 'link');
      target.props.onPress();
    }
    await settle();
  };
  await showLinks();
  await i18n.language.select('zh-HK');
  tree = render();
  assert.match(content(tree), /繁體中文（香港）/);
  assert.match(content(tree), /刪除 App 將移除本機資料。/);
  assert.deepEqual(elements(tree).filter(node => node.type?.name === 'SectionHeading').map(node => node.props.title), [
    '一般設定', '資料與備份', '關於與支援',
  ]);
  await showLinks();
  const config = require('../config/release.json');
  assert.deepEqual(screen.opened, [config.privacyPolicyUrlEn, config.supportUrlEn, config.privacyPolicyUrl, config.supportUrl]);
  for (const locale of ['zh-HK', 'en']) {
    await i18n.language.select(locale);
    if (locale === 'en') assert.match(content(render()), /English/);
    const root = screen.mount(screen.load('app/_layout.tsx').default)();
    assert.equal(find(root, node => node.props.name === 'settings/index').props.options.title, locale === 'en' ? 'Settings' : '設定');
    const tabs = screen.mount(screen.load('app/(tabs)/_layout.tsx').default)();
    assert.deepEqual(elements(tabs).filter(node => node.type === 'TabScreen').map(node => node.props.name), ['index', 'shop']);
  }
});

test('[B2C page adapters] real card wiring refreshes quota and entitlement, retains rules and reaches the existing purchase actions', async () => {
  await translations('zh-HK');
  const pro = { hasPro: false, product: { displayPrice: 'TEST' }, status: 'free' };
  const actions = [];
  const changes = { version: 0, entitlements: {
    refresh: async () => ({ unlimited: true }), purchase: () => actions.push('purchase'), restore: () => actions.push('restore'),
  } };
  const pending = [];
  const store = { getQuota: () => new Promise(resolve => pending.push(resolve)) };
  const screen = ui({ store, pro, changes });
  const render = screen.mount(screen.load('src/ui/ShopPlanCard.tsx').ShopPlanCard);
  assert.match(content(render()), /— \/ 15/);
  pending[0]({ used: 6, limit: 15 });
  await settle();
  let tree = render();
  assert.match(content(tree), /本月已建立 6 \/ 15 張訂單/);
  assert.ok(find(tree, node => node.props.style?.[1]?.width === '40%'));
  assert.match(content(tree), /升級 Pro，解鎖無限開單。/);
  const rules = button(tree, '免費額度規則');
  assert.equal(rules.props.accessibilityState.expanded, false);
  rules.props.onPress();
  tree = render();
  assert.equal(button(tree, '免費額度規則').props.accessibilityState.expanded, true);
  assert.match(content(tree), /取消、刪除及退款不退還當月額度。/);
  assert.match(content(tree), /每月 1 日重新計算/);
  button(tree, 'OrderMori Pro').props.onPress();
  for (const version of [1, 2]) { changes.version = version; render(); }
  pending[2]({ used: 9, limit: 15 });
  await settle();
  pending[1]({ used: 7, limit: 15 });
  await settle();
  assert.match(content(render()), /9 \/ 15/);
  await i18n.language.select('en');
  assert.match(content(render()), /9 of 15 orders used this month/);
  assert.match(content(render()), /Hong Kong time/);
  assert.match(content(render()), /Upgrade to Pro for unlimited orders/);
  pro.hasPro = true;
  tree = render();
  assert.match(content(tree), /Unlocked · Unlimited orders/);
  assert.doesNotMatch(content(tree), /15 orders|Upgrade to Pro|Free allowance rules/);
  assert.equal(find(tree, node => node.props.style?.[1]?.width === '60%'), undefined);
  button(tree, 'OrderMori Pro').props.onPress();
  assert.deepEqual(screen.paths, ['/shop/pro', '/shop/pro']);
  const renderPro = screen.mount(screen.load('app/shop/pro.tsx').default);
  title(renderPro(), i18n.tr('恢復購買')).props.onPress();
  pro.hasPro = false;
  title(renderPro(), i18n.tr`永久解鎖 · ${pro.product.displayPrice}`).props.onPress();
  assert.deepEqual(actions, ['restore', 'purchase']);
});
