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
function ui({ store, pro, changes, alerts = [], backup, orderId, mode, devicePreferences } = {}) {
  const paths = [], opened = [];
  const router = { push: path => paths.push(path), replace: path => paths.splice(-1, 1, path) };
  let hooks;
  const native = Object.fromEntries(['Modal', 'Switch', 'Pressable', 'ScrollView', 'Text', 'View', 'TextInput', 'KeyboardAvoidingView'].map(name => [name, name]));
  const platform = {
    react: {
      ...React,
      useMemo: compute => compute(),
      useCallback: callback => callback,
      useEffect: (...args) => hooks.effect(...args),
      useRef: current => hooks.value(() => ({ current })),
      useState: initial => {
        const slot = hooks.value(() => ({ current: typeof initial==='function'?initial():initial }));
        return [slot.current, value => { slot.current = typeof value === 'function' ? value(slot.current) : value; }];
      },
    },
    'expo-crypto': { randomUUID:()=>crypto.randomUUID() },
    'react-native': { ...native, Share:{share:async payload=>{opened.push(payload);return {action:'dismissedAction'};}}, AppState:{currentState:'active',addEventListener:()=>({remove(){}})}, Keyboard:{dismiss:()=>{}}, FlatList:'FlatList', ActivityIndicator:'ActivityIndicator',
      ActionSheetIOS:{showActionSheetWithOptions:(...args)=>alerts.push(args)}, Alert: { alert: (...args) => alerts.push(args) }, Platform: { OS: 'ios' }, StyleSheet: { create: value => value, hairlineWidth: 1 },
      useWindowDimensions: () => ({ fontScale: 2 }), Linking: { openURL: async url => { opened.push(url); } } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ bottom: 34 }) },
    'expo-router': { useFocusEffect: fn=>hooks.effect(fn,[]), usePreventRemove:()=>{}, useLocalSearchParams: () => ({id:orderId,mode}), useRouter: () => router, Stack: { Screen: 'StackScreen' }, Tabs: { Screen: 'TabScreen' } },
    'expo-status-bar': { StatusBar: 'StatusBar' },
    'expo-constants': { expoConfig: { extra: { legal: require('../config/release.json') } } },
    '@expo/vector-icons/Ionicons': 'Ionicons',
  };
  const load = file => {
    if (!modules.has(file)) modules.set(file, ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
    }).outputText);
    const exports = {};
    runInNewContext(modules.get(file), { React, exports, setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0,clearInterval:()=>{}, require(name) {
      if (Object.hasOwn(platform, name)) return platform[name];
      if (name.endsWith('/i18n')) return i18n;
      if (name.endsWith('/i18n/react')) return { devicePreferences, useLanguage: () => i18n.language, LanguageProvider: 'LanguageProvider' };
      if (name.endsWith('/backupNative')) return backup;
      if (name.endsWith('/AppProvider')) return { useApp: () => ({ store, restoreData:backup?.restoreData, version: changes?.version }), AppProvider: 'AppProvider' };
      if (name.endsWith('/usePro')) return { usePro: () => pro };
      if (name.endsWith('/proNative')) return { proEntitlements: changes?.entitlements };
      if (name.endsWith('/CurrencyChoices')) return {CurrencyChoices:'CurrencyChoices'};
      if (name.endsWith('/Customers')) return load('src/ui/Customers.tsx');
      if (name.endsWith('/ShippingNoticeAction')) return load('src/ui/ShippingNoticeAction.tsx');
      if (name.endsWith('/OrderLogistics')) return load('src/ui/OrderLogistics.tsx');
      if (name.endsWith('/paymentClipboardNative')) return {loadNativeClipboardWriter:()=>async text=>{opened.push(text);return true;}};
      if (name.endsWith('/OrderCosts')) return load('src/ui/OrderCosts.tsx');
      if (name.endsWith('/OrderBatch')) return load('src/ui/OrderBatch.tsx');
      if (name.endsWith('/OrderManagement')) return load('src/ui/OrderManagement.tsx');
      for (const component of ['OrderPaymentSection','ProductEditorModal','PaymentRequestActions']) {
        if (name.endsWith('/'+component)) return { [component]:component };
      }
      if (name.endsWith('/common')) return { s: {}, dateText: String, shippingText:{}, statusText:{}, color: require('../src/ui/theme.ts').color, Loading: 'Loading', ErrorNotice: 'ErrorNotice' };
      const path = resolve(dirname(file), name);
      return /(?:editorial|WhatsNew|BusinessDates|ShopPlanCard|PrivacyPolicyLink)$/.test(path) ? load(path + '.tsx') : require(path + '.ts');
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
    assert.equal(find(tabs,node=>node.props.name==='shop').props.options.title,locale==='en'?'Shop':'店舖');
    assert.deepEqual(elements(tabs).filter(node => node.type === 'TabScreen').map(node => node.props.name), ['index', 'batches', 'customers', 'business', 'shop']);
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

test('[A2] bilingual setting toggles SQLite tracking without changing historical rows',async t=>{
  const f=await fixture();
  t.after(()=>f.db.close());
  const id=await order(f);
  await translations('en');
  const screen=ui({store:f.store});
  const render=screen.mount(screen.load('app/settings/index.tsx').ArrivalSetting);
  render(); await settle();
  const toggle=()=>find(render(),n=>n.type==='Switch').props;
  assert.equal(toggle().accessibilityLabel,'Item Arrival Tracking');
  assert.equal(toggle().value,false);
  await toggle().onValueChange(true);
  assert.equal(toggle().value,true);
  assert.equal((await f.store.getOrderArrivals(id)).untracked,1);
  await i18n.language.select('zh-HK');
  assert.equal(toggle().accessibilityLabel,'商品到貨追蹤');
  await toggle().onValueChange(false);
  assert.equal(await f.store.getArrivalSummaries(),null);
});

test('[A2] internal note editor preserves conflicting text and explicitly reloads or clears',async t=>{
  const f=await fixture(), alerts=[];
  t.after(()=>f.db.close());
  await translations('zh-HK');
  const id=await order(f), screen=ui({store:f.store,alerts});
  const render=screen.mount(screen.load('src/ui/OrderManagement.tsx').InternalNote,{id,canEdit:true});
  render(); await settle();
  const action=()=>find(render(),n=>n.type?.name==='SectionHeading').props.right.props;
  action().onPress();
  const field=()=>find(render(),n=>n.props.multiline).props;
  field().onChangeText('🌿'.repeat(501));
  assert.equal(title(render(),'儲存備註').props.disabled,true);
  field().onChangeText('local\ntext');
  await f.store.saveOrderInternalNote(id,1,0,'remote');
  title(render(),'儲存備註').props.onPress(); await settle();
  assert.equal(field().value,'local\ntext');
  assert.equal((await f.store.getOrderInternalNote(id)).content,'remote');
  title(render(),'捨棄輸入並重新讀取').props.onPress(); await settle();
  assert.equal(field().value,'remote');
  title(render(),'清空備註').props.onPress();
  title(render(),'儲存備註').props.onPress();
  assert.equal((await f.store.getOrderInternalNote(id)).content,'remote');
  alerts.pop()[2].find(a=>a.style==='destructive').onPress(); await settle();
  assert.equal((await f.store.getOrderInternalNote(id)).content,'');
  action().onPress();
  field().onChangeText('saved');
  title(render(),'儲存備註').props.onPress(); await settle();
  assert.equal((await f.store.getOrderInternalNote(id)).content,'saved');
});

test('[A2] existing product row starts tracking and requires explicit correction after fulfillment',async t=>{
  const f=await fixture(), alerts=[], changes={version:0};
  t.after(()=>f.db.close());
  await translations('zh-HK');
  const id=await order(f), s=f.store, screen=ui({store:s,alerts,changes});
  const {useArrivalControls}=screen.load('src/ui/OrderManagement.tsx');
  let detail=await s.getOrder(id);
  const render=screen.mount(()=>useArrivalControls(id,detail.order));
  const refresh=async()=>{ changes.version++; render(); await s.getShopArrivalSettings(); await settle(); return render(); };
  const item=detail.items[0];
  assert.equal((await refresh()).row(item),null);
  await s.saveShopArrivalSettings(detail.order.shop_id,0,true);
  title((await refresh()).header,'開始追蹤本單').props.onPress(); await settle();
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  detail=await s.getOrder(id);
  const row=(await refresh()).row(item);
  assert.match(content(row),/未到貨/);
  row.props.onPress();
  alerts.pop()[2].find(a=>a.text==='已到貨').onPress();
  assert.equal((await s.getOrderArrivals(id)).pending,1);
  alerts.pop()[2].find(a=>a.text==='確認更正').onPress(); await settle();
  assert.equal((await s.getOrderArrivals(id)).arrived,1);
  await s.changeStatus(id,3,'refund','full');
  detail=await s.getOrder(id);
  const refunded=await refresh();
  assert.equal(refunded.row(item).props.onPress,undefined);
  assert.equal(refunded.canEditNote,true);
});

test('[A2 FIX1] detail bar uses item counts and keeps untracked items distinct in both languages',async()=>{
  const {ArrivalProgress}=ui().load('src/ui/OrderManagement.tsx');
  const render=summary=>ArrivalProgress({summary});
  const summary={total:7,arrived:3,pending:1,out_of_stock:1,untracked:2};
  await translations('zh-HK');
  const tree=render(summary);
  assert.match(content(tree),/到貨進度已到貨 3未到貨 1斷貨 1未追蹤 2/);
  const weights=node=>elements(node).filter(n=>n.props.style?.flex).map(n=>n.props.style.flex);
  assert.deepEqual(weights(tree),[3,1,1,2]);
  const historical=render({total:4,untracked:4,pending:0,arrived:0,out_of_stock:0});
  assert.equal(content(historical),'未追蹤到貨');
  assert.deepEqual(weights(historical),[]);
  await i18n.language.select('en');
  const completed=render({total:3,arrived:3,pending:0,out_of_stock:0,untracked:0});
  assert.match(content(completed),/Arrival progressArrived 3Pending 0Out of stock 0/);
  assert.deepEqual(weights(completed),[3]);
  await i18n.language.select('zh-HK');
});

test('[A2 FIX1] tracked pills have a 44pt target and hide when tracking is disabled',async t=>{
  const f=await fixture(), changes={version:0};
  t.after(()=>f.db.close());
  const s=f.store, {shopId}=await s.getShopArrivalSettings();
  await s.saveShopArrivalSettings(shopId,0,true);
  const id=await order(f), detail=await s.getOrder(id), item=detail.items[0];
  const screen=ui({store:s,changes});
  const {useArrivalControls}=screen.load('src/ui/OrderManagement.tsx');
  const render=screen.mount(()=>useArrivalControls(id,detail.order));
  const refresh=async()=>{changes.version++;render();await s.getShopArrivalSettings();return render();};
  const colors=new Set();
  let revision=1;
  for (const status of ['pending','arrived','out_of_stock']) {
    if (status!=='pending') await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},item.id,revision++,status);
    const controls=await refresh(), button=controls.row(item);
    assert.equal(controls.enabled,true);
    assert.ok(button.props.style({pressed:false})[0].minHeight>=44);
    assert.ok(find(button,n=>n.props.name==='chevron-down'));
    colors.add(button.props.children.props.style[1].backgroundColor);
  }
  assert.equal(colors.size,3);
  assert.ok([...colors].every(value=>typeof value==="string"));
  await s.saveShopArrivalSettings(shopId,1,false);
  const hidden=await refresh();
  assert.equal(hidden.enabled,false);
  assert.equal(hidden.row(item),null);
  assert.equal(hidden.canEditNote,true);
});

test('[A2 FIX2] detail header centers title, routes Edit and removes the action after permanent lock', async t => {
  const f = await fixture(), changes = {version:0};
  t.after(()=>f.db.close());
  await translations('zh-HK');
  const id = await order(f);
  const screen = ui({store:f.store,orderId:id,changes});
  const detail = screen.mount(screen.load('app/order/[id].tsx').default);
  const header = screen.load('src/ui/editorial.tsx').TaskHeader;
  const options = () => find(detail(),node=>node.type==='StackScreen').props.options;
  const refresh = async () => { changes.version++; detail(); await f.store.getShopArrivalSettings(); await settle(); };
  await refresh();
  assert.equal(title(detail(),'修改訂單'),undefined);
  assert.equal(content(options().headerRight()),'編輯');
  await i18n.language.select('en');
  const bar = screen.mount(header,{route:{name:'order/[id]'},options:{...options(),title:'Order details'}})();
  const [left,center,right] = bar.props.children[0].props.children;
  assert.equal(left.props.style[0].width,right.props.style[0].width);
  assert.equal(center.props.style.textAlign,'center');
  const edit = button(right,'Edit');
  const target = edit.props.style({pressed:false})[0];
  assert.ok(target.minWidth>=44 && target.minHeight>=44);
  edit.props.onPress();
  assert.equal(screen.paths[0].pathname,'/order/edit/[id]');
  assert.equal(screen.paths[0].params.id,id);
  await f.store.changeStatus(id,1,'mark_paid','');
  await refresh();
  assert.equal(options().headerRight(),null);
  await f.store.changeStatus(id,2,'correct_payment','mistake');
  await refresh();
  assert.equal(options().headerRight(),null);
  await i18n.language.select('zh-HK');
});

test('[A3] completed order batch confirms pending count before writing and hides when done',async t=>{
  const f=await fixture(), alerts=[], changes={version:0}, s=f.store;
  t.after(()=>f.db.close());
  await translations('zh-HK');
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  const id=await order(f,{count:3});
  await s.setItemArrivalStatus({orderId:id,orderRevision:1,settingsRevision:1},(await s.getOrder(id)).items[0].id,1,'out_of_stock');
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  const screen=ui({store:s,alerts,changes}),detail=await s.getOrder(id);
  const {useArrivalControls,ArrivalProgress}=screen.load('src/ui/OrderManagement.tsx');
  const render=screen.mount(()=>useArrivalControls(id,detail.order));
  async function button(){
    changes.version++; render(); await s.getShopArrivalSettings(); await settle();
    return title(ArrivalProgress(find(render().header,n=>n.type===ArrivalProgress).props),'批量到貨');
  }
  (await button()).props.onPress();
  const [heading,message,actions]=alerts.pop();
  assert.equal(heading,'更正到貨紀錄？');
  assert.match(message,/2 項未到貨/);
  assert.equal((await s.getOrderArrivals(id)).pending,2);
  actions.find(a=>a.text==='確認更正').onPress();
  await settle();
  assert.equal(await button(),undefined);
  assert.equal((await s.getOrderArrivals(id)).arrived,2);
});

test('[A3] list menu combines filters, provides empty state and clears selection when tracking turns off',async t=>{
  const f=await fixture(), alerts=[], changes={version:0}, s=f.store;
  t.after(()=>f.db.close());
  await translations('zh-HK');
  await order(f);
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  const id=await order(f);
  const screen=ui({store:s,alerts,changes,pro:{hasPro:false}});
  const render=screen.mount(screen.load('app/(tabs)/index.tsx').default);
  const list=()=>find(render(),n=>n.type==='FlatList').props;
  async function refresh(){
    changes.version++; render(); await s.getShopArrivalSettings(); await settle();
    return list();
  }
  const button=()=>find(list().ListHeaderComponent,n=>n.props.accessibilityLabel==='到貨篩選');
  assert.equal((await refresh()).data.length,2);
  button().props.onPress();
  const [menu,select]=alerts.pop();
  assert.deepEqual([...menu.options],['全部到貨狀態','有未到貨商品','部分到貨','全部到貨','有斷貨商品','未追蹤','取消']);
  select(3);
  assert.equal(list().data.length,0);
  assert.match(content(list().ListEmptyComponent),/沒有符合的訂單/);
  button().props.onPress(); alerts.pop()[1](1);
  assert.deepEqual(list().data.map(o=>o.id),[id]);
  await s.saveShopArrivalSettings('synthetic-shop',1,false);
  assert.equal((await refresh()).data.length,2);
  assert.equal(button(),undefined);
  await s.saveShopArrivalSettings('synthetic-shop',2,true);
  assert.equal((await refresh()).data.length,2);
  assert.equal(button().props.accessibilityState.selected,false);
});

test('[A3] restore UI shows counts in both languages and only confirms the selected preview',async()=>{
  const alerts=[],calls=[],released=[];
  const impact={arrivals:{removed:3,replaced:2},notes:{removed:1,replaced:0},settings:{removed:0,replaced:1},total:7};
  const preview={impact,token:'one'};
  const screen=ui({alerts,backup:{
    backupLastCreated:async()=>null,chooseBackup:async()=>preview,
    releaseBackup:async p=>{if(p) released.push(p);},restoreData:(...args)=>calls.push(args),
  }});
  await translations('zh-HK');
  const render=screen.mount(screen.load('app/shop/backup.tsx').default);
  title(render(),'從備份還原').props.onPress(); await settle();
  assert.match(content(render()),/到貨紀錄：刪除 3，覆寫 2/);
  title(render(),'檢查並確認還原').props.onPress();
  const [,warning,actions]=alerts.pop();
  assert.match(warning,/內部備註：刪除 1，覆寫 0/);
  assert.match(warning,/追蹤設定：刪除 0，覆寫 1/);
  assert.ok(actions.some(a=>a.style==='cancel'));
  title(render(),'取消還原').props.onPress();
  actions.find(a=>a.style==='destructive').onPress();
  assert.deepEqual(calls,[]);
  assert.deepEqual(released,[preview]);
  title(render(),'從備份還原').props.onPress(); await settle();
  await translations('en');
  assert.match(content(render()),/Arrival records: delete 3, overwrite 2/);
  await translations('zh-HK');
  title(render(),'檢查並確認還原').props.onPress();
  alerts.pop()[2].find(a=>a.style==='destructive').onPress();
  assert.deepEqual(calls,[[preview,true]]);
});

test('[131] cancelled order actions use bilingual confirmation sheets, allow backing out and refresh after restore',async t=>{
  const f=await fixture(),changes={version:0},s=f.store,id=await order(f);
  t.after(()=>f.db.close());
  await s.changeStatus(id,1,'cancel','');
  await translations('zh-HK');
  const screen=ui({store:s,orderId:id,changes}),render=screen.mount(screen.load('app/order/[id].tsx').default);
  const refresh=async()=>{changes.version++;render();await s.getShopArrivalSettings();await settle();return render();};
  const sheet=()=>find(render(),n=>n.type==='Modal'&&n.props.visible);
  title(await refresh(),'移除訂單').props.onPress();
  assert.match(content(sheet()),/已用額度不會退還/);
  title(sheet(),'返回，不更改').props.onPress();
  assert.equal((await s.getOrder(id)).order.revision,2);
  await translations('en');
  title(render(),'Restore Order').props.onPress();
  title(sheet(),'Restore Order').props.onPress();
  await settle();
  assert.equal((await s.getOrder(id)).order.order_status,'active');
  assert.equal(title(await refresh(),'Remove Order'),undefined);
  await s.changeStatus(id,3,'mark_paid','');
  await s.changeStatus(id,4,'correct_payment','mistake');
  await s.changeStatus(id,5,'cancel','');
  assert.equal(title(await refresh(),'Restore Order'),undefined);
  assert.equal(title(render(),'Remove Order'),undefined);
  await translations('zh-HK');
});

test('[140] customers tab replaces the home shortcut and quick creation returns an explicit selection in both languages',async t=>{
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  for(const locale of ['zh-HK','en']){
    await translations(locale);
    const screen=ui({store:s,changes:{version:0},pro:{hasPro:false}});
    const home=screen.mount(screen.load('app/(tabs)/index.tsx').default);
    const list=find(home(),n=>n.type==='FlatList');
    const zh=locale==='zh-HK';
    assert.ok(!elements(list.props.ListHeaderComponent).some(n=>n.props.title===(zh?'客戶管理':'Customers')));
    const tabs=screen.mount(screen.load('app/(tabs)/_layout.tsx').default)();
    assert.equal(find(tabs,n=>n.props.name==='customers').props.options.title,zh?'客戶':'Customers');
    const {CustomerDirectory,CustomerForm}=screen.load('src/ui/Customers.tsx');
    let selected;
    const picker=screen.mount(CustomerDirectory,{select:row=>{selected=row;},close:()=>{},initialName:'Buyer'});
    title(picker().props.ListHeaderComponent,zh?'新增客戶':'Add customer').props.onPress();
    const editor=screen.mount(CustomerForm,picker().props);
    title(editor(),zh?'儲存客戶':'Save customer').props.onPress();
    await s.getShopArrivalSettings(); await settle();
    assert.equal(selected.name,'Buyer');
    assert.equal((await s.getCustomer(selected.id)).orders.length,0);
  }
  await translations('zh-HK');
});

test('[140 A2] bilingual prepayment review needs confirmation and double taps post only once',async t=>{
  for(const locale of ['zh-HK','en']){
    const f=await fixture(),s=f.store,alerts=[],changes={version:0};
    t.after(()=>f.db.close());
    const c=await s.saveCustomer({name:'Buyer'});
    await translations(locale);
    const screen=ui({store:s,orderId:c.id,changes,alerts});
    const page=screen.mount(screen.load('app/customers/prepayments.tsx').default);
    page(); await s.getShopArrivalSettings(); await settle();
    const header=()=>find(page(),n=>n.type==='FlatList').props.ListHeaderComponent;
    const zh=locale==='zh-HK';
    assert.equal(title(header(),zh?'登記退回預付款':'Record refund').props.disabled,true);
    title(header(),zh?'登記收到預付款':'Record prepayment').props.onPress();
    const sheet=find(page(),n=>n.type.name==='PostingSheet'),form=screen.mount(sheet.type,sheet.props);
    find(form(),n=>n.props.keyboardType==='decimal-pad').props.onChangeText('12.34');
    find(form(),n=>n.props.maxLength===10).props.onChangeText('2026-10-01');
    assert.match(content(form()),/HK\$12\.34/);
    title(form(),zh?'前一天':'Prev day').props.onPress();
    assert.equal(find(form(),n=>n.props.maxLength===10).props.value,'2026-09-30');
    title(form(),zh?'後一天':'Next day').props.onPress();
    assert.equal(find(form(),n=>n.props.maxLength===10).props.value,'2026-10-01');
    const review=()=>title(form(),zh?'核對交易':'Review transaction').props.onPress();
    review();
    const [,message,buttons]=alerts.pop();
    assert.match(message,/Buyer/);
    assert.match(message,/HKD.*12\.34/);
    assert.ok(buttons.some(b=>b.style==='cancel'));
    const account=async()=> (await s.getPrepayments(c.id)).accounts[0];
    assert.equal((await account()).balance,0);
    review();
    const confirm=alerts.pop()[2].find(b=>b.onPress);
    confirm.onPress(); confirm.onPress();
    await settle();
    const result=await account();
    assert.equal(result.balance,1234);
    assert.equal(result.entries.length,1);
  }
  await translations('zh-HK');
});

test('[A4] overview navigation, month, currency and cost editor in both languages',async t=>{
  const f=await fixture(),s=f.store,id=await order(f);
  t.after(()=>f.db.close());
  const {order:row}=await s.getCurrencyOrder(id);
  for(const locale of ['zh-HK','en']){
    await translations(locale);
    const alerts=[],screen=ui({alerts,store:s,changes:{version:0},pro:{hasPro:false}});
    const home=screen.mount(screen.load('app/(tabs)/index.tsx').default);
    const zh=locale==='zh-HK';
    const headerNodes=elements(find(home(),n=>n.type==='FlatList').props.ListHeaderComponent);
    assert.ok(!headerNodes.some(n=>n.props.title===(zh?'經營概況':'Business Overview')));
    const tabs=screen.mount(screen.load('app/(tabs)/_layout.tsx').default)();
    assert.equal(find(tabs,n=>n.props.name==='business').props.options.title,zh?'經營':'Business');
    const business=screen.mount(screen.load('app/(tabs)/business.tsx').default);
    const header=()=>find(business(),n=>n.type==='FlatList').props.ListHeaderComponent;
    find(header(),n=>n.props.accessibilityLabel===(zh?'日期範圍':'Date range')).props.onPress();
    const sheetDates=find(business(),n=>n.type.name==='BusinessDates');
    const dates=screen.mount(sheetDates.type,sheetDates.props);
    button(dates(),zh?'上月':'Last month').props.onPress();
    button(dates(),zh?'自訂':'Custom').props.onPress();
    assert.equal(title(dates(),zh?'下個月':'Next').props.disabled,false);
    title(dates(),zh?'上個月':'Previous').props.onPress();
    title(dates(),zh?'套用':'Apply').props.onPress();
    title(header(),'HKD').props.onPress();
    const [menu,select]=alerts.pop();
    select(menu.options.indexOf('JPY'));
    assert.ok(title(header(),'JPY'));
    const {OrderCosts}=screen.load('src/ui/OrderCosts.tsx');
    const cost=screen.mount(OrderCosts,{order:row,valid:true,items:(await s.getCurrencyOrder(id)).items});
    cost();
    await s.getShopArrivalSettings(); await settle();
    const edit=zh?'記錄成本':'Edit costs';
    const action=title(cost(),zh?'成本及利潤':'Costs & profit').props.right;
    assert.equal(action.props.title,edit);
    action.props.onPress();
    const sheet=find(cost(),n=>n.type.name==='CostEditor');
    const form=screen.mount(sheet.type,sheet.props);
    const fields=elements(form()).filter(n=>n.props.keyboardType==='decimal-pad');
    assert.equal(fields.length,2);
    fields[0].props.onChangeText('18.25');
    fields[1].props.onChangeText('0');
    await title(form(),zh?'儲存成本':'Save costs').props.onPress();
    assert.equal((await s.getOrderCosts(id)).goods,1825);
  }
  await translations('zh-HK');
});

test('[A4] cost and internal note sections have distinct stable keys on order detail',async t=>{
  const f=await fixture(),changes={version:0};
  t.after(()=>f.db.close());
  const id=await order(f);
  const screen=ui({store:f.store,orderId:id,changes});
  const render=screen.mount(screen.load('app/order/[id].tsx').default);
  const keys=async()=>{
    render();
    await f.store.getShopArrivalSettings();
    await settle();
    return elements(render()).filter(n=>['OrderCosts','InternalNote'].includes(n.type.name)).map(n=>n.key);
  };
  const before=await keys();
  assert.equal(before.length,2);
  assert.ok(before.every(key=>key?.includes(id)));
  assert.equal(new Set(before).size,2);
  changes.version++;
  assert.deepEqual(await keys(),before);
});

test('[A5] conflicted backup offers cancellation but no override in either language',async()=>{
  const calls=[],released=[];
  const preview={token:'conflict',blockedReason:'備份缺少本機已確認的預付款交易或紀錄有衝突，無法還原。'};
  const screen=ui({backup:{backupLastCreated:async()=>null,chooseBackup:async()=>preview,
    releaseBackup:async p=>{if(p)released.push(p);},restoreData:()=>calls.push('restore')}});
  for(const locale of ['zh-HK','en']){
    await translations(locale);
    const render=screen.mount(screen.load('app/shop/backup.tsx').default);
    const zh=locale==='zh-HK';
    title(render(),i18n.tr('從備份還原')).props.onPress(); await settle();
    const tree=render();
    assert.equal(title(tree,i18n.tr('檢查並確認還原')),undefined);
    assert.match(find(tree,n=>n.type==='ErrorNotice').props.message,zh?/缺少本機已確認/:/Restore blocked/);
    title(tree,i18n.tr('取消還原')).props.onPress();
  }
  assert.equal(released.length,2);
  assert.deepEqual(calls,[]);
  await translations('zh-HK');
});

test('[UI 140] customer directory and profile expose balances and edit navigation',async t=>{
  await translations('zh-HK');
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  const c=await s.saveCustomer({name:'Buyer'});
  await s.recordPrepayment({customerId:c.id,shopId:c.shop_id,customerRevision:c.revision,currency:'HKD',
    revision:0,kind:'deposit',amount:'31',date:'2026-10-01',requestId:f.newId(),note:''});
  const screen=ui({store:s,changes:{version:0},orderId:c.id});
  const list=screen.mount(screen.load('src/ui/Customers.tsx').CustomerDirectory,{});
  list(); await s.getShopArrivalSettings(); await settle();
  const row=list().props.renderItem({item:c});
  assert.match(content(row),/HK\$31\.00/);
  row.props.onPress();
  assert.equal(screen.paths[0].params.id,c.id);
  const profile=screen.mount(screen.load('app/customers/[id].tsx').default);
  profile(); await s.getShopArrivalSettings(); await settle();
  const header=find(profile(),n=>n.type==='FlatList').props.ListHeaderComponent;
  assert.match(content(header),/HK\$31\.00/);
  assert.doesNotMatch(content(header),/HKD · HK\$/);
  const edit=find(profile(),n=>n.type==='StackScreen').props.options.headerRight();
  assert.equal(edit.props.title,'編輯');
  edit.props.onPress();
  assert.ok(find(profile(),n=>n.type.name==='CustomerForm'));
});

test('[UI 140] missing cost filter excludes explicit zero costs and resets on currency change',async()=>{
  await translations('zh-HK');
  const store={getBusinessOverview:async(currency,range)=>({currency,range,sales:200,refund:0,net:200,
    goods:null,freight:0,earnings:null,margin:null,incomplete:1,settled:2,excluded:0,
    rows:[{id:'missing',earnings:null},{id:'zero-cost',earnings:100}]})};
  const alerts=[],screen=ui({alerts,store,changes:{version:0}});
  const render=screen.mount(screen.load('app/(tabs)/business.tsx').default);
  const list=()=>find(render(),n=>n.type==='FlatList').props;
  list(); await settle();
  assert.equal(list().data.length,2);
  button(list().ListHeaderComponent,'1 張訂單待補成本').props.onPress();
  assert.deepEqual(list().data.map(row=>row.id),['missing']);
  const row=list().renderItem({item:list().data[0]});
  row.props.onPress();
  assert.equal(screen.paths[0].params.id,'missing');
  title(list().ListHeaderComponent,'HKD').props.onPress();
  alerts.pop()[1](3);
  list(); await settle();
  assert.equal(list().data.length,2);
});

test('[UI FIX2] custom calendar constrains end dates and applies only after confirmation',async()=>{
  await translations('zh-HK');
  const screen=ui();
  let saved;
  const picker=screen.mount(screen.load('src/ui/BusinessDates.tsx').BusinessDates,{
    today:'2027-01-02',selection:'month',close:()=>{},apply:value=>{saved=value;},
  });
  const day=date=>find(picker(),n=>n.props.accessibilityLabel===date);
  button(picker(),'自訂').props.onPress();
  assert.equal(day('2027-01-03').props.disabled,true);
  title(picker(),'上個月').props.onPress();
  day('2026-12-31').props.onPress();
  assert.equal(day('2026-12-30').props.disabled,true);
  assert.equal(day('2026-12-31').props.disabled,false);
  title(picker(),'下個月').props.onPress();
  day('2027-01-01').props.onPress();
  assert.equal(saved,undefined);
  title(picker(),'套用').props.onPress();
  assert.equal(saved.start,'2026-12-31');
  assert.equal(saved.end,'2027-01-01');
});

test('[UI FIX2] compact order statuses omit only active and retain cancellation',async()=>{
  await translations('zh-HK');
  const screen=ui();
  const {OrderStates}=screen.load('src/ui/editorial.tsx');
  const labels=(status,compact)=>elements(screen.mount(OrderStates,{compact,order:{
    order_status:status,payment_status:'unpaid',fulfillment_status:'pending',
  }})()).filter(n=>n.props.accessibilityLabel).map(n=>n.props.accessibilityLabel);
  assert.equal(labels('active',false).length,3);
  assert.deepEqual(labels('active',true),labels('active',false).slice(1));
  assert.deepEqual(labels('cancelled',true),labels('cancelled',false));
});

test('[160] first look is acknowledged only on display, then stays dismissed across restarts', async()=>{
  await translations('zh-HK');
  const values=new Map([['ordermori.whats-new.1.5','seen']]);
  const devicePreferences={getItem:async key=>values.get(key)??null,setItem:async(key,value)=>values.set(key,value)};
  const screen=ui({devicePreferences});
  const first=screen.mount(screen.load('src/ui/WhatsNew.tsx').FirstLook);
  assert.equal(first(),null);
  await settle();
  const sheet=first();
  assert.ok(sheet.props.automatic);
  const render=screen.mount(sheet.type,sheet.props);
  assert.equal(values.size,1);
  render().props.onShow();
  assert.equal(values.get('ordermori.whats-new.1.5'),'seen');
  assert.equal(values.get('ordermori.whats-new.1.6'),'seen');
  title(render(),'略過').props.onPress();
  assert.equal(first(),null);
  const restart=ui({devicePreferences});
  const again=restart.mount(restart.load('src/ui/WhatsNew.tsx').FirstLook);
  again(); await settle();
  assert.equal(again(),null);
});

test('[160] settings replays the bilingual guide and closes without navigation',async()=>{
  for(const locale of ['en','zh-HK']){
    await translations(locale);
    const screen=ui({devicePreferences:{setItem:async()=>{}}});
    const settings=screen.mount(screen.load('app/settings/index.tsx').default);
    const zh=locale==='zh-HK';
    for(let i=0;i<2;i++){
      button(settings(),zh?'新功能介紹':'What’s New').props.onPress();
      const sheet=find(settings(),n=>n.type.name==='WhatsNew');
      const guide=screen.mount(sheet.type,sheet.props)();
      guide.props.onShow();
      assert.match(content(guide),zh?/採購匯總/:/Purchase summary/);
      assert.match(content(guide),zh?/批次收支/:/Batch finances/);
      assert.match(content(guide),zh?/訂單通知/:/Order Summary/);
      assert.match(content(guide),zh?/商品到貨追蹤/:/Item Arrival Tracking/);
      assert.match(content(guide),zh?/可發貨／交付/:/Ready to fulfil/);
      title(guide,zh?'完成':'Done').props.onPress();
      assert.equal(find(settings(),n=>n.type.name==='WhatsNew'),undefined);
    }
    assert.deepEqual(screen.paths,[]);
  }
});

test('[150] preference failures do not block orders or repeat the guide in session',async()=>{
  await translations('en');
  const fail=async()=>{throw Error('unavailable');};
  const screen=ui({devicePreferences:{getItem:fail,setItem:fail}});
  const unavailable=screen.mount(screen.load('src/ui/WhatsNew.tsx').FirstLook);
  unavailable(); await settle();
  assert.equal(unavailable(),null);
  const writable=ui({devicePreferences:{getItem:async()=>null,setItem:fail}});
  const {FirstLook}=writable.load('src/ui/WhatsNew.tsx');
  const first=writable.mount(FirstLook);
  first(); await settle();
  const sheet=first(),guide=writable.mount(sheet.type,sheet.props)();
  guide.props.onShow();
  title(guide,'Get started').props.onPress();
  assert.equal(first(),null);
  const remount=writable.mount(FirstLook);
  remount(); await settle();
  assert.equal(remount(),null);
  await translations('zh-HK');
});

test('[150 A2] detail action opens a fresh draft once per tap and keeps concurrent drafts',async t=>{
  const f=await fixture(),s=f.store,id=await order(f),alerts=[];
  t.after(()=>f.db.close());
  await translations('zh-HK');
  const screen=ui({store:s,orderId:id,alerts,changes:{version:0}});
  const render=screen.mount(screen.load('app/order/[id].tsx').default);
  render(); await s.getShopArrivalSettings(); await settle();
  const action=title(render(),'複製訂單');
  await Promise.all([action.props.onPress(),action.props.onPress()]);
  assert.equal(screen.paths.length,1);
  await translations('en');
  await title(render(),'Duplicate order').props.onPress();
  assert.equal(alerts.length,0);
  assert.equal(screen.paths.length,2);
  assert.equal(new Set(screen.paths.map(p=>p.params.draftId)).size,2);
  for(const path of screen.paths) {
    assert.equal(path.pathname,'/order/new');
    assert.equal((await s.openCurrencyDraft(path.params.draftId)).input.buyer,'合成買家 Buyer');
  }
  await translations('zh-HK');
});

test('[150 A3] bilingual home opens a specific draft and confirms individual discard',async t=>{
  const f=await fixture(),s=f.store,alerts=[],changes={version:0};
  t.after(()=>f.db.close());
  const id=await order(f);
  const first=await s.copyOrderToDraft(id,1);
  const second=await s.copyOrderToDraft(id,1);
  await translations('zh-HK');
  const screen=ui({store:s,alerts,changes,pro:{hasPro:false}});
  const render=screen.mount(screen.load('app/(tabs)/index.tsx').default);
  render(); await s.listDrafts(); await settle();
  const header=()=>find(render(),n=>n.type==='FlatList').props.ListHeaderComponent;
  button(header(),'草稿（2）').props.onPress();
  await translations('en');
  assert.ok(button(header(),'Drafts (2)'));
  const list=elements(render()).filter(n=>n.type==='FlatList')[1].props;
  const row=key=>list.renderItem({item:list.data.find(d=>d.requestId===key)});
  find(row(second),n=>n.props.accessibilityLabel).props.onPress();
  const buttons=alerts.pop()[2];
  assert.ok(buttons.some(b=>b.style==='cancel'));
  buttons.find(b=>b.style==='destructive').onPress();
  assert.deepEqual((await s.listDrafts()).map(d=>d.requestId),[first]);
  button(row(first),'Buyer').props.onPress();
  assert.equal(screen.paths[0].params.draftId,first);
  await translations('zh-HK');
});

test('[150 A4] shipping editor hides recipient by default, copies only tracking and confirms clearing',async t=>{
  const f=await fixture(),s=f.store,alerts=[];
  t.after(()=>f.db.close());
  const id=await order(f);
  await translations('zh-HK');
  const screen=ui({store:s,alerts});
  const render=screen.mount(screen.load('src/ui/OrderLogistics.tsx').OrderLogistics,{order:(await s.getOrder(id)).order,valid:true});
  render();await settle();
  const action=()=>find(render(),n=>n.type?.name==='SectionHeading').props.right.props;
  assert.equal(action().title,'新增物流資料');
  action().onPress();
  const field=label=>find(render(),n=>n.props.label===label).props;
  field('物流公司').onChangeText('SF');
  field('運單號碼').onChangeText(' 00123 ');
  field('收件地址').onChangeText('Private flat');
  title(render(),'儲存物流資料').props.onPress();await settle();
  assert.equal((await s.getOrderLogistics(id)).tracking,'00123');
  assert.doesNotMatch(content(render()),/Private flat/);
  assert.match(content(render()),/SF · 00123/);
  const toggle=find(render(),n=>n.props.accessibilityLabel==='查看收件資料');
  assert.equal(content(toggle),'收件資料');
  assert.equal(toggle.props.accessibilityState.expanded,false);
  toggle.props.onPress();
  assert.match(content(render()),/Private flat/);
  await translations('en');
  const copy=find(render(),n=>n.props.accessibilityLabel==='Copy tracking number');
  assert.equal(content(copy),'');
  assert.ok(copy.props.style({pressed:false})[0].minHeight>=44);
  assert.ok(copy.props.style({pressed:false})[0].minWidth>=44);
  copy.props.onPress();await settle();
  assert.ok(find(render(),n=>n.props.accessibilityLabel==='Tracking number copied'));
  const hide=find(render(),n=>n.props.accessibilityLabel==='Hide delivery details');
  assert.equal(hide.props.accessibilityState.expanded,true);
  hide.props.onPress();
  assert.doesNotMatch(content(render()),/Private flat/);
  assert.deepEqual(screen.opened,['00123']);
  action().onPress();
  title(render(),'Clear shipping details').props.onPress();
  assert.equal((await s.getOrderLogistics(id)).address,'Private flat');
  alerts.pop()[2].find(b=>b.style==='destructive').onPress();await settle();
  assert.equal((await s.getOrderLogistics(id)).address,'');
  await translations('zh-HK');
});

test('[150 A5] shipped order without tracking previews both languages, shares exact text once and blocks stale exports',async t=>{
  const f=await fixture(),s=f.store,id=await order(f);
  t.after(()=>f.db.close());
  await translations('zh-HK');
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  const screen=ui({store:s});
  const shipping=screen.mount(screen.load('src/ui/OrderLogistics.tsx').OrderLogistics,{order:(await s.getOrder(id)).order,valid:true});
  shipping();await settle();
  const entry=find(shipping(),n=>n.type?.name==='ShippingNoticeAction');
  const render=screen.mount(entry.type,entry.props);
  assert.equal(title(render(),'發貨通知').type.name,'TextAction');
  await title(render(),'發貨通知').props.onPress();
  assert.match(content(render()),/未填寫運單號碼/);
  assert.match(content(render()),/你的訂單已發貨/);
  assert.equal(screen.opened.length,0);
  button(render(),'English').props.onPress();
  const preview=find(render(),n=>n.type==='Text' && content(n).includes('Your order has shipped')).props.children;
  const copy=title(render(),'複製發貨通知').props;
  await Promise.all([copy.onPress(),copy.onPress()]);
  assert.deepEqual(screen.opened,[preview]);
  await title(render(),'分享發貨通知').props.onPress();
  assert.equal(screen.opened[1].message,preview);
  assert.deepEqual(Object.keys(screen.opened[1]),['message']);
  await s.saveOrderLogistics(id,3,0,{carrier:'SF',tracking:'001',address:'Secret',phone:'',recipient:''});
  await title(render(),'分享發貨通知').props.onPress();
  assert.equal(screen.opened.length,2);
  assert.doesNotMatch(content(render()),/Your order has shipped/);
});

test('[150 A5] same revisions with changed public text require another preview before copying',async t=>{
  const f=await fixture(),s=f.store,id=await order(f);
  t.after(()=>f.db.close());
  await translations('en');
  await s.saveOrderLogistics(id,1,0,{carrier:'SF',tracking:'OLD',recipient:'Private buyer',phone:'123',address:'Private flat'});
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'fulfill','');
  const screen=ui({store:s});
  const render=screen.mount(screen.load('src/ui/ShippingNoticeAction.tsx').ShippingNoticeAction,{id,orderRevision:3,logisticsRevision:1});
  await title(render(),'Shipping notice').props.onPress();
  assert.match(content(render()),/Tracking number: OLD/);
  // Simulate a replaced database with an identical version pair.
  f.db.prepare("UPDATE order_logistics SET tracking='NEW' WHERE order_id=?").run(id);
  await title(render(),'Copy shipping notice').props.onPress();
  assert.equal(screen.opened.length,0);
  await title(render(),'Shipping notice').props.onPress();
  await title(render(),'Copy shipping notice').props.onPress();
  assert.match(screen.opened[0],/Tracking number: NEW/);
  assert.doesNotMatch(screen.opened[0],/OLD|Private/);
  await translations('zh-HK');
});

