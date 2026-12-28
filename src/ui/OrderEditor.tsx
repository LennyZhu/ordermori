import { itemLabel } from '../domain/variant';
import { PAYPAL_METHOD_ID, validatePaypalUrl } from '../domain/paymentLink';
import { inspectMoneyInput, moneyFromMinor, moneyInputText } from '../domain/staged/money';
import type { Account } from '../data/prepayments';
import { OrderBatch } from './OrderBatch';
import type { BatchRef } from '../data/batches';
import { CustomerPicker } from './Customers';
import type { Customer } from '../data/customers';
import { trackedEdits } from './arrivalPresentation';
import { currencyOrderInput, currencyOrderToInput, draftCurrencyChangeNeedsConfirmation } from '../domain/currencyOrder';
import { getCurrencyDefinition } from '../domain/staged/currency';
import type { CurrencyCode } from '../domain/staged/currency';
import { CurrencyChoices } from './CurrencyChoices';
import { compactMoney, currencyName, orderMoney } from './currencyPresentation';
import { tr, trMessage } from "../i18n";
import { useLanguage } from "../i18n/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ComponentRef } from 'react';
import { Alert, AppState, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { useApp } from '../AppProvider';
import { DomainError, SHIPPING, blankInput, countChars, editable, errorMessage, financialProtectionMessage } from '../domain/model';
import type { FormItem, OrderItem, Shipping } from '../domain/model';
import type { OrderWriteInput } from '../data/paymentLinkData';
import { validatePaymentUrl, validateCurrentPaymentUrl } from '../domain/paymentLinkUrl';
import type { StagedPaymentSnapshot } from '../domain/paymentLink';
import { changeEditorPayment, draftFromEditor, editorFromDraft, evaluateEditor, validateEditorPaymentLink } from './paymentLinkEditor';
import { PaymentLinkReviewController } from './paymentLinkReview';
import { PaymentLinkReviewModal } from './PaymentLinkReviewModal';
import { Button, ErrorNotice, Loading, color, s, shippingText } from './common';
import { ActionButton, CompactField, OptionalOrderField, SectionHeading, TextAction, e } from './editorial';
import { visibleInputScrollOffset } from './focusScroll';
import { OrderPaymentSection } from './OrderPaymentSection';
import { ProductPickerModal } from './ProductPickerModal';
import { productSlots } from '../domain/catalog';
import type { CatalogProduct } from '../domain/catalog';

function itemAmount(item: FormItem,currency:CurrencyCode) {
  if (!item.price.trim()) return tr("待填單價");
  try { return orderMoney(evaluateEditor({ ...blankInput(item.id), items: [item] }, false,currency).subtotal,currency); }
  catch { return tr("待完善金額"); }
}

export function OrderEditor({ orderId, draftId }: { orderId?: string; draftId?:string|null }) {
  const initialDraft=useRef(draftId);
  useLanguage();
  const { store } = useApp(); const router = useRouter(); const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const expandedFields = width - insets.left - insets.right - 40 < 340 || fontScale > 1.2;
  // Keep the original narrow-screen fallback only when the three controls
  // cannot fit at their minimum widths after this small width redistribution.
  const itemFieldsExpanded = expandedFields || width - insets.left - insets.right - 64 < 326 + Math.max(0, Math.ceil(30 * fontScale) - 32);
  const isNew = !orderId;
  const selectedBatch=useRef<BatchRef|null>(null);
  const customer=useRef<Customer|null>(null);
  const [variantRows,setVariantRows]=useState<Set<string>>(()=>new Set());
  const [customerOpen,setCustomerOpen]=useState(false);
  const [form, setForm] = useState<OrderWriteInput | null>(null);
  const tracking = useRef<{
    items: OrderItem[]; snapshot: Awaited<ReturnType<typeof store.getOrderArrivals>>; removed: Set<string>;
  } | null>(null);
  const current = useRef<OrderWriteInput | null>(null);
  const [currency,setCurrency]=useState<CurrencyCode>('HKD');
  const actualCurrency=useRef<CurrencyCode>('HKD');
  const [currencyOpen,setCurrencyOpen]=useState(false);
  const [pendingCurrency,setPendingCurrency]=useState<CurrencyCode|null>(null);
  const writtenSeq=useRef(0);
  const draftWrites=useRef<Promise<unknown>>(Promise.resolve());
  const storedPayment = useRef<StagedPaymentSnapshot | null>(null);
  const review = useMemo(() => new PaymentLinkReviewController(store), [store]);
  const reviewState = useSyncExternalStore(review.subscribe, review.getSnapshot);
  const reviewAttempt = useRef(0), preparing = useRef(false);
  const [preparingReview, setPreparingReview] = useState(false);
  const request = useRef(''); const sequence = useRef(0); const revision = useRef(0);
  const closed = useRef(false); const alive = useRef(true); const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollOffset = useRef(0);
  const focusedInput = useRef<string | null>(null);
  const visibilityRequest = useRef(0);
  const dragging = useRef(false);
  const keyboardActive = useRef(Keyboard.isVisible());
  const keyboardClosing = useRef(false);
  const frame = useRef<ComponentRef<typeof View>>(null);
  const [keyboardOffset, setKeyboardOffset] = useState(insets.top + 48);
  const inputs = useRef<Record<string, ComponentRef<typeof TextInput> | null>>({});
  const sectionPositions = useRef<Record<string, number>>({});
  const itemPositions = useRef<Record<string, number>>({});
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState(''); const [draftError, setDraftError] = useState('');
  const [draftStatus, setDraftStatus] = useState('正在讀取草稿…');
  const [busy, setBusy] = useState(false); const [retry, setRetry] = useState(0);
  const [pickerOpen,setPickerOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  const ensureFocusedInputVisible = useCallback((allowWithoutKeyboard = false) => {
    if (!alive.current || dragging.current || keyboardClosing.current || (!allowWithoutKeyboard && !keyboardActive.current)) return;
    const key = focusedInput.current;
    const input = key ? inputs.current[key] : null;
    const scroller = scroll.current;
    if (!key || !input || !scroller) return;
    const requestId = ++visibilityRequest.current;
    const measuredOffset = scrollOffset.current;
    scroller.getNativeScrollRef()?.measureInWindow((_x: number, top: number, _width: number, height: number) => {
      input.measureInWindow((_inputX, inputTop, _inputWidth, inputHeight) => {
        // Ignore a measurement completed after focus changed, keyboard dismissal,
        // user scrolling or unmount. Never replay an old focus request.
        if (!alive.current || dragging.current || keyboardClosing.current || focusedInput.current !== key ||
          inputs.current[key] !== input || visibilityRequest.current !== requestId || Math.abs(scrollOffset.current - measuredOffset) > 1) return;
        const y = visibleInputScrollOffset(measuredOffset, { top: inputTop, height: inputHeight }, { top, height });
        if (y !== null) scroller.scrollTo({ y, animated: true });
      });
    });
  }, []);
  const clearTimer = useCallback(() => { if (timer.current) { clearTimeout(timer.current); timer.current = null; } }, []);
  const persist = useCallback((value:OrderWriteInput,seq:number):Promise<boolean> => {
    if(!isNew) return Promise.resolve(true);
    if(closed.current || !request.current) return Promise.resolve(false);
    const requestId=request.current, code=actualCurrency.current, customerId=customer.current?.id,batch=selectedBatch.current??undefined;
    const write=draftWrites.current.then(async()=>{
      if(request.current!==requestId || actualCurrency.current!==code) return false;
      if(seq<=writtenSeq.current) return seq===writtenSeq.current;
      try {
        const written=await store.saveCurrencyDraft(requestId,seq,{...currencyOrderInput(draftFromEditor(value),code),customerId,batch},writtenSeq.current);
        if(written) writtenSeq.current=seq;
        if(alive.current && seq===sequence.current) {
          setDraftError(written?'':'草稿未能儲存。');setDraftStatus(written?'草稿已儲存在此 iPhone':'草稿已關閉');
        }
        return written;
      } catch(cause) {
        if(alive.current && seq===sequence.current) setDraftError('草稿未能儲存。'+errorMessage(cause));
        return false;
      }
    });
    draftWrites.current=write;
    return write;
  },[store,isNew]);
  useEffect(() => {
    alive.current = true; let active = true;
    // Only an editor opened via New can release its own untouched placeholder.
    const releaseBlank=(id:string)=>{
      if(initialDraft.current===null && !sequence.current && !saving.current && !closed.current)
        void store.discardDraft(id,0).catch(()=>{ /* A newer write wins. */ });
    };
    (async () => {
      if (orderId) {
        const [detail,snapshot] = await Promise.all([store.getCurrencyOrder(orderId),store.getOrderArrivals(orderId)]);
        if (snapshot.orderRevision !== detail.order.revision) throw new DomainError('conflict','資料已變更，請重新核對。');
        if (!snapshot.evidenceValid) throw new DomainError('locked',financialProtectionMessage);
        if (active) tracking.current = {items:detail.items,snapshot,removed:new Set()};
        if (detail.financialState === 'inconsistent') throw new DomainError('locked', financialProtectionMessage);
        if (!editable(detail.order, detail.financialState)) throw new DomainError('locked', '此訂單金額及對外資料已鎖定，請返回詳情。');
        if (active) { revision.current = detail.order.revision; storedPayment.current = detail.payment; actualCurrency.current=detail.order.currency;setCurrency(detail.order.currency);current.current = currencyOrderToInput(detail); setForm(current.current); setError(''); }
      } else {
        const draft = await store.openCurrencyDraft(request.current || initialDraft.current);
        if (!active) { releaseBlank(draft.requestId); return; }
        setBalance(null);setCreditText('');customer.current=draft.customer??null;selectedBatch.current=draft.batch??null;
        request.current = draft.requestId; sequence.current = draft.editSeq; writtenSeq.current=draft.editSeq;
        actualCurrency.current=draft.currency;setCurrency(draft.currency);
        storedPayment.current = null;
        current.current = editorFromDraft(draft.input); setForm(current.current); setDraftStatus('草稿已儲存在此 iPhone'); setError('');
      }
    })().catch((cause: unknown) => { if (active) setError(errorMessage(cause)); });
    return () => { active = false; alive.current = false; if(request.current) releaseBlank(request.current); };
  }, [store, orderId, retry]);
  useFocusEffect(useCallback(() => () => {
    reviewAttempt.current++; review.invalidate('idle');
    clearTimer(); if (current.current && !saving.current) void persist(current.current, sequence.current);
  }, [clearTimer, persist, review]));
  useEffect(() => {
    const interval = setInterval(() => review.tick(), 1000);
    return () => { clearInterval(interval); review.invalidate('idle'); };
  }, [review]);
  useEffect(() => {
    reviewAttempt.current++; review.invalidate('idle');
  }, [orderId, review]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { reviewAttempt.current++; review.invalidate('idle'); clearTimer(); if (current.current && !saving.current) void persist(current.current, sequence.current); }
    });
    return () => subscription.remove();
  }, [persist, clearTimer, review]);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => {
      keyboardActive.current = true; keyboardClosing.current = false; setKeyboardVisible(true);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      keyboardActive.current = false; keyboardClosing.current = true; visibilityRequest.current += 1; setKeyboardVisible(false);
    });
    const shown = Keyboard.addListener('keyboardDidShow', () => ensureFocusedInputVisible());
    const frameChanged = Platform.OS === 'ios' ? Keyboard.addListener('keyboardDidChangeFrame', () => ensureFocusedInputVisible()) : null;
    return () => { show.remove(); hide.remove(); shown.remove(); frameChanged?.remove(); };
  }, [ensureFocusedInputVisible]);
  const linked=isNew?customer.current:null;
  const [balance,setBalance]=useState<Account|null>(null);
  const [creditText,setCreditText]=useState('');
  const [refreshBalance,reloadBalance]=useState(0);
  useEffect(()=>{
    let live=true;
    if(linked) void store.getPrepayments(linked.id).then(result=>{
      if(!live) return;
      if(result.customer.revision!==linked.revision) {
        setError('請重新核對客戶、可用結餘及抵扣金額。');
        return;
      }
      setBalance(result.accounts.find(a=>a.currency===currency)??null);
    }).catch(cause=>{if(live)setError(errorMessage(cause));});
    return ()=>{live=false;};
  },[linked,currency,store,refreshBalance]);
  function changeCredit(text:string) {
    if(saving.current||preparing.current||closed.current) return;
    reviewAttempt.current++;
    review.invalidate();
    setCreditText(text);
    setError('');
  }
  function change(value: OrderWriteInput, field?: string) {
    if (actualCurrency.current!==currency || saving.current || closed.current) return;
    reviewAttempt.current++; review.invalidate();
    if (current.current) value = changeEditorPayment(current.current, value,actualCurrency.current);
    current.current = value; setForm(value); setError('');
    if (field) setFields((old) => { const next = { ...old }; delete next[field]; return next; });
    if (isNew) {
      sequence.current += 1; clearTimer(); setDraftStatus('正在自動儲存…');
      const seq = sequence.current;
      timer.current = setTimeout(() => { void persist(value, seq); }, 350);
    }
  }
  async function addProduct(product:CatalogProduct) {
    const value=current.current;
    if(!value || saving.current || closed.current) return;
    saving.current=true;setBusy(true);clearTimer();
    const seq=sequence.current;
    try {
      if(orderId) {
        const items=await store.pickProductForOrder(orderId,revision.current,product.id,product.revision,randomUUID(),value.items);
        saving.current=false;
        if(alive.current) change({...value,items},'items');
        return;
      }
      if(!await persist(value,seq)) throw new DomainError('draft','草稿未能儲存。');
      if(!alive.current || closed.current) return;
      const next=await store.addCurrencyProduct(request.current,writtenSeq.current,product.id,product.revision,randomUUID());
      sequence.current=next.editSeq;writtenSeq.current=next.editSeq;
      if(alive.current){
        reviewAttempt.current++;review.invalidate();
        current.current=editorFromDraft(next.input);setForm(current.current);setDraftError('');
        setDraftStatus('草稿已儲存在此 iPhone');setFields({});setError('');
      }
    } finally {
      saving.current=false;if(alive.current)setBusy(false);
    }
  }
  function chooseCurrency(next:CurrencyCode,confirmed=false) {
    const value=current.current,code=actualCurrency.current;
    if(!isNew || !value || next===code || saving.current || closed.current || preparing.current) return;
    const seq=sequence.current;
    const apply=async()=>{
      if(!alive.current || current.current!==value || sequence.current!==seq || saving.current || closed.current) return;
      saving.current=true;setBusy(true);clearTimer();setError('');
      try {
        await draftWrites.current;
        if(!alive.current) return;
        const changed=await store.changeDraftCurrency(request.current,writtenSeq.current,currencyOrderInput(value,code),next,customer.current?.id??null,selectedBatch.current);
        if(!alive.current) return;
        reviewAttempt.current++;review.invalidate('idle');
        sequence.current=changed.editSeq;writtenSeq.current=changed.editSeq;
        setBalance(null);setCreditText('');actualCurrency.current=changed.currency;setCurrency(changed.currency);
        current.current=editorFromDraft(changed.input);setForm(current.current);
        setCurrencyOpen(false);setPendingCurrency(null);setFields({});setDraftError('');setDraftStatus('草稿已儲存在此 iPhone');
      } catch(cause) {
        if(alive.current) {setCurrencyOpen(false);setError(errorMessage(cause));}
      } finally {saving.current=false;if(alive.current)setBusy(false);}
    };
    if(confirmed || !draftCurrencyChangeNeedsConfirmation(value)) {void apply();return;}
    setPendingCurrency(next);
  }
  function focusError(key: string) {
    const section = key === 'buyer' ? 'buyer' : key.startsWith('item.') || key === 'items' ? 'items' : key === 'note' ? 'note' : key === 'paymentUrl' ? 'payment' : 'shipping';
    const itemId = key.split('.')[1];
    const y = (sectionPositions.current[section] ?? 0) + (section === 'items' ? (itemPositions.current[itemId] ?? 0) + 40 : 0);
    scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    inputs.current[key]?.focus();
  }
  function revealInput(key: string) {
    focusedInput.current = key; keyboardClosing.current = false;
    ensureFocusedInputVisible(true);
  }
  function releaseInput(key: string) {
    if (focusedInput.current === key) { focusedInput.current = null; visibilityRequest.current += 1; }
  }
  async function prepareReview() {
    if (!current.current || saving.current || preparing.current) return;
    preparing.current = true; setPreparingReview(true); setError(''); Keyboard.dismiss();
    const value = current.current, attempt = ++reviewAttempt.current;
    clearTimer();
    try {
      if (!await persist(value, sequence.current)) return;
      if (!alive.current || closed.current || attempt !== reviewAttempt.current || current.current !== value) return;
      await review.prepare(orderId ? { orderId, revision: revision.current } : { requestId: request.current }, value,actualCurrency.current,prepaid);
    } finally { preparing.current = false; if (alive.current) setPreparingReview(false); }
  }
  function removeItem(item: FormItem) {
    const original = current.current;
    const remove = () => {
      if (!original || original !== current.current || !alive.current || saving.current) return;
      tracking.current?.removed.add(item.id);
      change({...original,items:original.items.filter(row=>row.id!==item.id)},'items');
    };
    if (!tracking.current?.snapshot.items.some(row=>row.id===item.id && row.status)) return remove();
    Alert.alert(tr('移除商品？'),tr`儲存訂單時會一併刪除「${itemLabel(item.name,item.variant)}」的到貨紀錄。`,[
      {text:tr('取消'),style:'cancel'},{text:tr('移除商品'),style:'destructive',onPress:remove},
    ]);
  }
  async function save(allowExpiredPending = false, resetConfirmed = false, creditConfirmed=false) {
    if (!current.current || saving.current || preparing.current || review.getSnapshot().phase === 'preparing' || review.getSnapshot().phase === 'confirming') return;
    if(invalidCredit) {setError('請重新核對客戶、可用結餘及抵扣金額。');return;}
    const value = full?{...current.current,payment:null}:current.current;
    const code=actualCurrency.current;
    const options = review.commitOptions(value,code);
    if(prepaid && !full && value.payment?.kind==='payment_link' && !options.paymentLinkConfirmationToken) {
      setError('抵扣後請先核對餘款的付款連結。');
      return;
    }
    if (review.getSnapshot().phase === 'expired' && !allowExpiredPending) {
      Alert.alert(tr('本次核對已失效'), tr('請重新核對，或明確儲存為尚未確認的普通訂單。'), [
        { text: tr('取消'), style: 'cancel' }, { text: tr('核對付款資料'), onPress: () => { void prepareReview(); } },
        { text: tr('儲存未確認訂單'), onPress: () => { void save(true); } },
      ]); return;
    }
    try { evaluateEditor(value,true,code); validateEditorPaymentLink(value, storedPayment.current); }
    catch (cause) {
      if (cause instanceof DomainError) {
        const issues = cause.code.startsWith('url_') ? { paymentUrl: cause.message } : cause.fields;
        setFields(issues); const first = Object.keys(issues)[0]; if (first) focusError(first);
      }
      setError(errorMessage(cause)); return;
    }
    const credit=prepaid && linked && account ? {customerId:linked.id,customerRevision:linked.revision,currency,
      amount:prepaid,revision:account.revision}:undefined;
    if(credit && !creditConfirmed) {
      const snapshot=current.current,attempt=reviewAttempt.current;
      Keyboard.dismiss();
      Alert.alert(tr('確認抵扣並儲存？'),[linked!.name,tr('預付款抵扣')+' '+orderMoney(prepaid,currency,true),
        tr('尚需支付')+' '+orderMoney(total!-prepaid,currency,true),tr('儲存後不能修改商品、金額或關聯客戶。')].join('\n'),[
        {text:tr('取消'),style:'cancel'},
        {text:tr('儲存訂單'),onPress:()=>{if(alive.current && !closed.current && current.current===snapshot && attempt===reviewAttempt.current) void save(allowExpiredPending,false,true);}},
      ]);
      return;
    }
    const source = orderId ? tracking.current : null;
    const arrivalConfirmation = source && trackedEdits(source.items,source.snapshot.items,source.snapshot.settings.revision,value.items);
    if (arrivalConfirmation && source) {
      if (arrivalConfirmation.deletions.some(row=>!source.removed.has(row.itemId))) {
        setError('請重新核對並確認刪除商品及其到貨紀錄。'); return;
      }
      if (arrivalConfirmation.resets.length && !resetConfirmed) {
        const count = arrivalConfirmation.resets.length;
        Alert.alert(tr('重設到貨狀態？'),tr`已更改 ${count} 項商品的名稱、規格或數量。儲存後，這些商品會重設為未到貨。`,[
          {text:tr('取消'),style:'cancel'},
          {text:tr('確認重設並儲存'),onPress:()=>{
            if (alive.current && current.current === value && tracking.current === source) void save(allowExpiredPending,true);
          }},
        ]);
        return;
      }
    }
    saving.current = true; closed.current = true; clearTimer(); setBusy(true); setError(''); Keyboard.dismiss();
    try {
      await draftWrites.current;
      if(!alive.current) return;
      if(options.paymentLinkConfirmationToken && review.commitOptions(value,code).paymentLinkConfirmationToken!==options.paymentLinkConfirmationToken) {
        throw new DomainError('payment_link_data','付款連結資料或確認會話無效，請重新核對。');
      }
      const id = orderId ?? await store.createCurrencyOrder(request.current,currencyOrderInput(value,code),{...options,credit,batch:selectedBatch.current,customerId:customer.current?.id??null,expectedDraftEditSeq:writtenSeq.current});
      if (orderId) await store.updateCurrencyOrder(orderId,revision.current,currencyOrderInput(value,code),{...options,arrivalConfirmation:arrivalConfirmation ?? undefined});
      if(alive.current) router.replace({ pathname: '/order/[id]', params: { id } });
    } catch (cause) {
      closed.current = false; review.invalidate('error'); if(alive.current){setError(errorMessage(cause));void persist(current.current??value, sequence.current);}
    } finally { saving.current = false; if (alive.current) setBusy(false); }
  }
  function discard() {
    Alert.alert(tr("捨棄這份草稿？"), tr("尚未建立正式訂單，不會消耗或退還任何額度。"), [{ text: tr("保留草稿"), style: 'cancel' }, {
      text: tr("捨棄草稿"), style: 'destructive', onPress: () => {
        if(saving.current || closed.current)return;
        reviewAttempt.current++; review.invalidate('idle');
        closed.current = true; clearTimer(); setBusy(true);
        draftWrites.current.then(()=>store.discardDraft(request.current,writtenSeq.current)).then(() => { if (router.canGoBack()) router.back(); else router.replace('/'); })
          .catch((cause: unknown) => { closed.current = false; setError(errorMessage(cause)); setBusy(false); });
      },
    }]);
  }
  const draftLabel = !isNew ? tr("編輯中") : draftError ? tr("未暫存") : draftStatus === '草稿已儲存在此 iPhone' ? tr("已暫存") : draftStatus === '正在自動儲存…' ? tr("暫存中") : draftStatus === '草稿已關閉' ? tr("已關閉") : tr("讀取中");
  const header = <Stack.Screen options={{ headerRight: () => <Text accessibilityLiveRegion="polite" style={[e.draftBadge, !!draftError && { color: color.error }]}>{draftLabel}</Text> }} />;
  if (!form) return <>{header}{error ? <View style={s.content}><ErrorNotice message={trMessage(error)} retry={() => { setError(''); setRetry((v) => v + 1); }} /><Button title={tr("返回訂單")} secondary onPress={() => router.replace('/')} /></View> : <Loading />}</>;
  const {symbol,minorUnitDigits}=getCurrencyDefinition(currency);
  const amountKeyboard=minorUnitDigits===0?'number-pad':'decimal-pad';
  let totals:ReturnType<typeof evaluateEditor>|null=null;
  try { totals=evaluateEditor(form,false,currency); } catch { /* Incomplete or invalid input is shown as a pending total. */ }
  const total=totals?.total??null;
  const account=linked && balance?.customer_id===linked.id && balance.currency===currency?balance:null;
  const parsed=inspectMoneyInput(creditText,currency);
  const maximum=Math.min(account?.balance??0,total??0);
  const invalidCredit=parsed.state!=='empty' && (parsed.state!=='valid'||parsed.money.minor>maximum);
  const prepaid=!invalidCredit && parsed.state==='valid'?parsed.money.minor:0;
  const full=prepaid>0 && prepaid===total;
  const link = form.payment?.kind === 'payment_link' ? form.payment : null;
  let linkHost = '', linkError = '';
  try { if (link?.paymentUrl) { linkHost = validatePaymentUrl(link.paymentUrl).displayHost; validateCurrentPaymentUrl(link.paymentUrl); if(link.methodId===PAYPAL_METHOD_ID) validatePaypalUrl(link.paymentUrl); } } catch (cause) { linkError = errorMessage(cause); }
  const linkConfirmed = !!link?.confirmed || reviewState.phase === 'confirmed';
  const itemChange = (id:string,key:'name'|'variant'|'price'|'quantity',value:string) => {
    if(!current.current || actualCurrency.current!==currency) return;
    const latest=current.current;
    change({...latest,items:latest.items.map(item=>item.id===id?{...item,[key]:value}:item)},`item.${id}.${key}`);
  };
  function switchShipping(shipping: Shipping) {
    const apply = () => change({ ...form!, shipping, shippingFee: shipping === 'custom' ? form!.shippingFee : '0' }, 'shippingFee');
    if (form!.shipping === 'custom' && shipping !== 'custom' && form!.shippingFee.trim() && !/^0+(?:\.0{1,2})?$/.test(form!.shippingFee.trim())) {
      Alert.alert(tr("清除商家運費？"), tr("這個配送方式不向商家支付運費，原有運費會清零。"), [{ text: tr("保留原設定"), style: 'cancel' }, { text: tr("清零並切換"), onPress: apply }]);
    } else apply();
  }
  return <>{header}<View ref={frame} style={s.page} onLayout={() => frame.current?.measureInWindow((_x, y) => { if (alive.current) setKeyboardOffset(y); })}>
    <KeyboardAvoidingView style={[s.page, { paddingLeft: insets.left, paddingRight: insets.right }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    keyboardVerticalOffset={keyboardOffset}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={e.content}
      automaticallyAdjustKeyboardInsets={false} automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never"
      scrollEventThrottle={16} onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
      onScrollBeginDrag={() => { dragging.current = true; visibilityRequest.current += 1; }} onScrollEndDrag={() => { dragging.current = false; }}
      onLayout={() => ensureFocusedInputVisible()} onContentSizeChange={() => ensureFocusedInputVisible()}>
      {!!draftError && <ErrorNotice message={trMessage(draftError)} retry={() => { if (current.current && !saving.current) void persist(current.current, sequence.current); }} />}
      {!!error && <ErrorNotice message={trMessage(error)} />}
      <Pressable accessibilityRole={isNew?'button':undefined} disabled={!isNew||busy||preparingReview} onPress={()=>{Keyboard.dismiss();setPendingCurrency(null);setCurrencyOpen(true);}}
        style={({pressed})=>[e.surface,e.inset,e.row,pressed&&e.pressed]}>
        <Ionicons name="cash-outline" size={21} color={color.ink} accessible={false}/>
        <View style={[e.rowWrap,{flex:1,justifyContent:'space-between',rowGap:2}]}>
          <Text style={e.fieldLabel}>{tr('訂單貨幣')}</Text>
          <Text style={e.body}>{currency} · {currencyName(currency)}</Text>
        </View>
        {!isNew&&<Ionicons name="lock-closed-outline" size={16} color={color.muted} accessibilityLabel={tr('正式訂單的貨幣固定。')}/>}
        {isNew&&<Ionicons name="chevron-forward" size={16} color={color.muted} accessible={false}/>}
      </Pressable>
      <View style={f.section} onLayout={(event) => { sectionPositions.current.buyer = event.nativeEvent.layout.y; }}>
        <SectionHeading title={tr("買家資料")} right={isNew && <TextAction title={customer.current?tr('更換客戶'):tr('選擇客戶')} icon="people-outline"
          disabled={busy || preparingReview} onPress={()=>{Keyboard.dismiss();setCustomerOpen(true);}}/>}/>
        {isNew && customer.current && <View style={e.row}>
          <Text style={[e.caption,{flex:1}]}>{form.buyer.trim()===customer.current.name?tr('已關聯客戶'):tr`已關聯：${customer.current.name}`}</Text>
          <TextAction title={tr('解除關聯')} disabled={busy || preparingReview} onPress={()=>{
            setBalance(null);setCreditText('');customer.current=null; change({...form},'buyer');
          }}/>
        </View>}
        <CompactField ref={(ref) => { inputs.current.buyer = ref; }} accessibilityLabel={tr("買家標識（必填）")}
          leading={<Ionicons name="person-outline" size={18} color={color.ink} />} placeholder={tr("IG 用戶名、稱呼或客戶代號")}
          autoCapitalize="none" autoCorrect={false} value={form.buyer} editable={!busy} error={fields.buyer}
          onFocus={() => revealInput('buyer')} onBlur={() => releaseInput('buyer')} onChangeText={(value) => change({ ...form, buyer: value }, 'buyer')} />
        {isNew && <OrderBatch selection={selectedBatch.current??undefined} disabled={busy||preparingReview}
          choose={row=>{if(!saving.current && !closed.current){selectedBatch.current=row;change({...form});}}}/>}
      </View>
      <View style={f.section} onLayout={(event) => { sectionPositions.current.items = event.nativeEvent.layout.y; }}>
        <View style={[e.rowWrap,{rowGap:0}]}>
          <Text accessibilityRole="header" style={[e.sectionTitle,{flexGrow:1}]}>{tr`商品明細 · ${form.items.length}`}</Text>
          <View style={[e.rowWrap,{rowGap:0}]}>
            <TextAction title={tr("常用商品")} icon="star-outline" disabled={busy || preparingReview || productSlots(form)<=0}
              onPress={()=>{if(preparing.current)return;Keyboard.dismiss();setPickerOpen(true);}}/>
            <TextAction title={tr("加入商品")} icon="add" disabled={busy || form.items.length >= 20}
              onPress={() => change({ ...form, items: [...form.items, { id: randomUUID(), name: '', price: '', quantity: '1' }] }, 'items')} />
          </View>
        </View>
        {orderId && tracking.current?.items.some(old=>!form.items.some(item=>item.id===old.id && item.name.trim()===old.name_snapshot && (item.variant?.trim()??'')===(old.variant_snapshot??''))) &&
          <Text style={e.caption}>{tr('儲存後，改名、更改規格或刪除的商品會移除原有單位成本。')}</Text>}
        {!!fields.items && <Text accessibilityRole="alert" style={e.error}>{trMessage(fields.items)}</Text>}
        <View style={e.surface}>
          {form.items.length === 0 && <View style={[e.inset, { alignItems: 'center', paddingVertical: 20 }]}>
            <Ionicons name="bag-outline" size={26} color={color.muted} /><Text style={e.caption}>{tr`尚未加入商品，點按上方「加入商品」。`}</Text>
          </View>}
          {form.items.map((item, index) => {
            const quantity = /^\d+$/.test(item.quantity.trim()) ? Number(item.quantity) : NaN;
            const validQuantity = Number.isInteger(quantity) && quantity >= 1 && quantity <= 999;
            const quantityWidth = item.quantity.trim().length > 2 ? Math.max(32, Math.ceil(30 * fontScale)) : Math.max(20, Math.ceil(20 * fontScale));
            return <View key={item.id} onLayout={(event) => { itemPositions.current[item.id] = event.nativeEvent.layout.y; }}>
              {index > 0 && <View style={e.divider} />}
              <View style={f.item}>
                <View style={e.row}>
                  <Text style={e.caption}>{index + 1}.</Text>
                  <TextInput ref={(ref) => { inputs.current[`item.${item.id}.name`] = ref; }} accessibilityLabel={tr`商品 ${index + 1} 名稱`}
                    placeholder={tr("輸入商品名稱")} placeholderTextColor={color.muted} selectionColor={color.ink} value={item.name} editable={!busy} multiline submitBehavior="blurAndSubmit"
                    style={f.itemName} onFocus={() => revealInput(`item.${item.id}.name`)} onBlur={() => releaseInput(`item.${item.id}.name`)} onChangeText={(value) => itemChange(item.id, 'name', value)} />
                  {!item.variant && !variantRows.has(item.id) && <TextAction title={tr('規格')} icon="add" disabled={busy}
                    onPress={()=>setVariantRows(prev=>new Set(prev).add(item.id))}/>}
                  <Pressable accessibilityRole="button" accessibilityLabel={tr`移除商品 ${index + 1}`} accessibilityState={{ disabled: busy }} disabled={busy}
                    onPress={() => removeItem(item)}
                    style={({ pressed }) => [e.iconButton, pressed && e.pressed]}><Ionicons name="trash-outline" size={17} color={color.muted} /></Pressable>
                </View>
                {!!fields[`item.${item.id}.name`] && <Text accessibilityRole="alert" style={e.error}>{trMessage(fields[`item.${item.id}.name`])}</Text>}
                {countChars(item.name) > 100 && <Text style={[e.caption, { textAlign: 'right' }]}>{countChars(item.name)} / 120</Text>}
                {(!!item.variant || variantRows.has(item.id)) && <CompactField
                  ref={ref=>{inputs.current['item.'+item.id+'.variant']=ref;}}
                  autoFocus={!item.variant && variantRows.has(item.id)} accessibilityLabel={tr('規格（選填）')} placeholder={tr('例如：黑色 / M、01 色號')}
                  value={item.variant??''} editable={!busy} error={fields['item.'+item.id+'.variant']}
                  onFocus={()=>{setVariantRows(prev=>new Set(prev).add(item.id));revealInput('item.'+item.id+'.variant');}}
                  onBlur={()=>releaseInput('item.'+item.id+'.variant')}
                  onChangeText={value=>itemChange(item.id,'variant',value)} />}
                <View style={[f.itemValues, itemFieldsExpanded && { flexWrap: 'wrap' }]}>
                  <View style={{ flex: 2, minWidth: 112 }}><CompactField ref={(ref) => { inputs.current[`item.${item.id}.price`] = ref; }}
                    accessibilityLabel={tr`商品 ${index + 1} 單價（${currency}）`} leading={<Text style={f.currency}>{symbol}</Text>}
                    keyboardType={amountKeyboard} placeholder={tr("單價")} value={item.price} editable={!busy}
                    style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }} onFocus={() => revealInput(`item.${item.id}.price`)} onBlur={() => releaseInput(`item.${item.id}.price`)} onChangeText={(value) => itemChange(item.id, 'price', value)} /></View>
                  <View style={f.stepper}>
                    <Pressable accessibilityRole="button" accessibilityLabel={tr`減少商品 ${index + 1} 數量`} disabled={busy || !validQuantity || quantity <= 1}
                      accessibilityState={{ disabled: busy || !validQuantity || quantity <= 1 }}
                      onPress={() => itemChange(item.id, 'quantity', String(quantity - 1))}
                      style={({ pressed }) => [e.iconButton, (pressed || busy || !validQuantity || quantity <= 1) && e.pressed]}><Ionicons name="remove" size={17} color={color.ink} /></Pressable>
                    <TextInput ref={(ref) => { inputs.current[`item.${item.id}.quantity`] = ref; }} accessibilityLabel={tr`商品 ${index + 1} 數量`}
                      keyboardType="number-pad" selectionColor={color.ink} value={item.quantity} editable={!busy} style={[f.quantity, { width: quantityWidth }]}
                      onFocus={() => revealInput(`item.${item.id}.quantity`)} onBlur={() => releaseInput(`item.${item.id}.quantity`)} onChangeText={(value) => itemChange(item.id, 'quantity', value)} />
                    <Pressable accessibilityRole="button" accessibilityLabel={tr`增加商品 ${index + 1} 數量`} disabled={busy || !validQuantity || quantity >= 999}
                      accessibilityState={{ disabled: busy || !validQuantity || quantity >= 999 }}
                      onPress={() => itemChange(item.id, 'quantity', String(quantity + 1))}
                      style={({ pressed }) => [e.iconButton, (pressed || busy || !validQuantity || quantity >= 999) && e.pressed]}><Ionicons name="add" size={17} color={color.ink} /></Pressable>
                  </View>
                  <View style={[f.lineAmount, itemFieldsExpanded && { flexBasis: '100%', flexDirection: 'row', justifyContent: 'space-between' }]}>
                    <Text style={f.currency}>{tr`行金額`}</Text><Text style={[e.numeric, { fontWeight: '500' }]}>{itemAmount(item,currency)}</Text>
                  </View>
                </View>
                {['price', 'quantity'].map((key) => fields[`item.${item.id}.${key}`] ? <Text key={key} accessibilityRole="alert" style={e.error}>{trMessage(fields[`item.${item.id}.${key}`])}</Text> : null)}
              </View>
            </View>;
          })}
        </View>
        {totals && <View style={[e.rowWrap,{justifyContent:'space-between'}]}><Text style={e.caption}>{tr('商品小計')}</Text><Text style={e.numeric}>{orderMoney(totals.subtotal,currency)}</Text></View>}
        {form.items.length >= 20 && <Text style={e.caption}>{tr`每張訂單最多 20 項商品。`}</Text>}
      </View>
      <View style={f.section} onLayout={(event) => { sectionPositions.current.shipping = event.nativeEvent.layout.y; }}>
        <SectionHeading title={tr("配送方式")} icon="car-outline" />
        <View style={f.shippingGrid}>{SHIPPING.map((shipping) => <Pressable key={shipping} accessibilityRole="radio"
          accessibilityState={{ checked: form.shipping === shipping, disabled: busy }} disabled={busy} onPress={() => switchShipping(shipping)}
          style={({ pressed }) => [f.shippingOption, form.shipping === shipping && f.shippingSelected, pressed && e.pressed]}>
          <Ionicons name={form.shipping === shipping ? 'checkmark-circle' : shipping === 'pickup' ? 'person-outline' : shipping === 'custom' ? 'create-outline' : 'cube-outline'} size={20} color={color.ink} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={f.shippingName}>{tr(shippingText[shipping])}</Text>
            {(shipping==='sf_collect'||shipping==='custom') && <Text style={f.currency}>{shipping==='sf_collect'?tr("買家另付運費"):tr("設定商家運費")}</Text>}</View>
        </Pressable>)}</View>
        {form.shipping === 'sf_collect' && <Text style={e.caption}>{tr`運費由買家另付順豐；商品貨款仍需先付。`}</Text>}
        {form.shipping === 'custom' && <CompactField ref={(ref) => { inputs.current.shippingFee = ref; }} label={tr`商家收取運費（${currency}）`}
          keyboardType={amountKeyboard} value={form.shippingFee} editable={!busy} error={fields.shippingFee} style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }}
          onFocus={() => revealInput('shippingFee')} onBlur={() => releaseInput('shippingFee')} onChangeText={value=>{if(actualCurrency.current===currency && current.current)change({...current.current,shippingFee:value},'shippingFee');}} />}
        <OptionalOrderField title={tr("整單固定折扣（選填）")} icon="pricetag-outline"
          value={form.discount} error={fields.discount} disabled={busy||preparingReview}>
          {focus=><CompactField autoFocus={focus} ref={(ref) => { inputs.current.discount = ref; }} accessibilityLabel={tr`整單固定折扣（${currency}，選填）`}
            leading={<Text style={e.caption}>{symbol}</Text>} keyboardType={amountKeyboard} placeholder={minorUnitDigits===0?"0":"0.00"} value={form.discount} editable={!busy} error={fields.discount}
            style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }} onFocus={() => revealInput('discount')} onBlur={() => releaseInput('discount')} onChangeText={value=>{if(actualCurrency.current===currency && current.current)change({...current.current,discount:value},'discount');}} />}
        </OptionalOrderField>
      </View>
      <View style={f.section} onLayout={event => { sectionPositions.current.payment = event.nativeEvent.layout.y; }}>
        {linked && <View style={[e.surface,e.inset,{gap:6}]}>
          <SectionHeading title={tr('預付款抵扣')} right={<TextAction title={tr('重新讀取結餘')} disabled={busy||preparingReview} onPress={()=>{changeCredit('');setBalance(null);reloadBalance(n=>n+1);}}/>}/>
          {account && <>
            <View style={e.rowWrap}>
              <Text style={[e.body,{flex:1}]}>{tr`可用結餘 ${compactMoney(account.balance,currency)}`}</Text>
              {(account.balance>0 || !!creditText) && <TextAction title={tr('使用上限')} disabled={busy||preparingReview||!maximum}
                onPress={()=>changeCredit(moneyInputText(moneyFromMinor(currency,maximum)))}/>}
            </View>
            {(account.balance>0 || !!creditText) && <CompactField ref={ref=>{inputs.current.credit=ref;}} label={tr('抵扣金額（選填）')} keyboardType={amountKeyboard}
              editable={!busy && !preparingReview} value={creditText} onChangeText={changeCredit}
              onFocus={()=>revealInput('credit')} onBlur={()=>releaseInput('credit')}
              leading={<Text style={e.caption}>{symbol}</Text>} placeholder={minorUnitDigits?'0.00':'0'}
              error={invalidCredit?tr('請重新核對客戶、可用結餘及抵扣金額。'):undefined}/>}
            {prepaid>0 && <>
              <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
                <Text style={e.caption}>{tr('抵扣後結餘')} {compactMoney(account.balance-prepaid,currency)}</Text>
                <Text style={e.fieldLabel}>{tr('尚需支付')} {compactMoney(total!-prepaid,currency)}</Text>
              </View>
              {full && <Text style={[e.fieldLabel,{color:color.green}]}>{tr('儲存後以預付款全額結清')}</Text>}
              <Text style={e.caption}>{tr('正式儲存訂單才扣減結餘。草稿不保留抵扣金額。')}</Text>
            </>}
          </>}
        </View>}
        {!full && <>
        <OrderPaymentSection currency={currency} value={form.payment} disabled={busy} onChange={(payment) => change({ ...form, payment, paymentChosen: true }, 'payment')} />
        {link && <>
          {!!link.accountName && <Text style={e.body}>{link.accountName}</Text>}
          <CompactField ref={ref => { inputs.current.paymentUrl = ref; }} label={link.methodId===PAYPAL_METHOD_ID?tr('本單 PayPal 收款連結'):tr('本單付款連結')} value={link.paymentUrl}
            editable={!busy} multiline keyboardType="url" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="off" textContentType="none" smartInsertDelete={false}
            onFocus={() => revealInput('paymentUrl')} onBlur={() => releaseInput('paymentUrl')}
            onChangeText={paymentUrl => change({ ...form, payment: { ...link, paymentUrl } }, 'paymentUrl')} error={linkError ? trMessage(linkError) : undefined} />
          {link.methodId===PAYPAL_METHOD_ID && <Text style={e.caption}>{tr('只接受 paypal.com 或 paypal.me 連結。請在 PayPal 核對收款人、應付金額及幣種，到帳後手動確認。')}</Text>}
          {!!linkHost && <><Text style={e.caption}>{tr('付款網域')}</Text><Text style={e.body}>{linkHost}</Text></>}
          <Text accessibilityLiveRegion="polite" style={[e.caption, linkConfirmed && !linkError && { color: color.green }]}>{!link.paymentUrl ? tr('尚未填寫本單連結') : linkError ? tr('連結格式不符合要求') : linkConfirmed ? tr('本單已確認') : reviewState.phase === 'expired' ? tr('本次核對已失效') : reviewState.phase === 'changed' ? tr('付款資料已變更，請重新核對') : tr('格式符合要求，尚未確認')}</Text>
          {reviewState.phase === 'error' && <Text accessibilityRole="alert" style={e.error}>{tr('未能完成本次核對，請重新核對。')}</Text>}
          <Text style={e.caption}>{prepaid?tr('抵扣後請先核對餘款的付款連結。'):tr('可儲存空連結或尚未確認的普通訂單；未完成資料不能用於正式付款請求。')}</Text>
          <ActionButton title={tr('核對付款資料')} secondary busy={preparingReview || reviewState.phase === 'preparing'} disabled={busy || invalidCredit || !linkHost || !!linkError || linkConfirmed} onPress={prepareReview} />
        </>}
        </>}
      </View>
      <View style={f.section} onLayout={(event) => { sectionPositions.current.note = event.nativeEvent.layout.y; }}>
        <OptionalOrderField title={tr("訂單備註（選填）")} icon="document-text-outline"
          value={form.note} error={fields.note} disabled={busy||preparingReview}>
          {focus=><CompactField autoFocus={focus} ref={(ref) => { inputs.current.note = ref; }} accessibilityLabel={tr("訂單備註（選填）")} value={form.note} editable={!busy} multiline
          error={fields.note} placeholder={tr("例如：顏色、尺寸或交付安排")} onFocus={() => revealInput('note')} onBlur={() => releaseInput('note')} onChangeText={(value) => change({ ...form, note: value }, 'note')} />}
        </OptionalOrderField>
        {!!form.note && <Text style={[e.caption, { textAlign: 'right' }]}>{countChars(form.note)} / 500</Text>}
      </View>
      <View style={{ gap: 4 }}><Text style={e.caption}>{full?tr("儲存成功才計入 Free 額度。"):tr`${isNew ? tr("儲存成功才計入 Free 額度。") : tr("儲存修改不會建立新單或再扣額度。")}本頁不代表已收款。`}</Text>
        {isNew && <View style={{ alignSelf: 'center' }}><TextAction title={tr("捨棄草稿")} danger disabled={busy} onPress={discard} /></View>}
      </View>
    </ScrollView>
    <View style={[f.footer, { paddingBottom: keyboardVisible ? 6 : Math.max(insets.bottom, 12) }]}>
      {!!fields.total && <Text accessibilityRole="alert" style={e.error}>{trMessage(fields.total)}</Text>}
      <View style={[f.footerRow, !keyboardVisible && expandedFields && { flexDirection: 'column', alignItems: 'stretch' }]}>
        <View style={{ flex: keyboardVisible || !expandedFields ? 1 : undefined, minWidth: 0, gap: 2 }}>{prepaid>0 && total!==null && <Text style={e.caption}>{tr('訂單總額')} {orderMoney(total,currency)}</Text>}
          <Text style={e.caption}>{prepaid?tr('尚需支付'):tr`應付總額`}</Text>
          <Text style={[e.numeric, f.footerTotal, { textAlign: 'left', fontSize: total === null || keyboardVisible ? 16 : 23 }]}>{total === null ? tr("待填寫有效金額") : orderMoney(total-prepaid,currency)}</Text></View>
        {keyboardVisible ? <TextAction title={tr("完成輸入")} onPress={Keyboard.dismiss} /> :
          <View style={{ maxWidth: '100%' }}><ActionButton title={isNew ? tr("儲存訂單") : tr("儲存修改")} icon="document-text-outline" busy={busy} disabled={invalidCredit || preparingReview || reviewState.phase === 'preparing' || reviewState.phase === 'confirming'} onPress={() => { void save(); }} /></View>}
      </View>
    </View>
  </KeyboardAvoidingView>
  {customerOpen && <CustomerPicker name={form.buyer} close={()=>setCustomerOpen(false)} select={row=>{
    if (!alive.current || closed.current || saving.current) return;
    setBalance(null);setCreditText('');customer.current=row;
    setCustomerOpen(false);
    change({...form,buyer:row.name},'buyer');
  }}/>}
  {pickerOpen && <ProductPickerModal currency={currency} slots={productSlots(form)} onClose={()=>setPickerOpen(false)} onAdd={addProduct}/>}
  <Modal visible={currencyOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>{if(!saving.current)setCurrencyOpen(false);}}>
    <SafeAreaView style={s.page} accessibilityViewIsModal><ScrollView contentContainerStyle={e.content}>
      <View style={e.row}><Text accessibilityRole="header" style={[e.sectionTitle,{flex:1}]}>{pendingCurrency?tr('更改訂單貨幣？'):tr('訂單貨幣')}</Text>
        <TextAction title={tr('取消')} disabled={busy} onPress={()=>{if(pendingCurrency)setPendingCurrency(null);else setCurrencyOpen(false);}}/></View>
      {pendingCurrency ? <>
        <Text style={e.fieldLabel}>{currency} → {pendingCurrency}</Text>
        <Text style={e.body}>{tr('更改貨幣會清除商品單價、折扣、運費及本單的收款選擇。請重新輸入金額及核對付款資料。不會進行匯率換算。')}</Text>
        <ActionButton title={tr('更改並清空金額')} busy={busy} onPress={()=>chooseCurrency(pendingCurrency,true)}/>
      </> : <CurrencyChoices value={currency} onChange={next=>chooseCurrency(next)} disabled={busy}/>}
    </ScrollView></SafeAreaView>
  </Modal>
  <PaymentLinkReviewModal state={reviewState} onCancel={() => review.invalidate('idle')} onConfirm={() => { if (current.current) void review.confirm(current.current,actualCurrency.current); }} />
  </View></>;
}

const f = StyleSheet.create({
  section: { gap: 8 },
  item: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12, gap: 6 },
  itemName: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 10, fontSize: 15, lineHeight: 23, fontWeight: '500', color: color.ink },
  itemValues: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  currency: { fontSize: 12, lineHeight: 18, color: color.muted },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: color.line, borderRadius: 9 },
  quantity: { minHeight: 44, paddingVertical: 8, paddingHorizontal: 0, textAlign: 'center', fontVariant: ['tabular-nums'], fontSize: 15, color: color.ink },
  lineAmount: { flex: 1, minWidth: 84, alignItems: 'flex-end', gap: 2 },
  shippingGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shippingOption: { flexBasis: '47%', flexGrow: 1, minWidth: 0, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9,
    paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: color.line, borderRadius: 11, backgroundColor: color.surface },
  shippingSelected: { borderColor: color.ink, backgroundColor: color.bg },
  shippingName: { fontSize: 14, lineHeight: 21, fontWeight: '500', color: color.ink },
  footer: { paddingTop: 12, paddingHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, backgroundColor: color.surface, gap: 6 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerTotal: { lineHeight: 31, fontWeight: '600' },
});
