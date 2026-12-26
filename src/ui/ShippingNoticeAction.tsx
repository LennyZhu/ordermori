import { useCallback, useRef, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../AppProvider';
import { loadNativeClipboardWriter } from '../data/paymentClipboardNative';
import { DomainError, errorMessage } from '../domain/model';
import { NOTICE_LOCALES, noticeLocaleName } from '../domain/noticeCopy';
import type { NoticeLocale } from '../domain/noticeCopy';
import { shippingMessage } from '../domain/shippingNotice';
import type { ShippingNotice } from '../domain/shippingNotice';
import { tr, trMessage } from '../i18n';
import { useLanguage } from '../i18n/react';
import { color, s } from './common';
import { ActionButton, e, SectionHeading, TextAction } from './editorial';

type Props={id:string;orderRevision:number;logisticsRevision:number};
type Action='preview'|'copy'|'share';

export function ShippingNoticeAction({id,orderRevision,logisticsRevision}:Props) {
  const {store}=useApp();
  const {locale}=useLanguage();
  const [preview,setPreview]=useState<ShippingNotice|null>(null);
  const [output,setOutput]=useState<NoticeLocale>(locale);
  const [busy,setBusy]=useState<Action|null>(null);
  const [error,setError]=useState('');
  const [copied,setCopied]=useState(false);
  const lock=useRef(false);
  const focused=useRef(false);
  useFocusEffect(useCallback(()=>{
    focused.current=true;
    return ()=>{focused.current=false;};
  },[]));
  const message=preview ? shippingMessage(preview,output) : '';
  function close() {
    if(lock.current) return;
    setPreview(null); setError(''); setCopied(false);
  }
  async function run(action:Action) {
    if(lock.current || !focused.current) return;
    lock.current=true; setBusy(action); setError(''); setCopied(false);
    try {
      const live=await store.getShippingNotice(id,orderRevision,logisticsRevision);
      if(!focused.current || AppState.currentState!=='active') return;
      if(action==='preview') {
        setOutput(live.preferredLocale??locale);
        setPreview(live);
        return;
      }
      // A restored database can have the same revisions but different content.
      if(!preview || shippingMessage(live,output)!==message)
        throw new DomainError('conflict','訂單已改變或任務已取消，請重新預覽。');
      if(action==='copy') {
        if(!await loadNativeClipboardWriter()(message)) throw new Error();
        if(focused.current) setCopied(true);
      } else {
        await Share.share({message});
      }
    } catch(cause) {
      if(focused.current) {
        if(cause instanceof DomainError && cause.code!=='clipboard_unavailable') setPreview(null);
        setError(cause instanceof DomainError ? errorMessage(cause) : '未能輸出發貨通知，請重試。');
      }
    } finally {
      lock.current=false;
      setBusy(null);
    }
  }
  const problem=!!error && <Text accessibilityRole="alert" style={e.error}>{trMessage(error)}</Text>;
  return <>
    <TextAction title={tr('發貨通知')} icon="paper-plane-outline"
      disabled={!!busy} onPress={()=>run('preview')} />
    {!preview && problem}
    {preview && <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={close}>
      <SafeAreaView style={s.page} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={e.content}>
          <SectionHeading title={tr('發貨通知')} right={<TextAction title={tr('關閉')} disabled={!!busy} onPress={close} />} />
          <View style={{gap:6}}>
            <Text style={e.fieldLabel}>{tr('通知語言')}</Text>
            <View style={e.rowWrap}>
              {NOTICE_LOCALES.map(code=><Pressable key={code} accessibilityRole="button"
                accessibilityState={{selected:code===output,disabled:!!busy}} disabled={!!busy}
                onPress={()=>{setOutput(code);setCopied(false);setError('');}}
                style={({pressed})=>[{minHeight:44,borderRadius:10,paddingHorizontal:14,justifyContent:'center',
                  backgroundColor:code===output?color.ink:color.surface},pressed&&e.pressed]}>
                <Text style={[e.actionText,{color:code===output?color.surface:color.ink}]}>{tr(noticeLocaleName[code])}</Text>
              </Pressable>)}
            </View>
          </View>
          {!preview.tracking && <Text style={e.caption}>{tr('未填寫運單號碼。你可以先返回補充，或直接分享以下通知。')}</Text>}
          <View style={[e.surface,e.inset]}><Text style={e.body}>{message}</Text></View>
          <Text style={e.caption}>{tr('傳送前請核對通知內容及收件對象。')}</Text>
          {problem}
          {copied && <Text accessibilityLiveRegion="polite" style={[e.caption,{color:color.green}]}>{tr('發貨通知已複製，請自行傳送給客人。')}</Text>}
          <ActionButton title={tr('分享發貨通知')} icon="share-outline" busy={busy==='share'} disabled={!!busy} onPress={()=>run('share')} />
          <ActionButton title={tr('複製發貨通知')} secondary icon="copy-outline" busy={busy==='copy'} disabled={!!busy} onPress={()=>run('copy')} />
        </ScrollView>
      </SafeAreaView>
    </Modal>}
  </>;
}