test('[150 A5] compact logistics keeps a long tracking number intact without empty rows or separators',async t=>{
  const f=await fixture(),s=f.store,id=await order(f);
  t.after(()=>f.db.close());
  const tracking='0123456789'.repeat(10);
  await s.saveOrderLogistics(id,1,0,{carrier:'',tracking,recipient:'',phone:'',address:''});
  const screen=ui({store:s});
  const render=screen.mount(screen.load('src/ui/OrderLogistics.tsx').OrderLogistics,{order:(await s.getOrder(id)).order,valid:true});
  render();await settle();
  const row=find(render(),n=>n.type==='Text' && n.props.selectable);
  assert.equal(content(row),tracking);
  assert.equal(row.props.numberOfLines,undefined);
  assert.equal(elements(render()).filter(n=>n.type==='Pressable').length,1);
});

test('compact costs show missing values, profit and expandable breakdown while retaining refund visibility',async t=>{
  const f=await fixture(),s=f.store,id=await order(f),changes={version:0};
  t.after(()=>f.db.close());
  await translations('zh-HK');
  const screen=ui({store:s,changes});
  const {OrderCosts}=screen.load('src/ui/OrderCosts.tsx');
  async function loadCosts() {
    const detail=await s.getCurrencyOrder(id);
    const render=screen.mount(OrderCosts,{order:detail.order,items:detail.items,valid:true});
    render();await settle();
    return render;
  }
  const row=(render,name)=>find(render(),n=>n.props.label===name);
  let render=await loadCosts();
  assert.equal(title(render(),'成本及利潤').props.right.props.icon,'create-outline');
  assert.match(content(render()),/尚未記錄成本/);
  assert.equal(find(render(),n=>n.type==='Pressable'),undefined);
  const data=await s.getOrderCosts(id);
  await s.saveOrderCosts({...data,items:data.items.map(i=>({id:i.id,unit:4000}))});
  render=await loadCosts();
  assert.match(content(render()),/成本未完整記錄/);
  assert.ok(!row(render,'預計利潤'));
  await s.saveOrderCosts({...await s.getOrderCosts(id),freight:1000});
  render=await loadCosts();
  assert.match(row(render,'預計利潤').props.value,/67\.00/);
  const toggle=()=>find(render(),n=>n.type==='Pressable');
  assert.match(content(toggle()),/直接成本.*50\.00.*利潤率/);
  assert.ok(!row(render,'商品總成本'));
  toggle().props.onPress();
  assert.equal(toggle().props.accessibilityState.expanded,true);
  assert.match(row(render,'商品總成本').props.value,/40\.00/);
  toggle().props.onPress();
  assert.ok(!row(render,'實際運費成本'));
  await s.changeStatus(id,1,'mark_paid','');
  await s.changeStatus(id,2,'refund','returned');
  render=await loadCosts();
  assert.match(row(render,'退款額').props.value,/117\.00/);
  assert.match(row(render,'訂單利潤').props.value,/−.*50\.00/);
  assert.match(content(toggle()),/利潤率 —/);
});

test('backup page keeps privacy visible and folds technical details in both languages',async()=>{
  for(const locale of ['zh-HK','en']){
    await translations(locale);
    const zh=locale==='zh-HK',alerts=[];
    const screen=ui({alerts,backup:{backupLastCreated:async()=>null}});
    const render=screen.mount(screen.load('app/shop/backup.tsx').default);
    render();await settle();
    assert.match(content(render()),zh?/備份未加密/:/unencrypted/);
    assert.doesNotMatch(content(render()),/256 MB|備份提醒|Backup reminders/);
    assert.ok(title(render(),i18n.tr('從備份還原')));
    const toggle=()=>button(render(),i18n.tr('備份與還原說明'));
    toggle().props.onPress();
    assert.match(content(render()),/256 MB/);
    assert.match(content(render()),zh?/完整備份包含/:/Full backups include/);
    toggle().props.onPress();
    assert.doesNotMatch(content(render()),/256 MB/);
    title(render(),i18n.tr('建立備份')).props.onPress();
    assert.match(alerts.pop()[1],zh?/付款連結/:/payment links/);
  }
  await translations('zh-HK');
});

test('batch controls stay hidden until first batch and remain accessible after filtering',async()=>{
  await translations('zh-HK');
  const changes={version:0};
  let rows=[];
  const screen=ui({store:{listBatches:async()=>({shopId:'shop',rows})},changes});
  const render=screen.mount(screen.load('app/(tabs)/batches.tsx').default);
  const list=()=>find(render(),node=>node.type==='FlatList').props;
  const header=()=>list().ListHeaderComponent;
  const search=()=>find(header(),node=>node.props.placeholder==='搜尋批次名稱');
  list();
  await settle();
  assert.ok(title(header(),'新增批次'));
  assert.match(content(list().ListEmptyComponent),/建立第一個批次/);
  assert.equal(search(),undefined);
  assert.equal(button(header(),'全部'),undefined);
  rows=[{id:'1',name:'A',archived:0},{id:'2',name:'B',archived:1}];
  changes.version++;
  list();
  await settle();
  assert.equal(button(header(),'全部').props.accessibilityState.selected,true);
  assert.deepEqual(Array.from(list().data,row=>row.id),['1']);
  search().props.onChangeText('B');
  assert.equal(list().data.length,0);
  assert.match(content(list().ListEmptyComponent),/找不到符合的批次/);
  button(header(),'已封存').props.onPress();
  assert.deepEqual(Array.from(list().data,row=>row.id),['2']);
  await i18n.language.select('en');
  assert.ok(button(header(),'Archived').props.accessibilityState.selected);
});

test('batch picker shows only open choices and confirms historical order changes',async t=>{
  await translations('zh-HK');
  const f=await fixture();
  t.after(()=>f.db.close());
  const store=f.store,alerts=[],screen=ui({store,alerts});
  const id=await order(f),detail=await store.getCurrencyOrder(id);
  const {shopId}=await store.listBatches();
  const add=name=>store.saveBatch(shopId,{name,cutoff:null,expected_arrival:null});
  const active=await add('Group A'),closed=await add('Group B');
  await store.changeBatch(closed,1,'close');
  const render=screen.mount(screen.load('src/ui/OrderBatch.tsx').OrderBatch,{order:detail.order,disabled:false});
  render();await settle();
  button(render(),'批次（選填）').props.onPress();
  const list=find(render(),node=>node.type==='FlatList').props;
  assert.deepEqual(Array.from(list.data,row=>row.id),[active]);
  list.renderItem({item:list.data[0]}).props.onPress();
  assert.equal((await store.orderBatch(id)).batch,null);
  await alerts[0][2][1].onPress();
  assert.equal((await store.orderBatch(id)).batch.id,active);
  assert.deepEqual(await store.getCurrencyOrder(id),detail);
});

test('purchase summary opens the contributing order and copies only the current filtered products',async()=>{
  await translations('zh-HK');
  const alerts=[],lines=[
    {orderId:'a',number:'OM-1',buyer:'PRIVATE',name:'Tea',variant:'L',quantity:3,payment:'paid',status:'pending'},
    {orderId:'b',number:'OM-2',buyer:'PRIVATE',name:'Tea',variant:'L',quantity:4,payment:'unpaid',status:null},
  ];
  const store={batchProcurement:async id=>{assert.equal(id,'batch');return {name:'Private batch',tracking:true,lines:structuredClone(lines)};}};
  const screen=ui({store,orderId:'batch',changes:{version:1},alerts});
  const render=screen.mount(screen.load('app/procurement.tsx').default);
  const list=()=>find(render(),node=>node.type==='FlatList').props;
  const header=()=>list().ListHeaderComponent;
  const row=()=>list().renderItem({item:list().data[0]});
  render();await settle();
  assert.match(content(header()),/2 張訂單 · 1 款 · 共 7 件/);
  find(header(),node=>node.props.label==='只看已付款').props.toggle();
  assert.equal(list().data[0].quantity,3);
  find(row(),node=>node.props.accessibilityRole==='button').props.onPress();
  button(row(),'OM-1').props.onPress();
  assert.equal(screen.paths[0].params.id,'a');
  await title(header(),'複製清單').props.onPress();
  assert.deepEqual(screen.opened,['Tea 【L】 × 3']);
  lines[0].quantity=5;
  await title(header(),'複製清單').props.onPress();
  assert.equal(screen.opened.length,1);
  assert.match(alerts.at(-1)[1],/資料已變更/);
  await i18n.language.select('en');
  render();await settle();
  assert.ok(title(header(),'Copy list'));
  assert.match(content(header()),/Units: 5/);
});

test('batch arrivals confirm the filtered count and disable writes when archived or tracking is off',async t=>{
  await translations('zh-HK');
  const f=await fixture();
  t.after(()=>f.db.close());
  const {store}=f,changes={version:1},alerts=[];
  const {shopId}=await store.listBatches();
  await store.saveShopArrivalSettings(shopId,0,true);
  const id=await store.saveBatch(shopId,{name:'Winter',cutoff:null,expected_arrival:null});
  const paid=await order(f),unpaid=await order(f);
  for(const key of [paid,unpaid])await store.assignBatch(key,1,0,null,{id,revision:1});
  await store.changeStatus(paid,1,'mark_paid','');
  const screen=ui({store,changes,orderId:id,alerts});
  const render=screen.mount(screen.load('app/procurement.tsx').default);
  const list=()=>find(render(),node=>node.type==='FlatList').props;
  const header=()=>list().ListHeaderComponent;
  const product=()=>list().renderItem({item:list().data[0]});
  const refresh=async()=>{changes.version++;render();await settle();};
  await refresh();
  title(header(),'批量到貨').props.onPress();
  assert.match(alerts[0][1],/2 張訂單中的 2 項未到貨商品，共 2 件/);
  assert.match(alerts[0][1],/1 張未付款訂單/);
  assert.equal(alerts[0][2][0].style,'cancel');
  assert.ok((await store.batchProcurement(id)).lines.every(line=>line.status==='pending'));
  find(header(),node=>node.props.label==='只看已付款').props.toggle();
  find(product(),node=>node.props.accessibilityRole==='button').props.onPress();
  title(product(),'標記斷貨').props.onPress();
  assert.match(alerts[1][1],/1 張訂單中的 1 項未到貨商品/);
  assert.match(alerts[1][1],/不會更改金額或自動退款/);
  await alerts[1][2][1].onPress();
  await refresh();
  assert.equal(title(header(),'批量到貨'),undefined);
  assert.equal((await store.getOrderArrivals(paid)).items[0].status,'out_of_stock');
  assert.equal((await store.getOrderArrivals(unpaid)).items[0].status,'pending');
  find(header(),node=>node.props.label==='只看已付款').props.toggle();
  await i18n.language.select('en');
  assert.ok(title(product(),'Mark arrived'));
  await store.changeBatch(id,1,'archive');
  await refresh();
  assert.equal(title(product(),'Mark arrived'),undefined);
  assert.equal(title(header(),'Mark Arrived'),undefined);
  await store.changeBatch(id,2,'restore');
  await store.saveShopArrivalSettings(shopId,1,false);
  await refresh();
  assert.equal(title(product(),'Mark arrived'),undefined);
  assert.equal(title(header(),'Mark Arrived'),undefined);
});

test('ready chip combines with search and arrival filters, shows pickup or shipping and resets when disabled',async t=>{
  await translations('zh-HK');
  const f=await fixture(),s=f.store,changes={version:0},alerts=[];
  t.after(()=>f.db.close());
  const screen=ui({store:s,changes,alerts,pro:{hasPro:false}});
  const render=screen.mount(screen.load('app/(tabs)/index.tsx').default);
  const list=()=>find(render(),node=>node.type==='FlatList').props;
  const header=()=>list().ListHeaderComponent;
  const chip=()=>button(header(),'可發貨／交付');
  const search=()=>find(header(),node=>node.props.placeholder==='買家、訂單編號或運單號碼');
  const refresh=async()=>{render();await s.getShopArrivalSettings();await settle();};
  await refresh();
  assert.equal(chip(),undefined);
  await s.saveShopArrivalSettings('synthetic-shop',0,true);
  const pickup=await order(f,{shipping:'pickup'}),ship=await order(f),pending=await order(f);
  for(const id of [pickup,ship,pending])await s.changeStatus(id,1,'mark_paid','');
  for(const id of [pickup,ship]){
    await s.markPendingArrived({orderId:id,orderRevision:2,settingsRevision:1},(await s.getOrderArrivals(id)).items);
  }
  await s.saveOrderLogistics(ship,2,0,{tracking:'SF123',carrier:'SF',recipient:'',phone:'',address:''});
  changes.version++;await refresh();
  chip().props.onPress();
  assert.equal(list().data.length,0);
  await refresh();
  assert.equal(chip().props.accessibilityState.selected,true);
  assert.deepEqual(new Set(list().data.map(o=>o.id)),new Set([pickup,ship]));
  const row=id=>list().renderItem({item:list().data.find(o=>o.id===id),index:0});
  assert.match(content(row(pickup)),/可面交/);
  assert.match(content(row(ship)),/可發貨/);
  assert.ok(find(header(),n=>n.props.accessibilityLabel==='待發貨及面交 3，查看訂單'));
  search().props.onChangeText('SF123');await refresh();
  assert.deepEqual(list().data.map(o=>o.id),[ship]);
  find(header(),n=>n.props.accessibilityLabel==='到貨篩選').props.onPress();
  const [menu,select]=alerts.pop();
  select(menu.options.indexOf('有未到貨商品'));
  assert.equal(list().data.length,0);
  select(menu.options.indexOf('全部到貨'));
  assert.equal(list().data.length,1);
  search().props.onChangeText('');await refresh();
  await i18n.language.select('en');
  assert.ok(button(header(),'Ready to fulfil'));
  assert.match(content(row(pickup)),/Ready for pickup/);
  await s.saveShopArrivalSettings('synthetic-shop',1,false);
  changes.version++;await refresh();await refresh();
  assert.equal(button(header(),'Ready to fulfil'),undefined);
  assert.equal(list().data.length,3);
  await s.saveShopArrivalSettings('synthetic-shop',2,true);
  changes.version++;await refresh();
  assert.equal(button(header(),'Ready to fulfil').props.accessibilityState.selected,false);
});

test('[160 A7] batch overview filters, navigates and switches currency without mixing rows',async()=>{
  await translations('zh-HK');
  const report={currency:'HKD',sales:200,refund:0,net:200,unpaid:1,pending:1,completed:0,refunded:0,outstanding:100,
    goods:null,freight:0,earnings:null,margin:null,incomplete:1,settled:1,excluded:0,
    rows:[{id:'missing',status:'pending',missing:true,earnings:null},{id:'due',status:'unpaid',due:100}]};
  const store={getBatchBusiness:async id=>({id,name:'A',reports:[report,{...report,currency:'JPY',excluded:1,rows:[]}]})};
  const alerts=[],screen=ui({alerts,store,orderId:'a',changes:{version:0}});
  const render=screen.mount(screen.load('app/batch-business.tsx').default);
  const list=()=>find(render(),n=>n.type==='FlatList').props;
  const header=()=>list().ListHeaderComponent;
  render();await settle();
  assert.equal(list().data.length,2);
  title(header(),'全部').props.onPress();
  alerts.pop()[1](1);
  assert.deepEqual(list().data.map(x=>x.id),['due']);
  button(header(),'1 張訂單待補成本').props.onPress();
  assert.deepEqual(list().data.map(x=>x.id),['missing']);
  list().renderItem({item:list().data[0]}).props.onPress();
  assert.equal(screen.paths[0].params.id,'missing');
  title(header(),'HKD').props.onPress();
  alerts.pop()[1](1);
  assert.equal(list().data.length,0);
  assert.match(content(header()),/未納入統計/);
  await i18n.language.select('en');
  title(header(),'JPY').props.onPress();
  alerts.pop()[1](0);
  assert.match(content(header()),/Settled: 1/);
  assert.equal(list().data.length,2);
});

test('batch shortcuts use the selected batch, respect tracking and keep editing separate',async()=>{
  await translations('zh-HK');
  const batch={shop_id:'shop',id:'winter',name:'Winter',closed:0,archived:0};
  const changes={version:1};
  let enabled=false;
  const store={listBatches:async()=>({shopId:'shop',rows:[batch]}),batchOrders:async()=>[],
    getShopArrivalSettings:async()=>({shopId:'shop',enabled})};
  const screen=ui({store,changes});
  const render=screen.mount(screen.load('app/(tabs)/batches.tsx').default);
  render();await settle();
  const list=find(render(),node=>node.type==='FlatList').props;
  list.renderItem({item:batch}).props.onPress();
  const sheet=find(render(),node=>node.type.name==='BatchSheet');
  const detail=screen.mount(sheet.type,sheet.props);
  detail();await settle();
  assert.equal(button(detail(),'到貨管理'),undefined);
  assert.ok(button(detail(),'批次收支'));
  enabled=true;changes.version++;
  detail();await settle();
  await i18n.language.select('en');
  for(const label of ['Purchase summary','Manage arrivals','Batch finances'])button(detail(),label).props.onPress();
  assert.deepEqual(screen.paths.map(p=>[p.pathname,p.params.id,p.params.mode]),[
    ['/procurement','winter',undefined],['/procurement','winter','arrivals'],['/batch-business','winter',undefined]]);
  title(detail(),'Edit').props.onPress();
  assert.equal(button(detail(),'Batch finances'),undefined);
});

test('arrival shortcut prioritises pending items and allows returning to all products',async()=>{
  await translations('zh-HK');
  const source={name:'Winter',tracking:true,archived:false,lines:['pending','arrived',null].map((status,i)=>({
    status,name:'Item '+i,variant:'',quantity:1,orderId:'order',payment:'paid'}))};
  const screen=ui({store:{batchProcurement:async()=>source},orderId:'winter',mode:'arrivals'});
  const render=screen.mount(screen.load('app/procurement.tsx').default);
  render();await settle();
  const list=()=>find(render(),node=>node.type==='FlatList').props;
  assert.equal(find(render(),n=>n.type==='StackScreen').props.options.title,'到貨管理');
  assert.deepEqual(Array.from(list().data,p=>p.name),['Item 0']);
  find(list().ListHeaderComponent,n=>n.props.label==='只看未到貨').props.toggle();
  assert.equal(list().data.length,3);
});

test('[160 A8] arrival controls preview, copy and share only the reviewed text, blocking stale updates',async t=>{
  await translations('zh-HK');
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  const {shopId}=await s.getShopArrivalSettings();
  await s.saveShopArrivalSettings(shopId,0,true);
  const id=await order(f),detail=await s.getOrder(id);
  const changes={version:1},screen=ui({store:s,changes});
  const {useArrivalControls,ArrivalProgress}=screen.load('src/ui/OrderManagement.tsx');
  const controls=screen.mount(()=>useArrivalControls(id,detail.order));
  const entry=()=>find(ArrivalProgress(find(controls().header,n=>n.type===ArrivalProgress).props),
    n=>n.type?.name==='ArrivalNoticeAction');
  controls();await settle();
  assert.equal(entry(),undefined);
  const target={orderId:id,orderRevision:1,settingsRevision:1};
  const [item]=(await s.getOrderArrivals(id)).items;
  await s.setItemArrivalStatus(target,item.id,1,'arrived');
  changes.version++;controls();await settle();
  const render=screen.mount(entry().type,entry().props);
  await title(render(),'到貨通知').props.onPress();
  assert.match(content(render()),/已全部到貨/);
  assert.equal(screen.opened.length,0);
  button(render(),'English').props.onPress();
  const text=find(render(),n=>n.type==='Text' && content(n).includes('All your items have arrived')).props.children;
  const copy=title(render(),'複製到貨通知').props.onPress;
  await Promise.all([copy(),copy()]);
  await title(render(),'分享到貨通知').props.onPress();
  assert.equal(screen.opened[0],text);
  assert.deepEqual({...screen.opened[1]},{message:text});
  await s.setItemArrivalStatus(target,item.id,2,'out_of_stock');
  await title(render(),'分享到貨通知').props.onPress();
  assert.equal(screen.opened.length,2);
  assert.doesNotMatch(content(render()),/All your items have arrived/);
});

test('[160 A9] empty optional fields open on demand, populated drafts and errors stay visible',async()=>{
  await translations('zh-HK');
  const screen=ui(),{OptionalOrderField}=screen.load('src/ui/editorial.tsx');
  const props={title:'訂單備註（選填）',icon:'document-text-outline',value:'',disabled:false,
    children:focus=>React.createElement('TextInput',{autoFocus:focus})};
  const input=tree=>find(tree,n=>n.type==='TextInput');
  const render=screen.mount(OptionalOrderField,props);
  assert.equal(input(render()),undefined);
  const toggle=()=>button(render(),props.title);
  assert.equal(toggle().props.accessibilityState.expanded,false);
  toggle().props.onPress();
  assert.equal(input(render()).props.autoFocus,true);
  toggle().props.onPress();
  assert.equal(input(render()),undefined);
  for(const saved of [{value:'Important'},{value:'0.00'},{error:'Invalid'}]){
    const tree=screen.mount(OptionalOrderField,{...props,...saved})();
    assert.equal(input(tree).props.autoFocus,false);
    assert.equal(button(tree,props.title),undefined);
  }
});

test('[160 A9] detail hides redundant zero rows, keeps billed amounts and expands real history',async t=>{
  const f=await fixture(),s=f.store;
  t.after(()=>f.db.close());
  await translations('zh-HK');
  async function detail(options){
    const id=await order(f,options);
    const screen=ui({store:s,orderId:id,changes:{version:0}});
    const render=screen.mount(screen.load('app/order/[id].tsx').default);
    render();await s.getShopArrivalSettings();await settle();
    return render;
  }
  const row=(render,label)=>find(render(),n=>n.props.label===label);
  const simple=await detail({shipping:'included'});
  assert.equal(row(simple,'應付總額').props.value,'HK$117.00');
  for(const label of ['固定折扣','商家運費','商品小計'])assert.equal(row(simple,label),undefined);
  const adjusted=await detail({shipping:'custom',discount:'5'});
  assert.equal(row(adjusted,'固定折扣').props.value,'−HK$5.00');
  assert.equal(row(adjusted,'商家運費').props.value,'HK$20.00');
  assert.equal(row(adjusted,'應付總額').props.value,'HK$132.00');
  assert.doesNotMatch(content(adjusted()),/→/);
  button(adjusted(),'狀態紀錄').props.onPress();
  assert.match(content(adjusted()),/→/);
  await i18n.language.select('en');
  const history=button(adjusted(),'Status history');
  assert.equal(history.props.accessibilityState.expanded,true);
  history.props.onPress();
  assert.doesNotMatch(content(adjusted()),/→/);
});
