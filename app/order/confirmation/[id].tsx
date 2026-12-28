import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ActionSheetIOS, Alert, Image, Platform, Pressable, StyleSheet, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useApp } from '../../../src/AppProvider';
import { DomainError, errorMessage } from '../../../src/domain/model';
import { NOTICE_TEMPLATES, templateName, NOTICE_LOCALES, noticeLocaleName } from '../../../src/domain/notice';
import type { NoticeTemplate, NoticeLocale, OrderConfirmation } from '../../../src/domain/notice';
import { exportConfirmation } from '../../../src/data/confirmationExportNative';
import { tr, trMessage } from '../../../src/i18n';
import { useLanguage } from '../../../src/i18n/react';
import { usePro } from '../../../src/ui/usePro';
import { NoticeCapture, releaseNoticeCapture } from '../../../src/ui/NoticeCapture';
import type { NoticePreview } from '../../../src/ui/NoticeCapture';
import { ActionButton, e } from '../../../src/ui/editorial';
import { ErrorNotice, Loading, color, s } from '../../../src/ui/common';

export default function ConfirmationScreen() {
  const {id,revision}=useLocalSearchParams<{id:string;revision:string}>();
  const {locale:appLocale}=useLanguage();
  const {width}=useWindowDimensions(),insets=useSafeAreaInsets();
  const {store,version}=useApp();
  const pro=usePro(),router=useRouter();
  const [locale,setLocale]=useState<NoticeLocale>(appLocale);
  const [template,setTemplate]=useState<NoticeTemplate>('editorial');
  const [hide,setHide]=useState(false);
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false);
  const removeBranding=hide && pro.hasPro;
  const paperWidth=Math.min(520,width-insets.left-insets.right-40);
  function picker<T extends string>(title:string, values:readonly T[], current:T, label:(value:T)=>string, select:(value:T)=>void) {
    const open=()=>{
      const options=values.map(value=>(value===current?'✓  ':'')+label(value));
      if(Platform.OS==='ios'){
        ActionSheetIOS.showActionSheetWithOptions({
          title,options:[...options,tr('取消')],cancelButtonIndex:values.length,
          tintColor:color.ink,userInterfaceStyle:'light',
        },index=>{
          const next=values[index];
          if(next && next!==current)select(next);
        });
      } else {
        Alert.alert(title,undefined,[
          ...values.map((value,index)=>({text:options[index],onPress:()=>select(value)})),
          {text:tr('取消'),style:'cancel'},
        ]);
      }
    };
    return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityValue={{text:label(current)}}
      accessibilityState={{disabled:busy}} disabled={busy} onPress={open}
      style={({pressed})=>[styles.picker,(pressed||busy)&&e.pressed]}>
      <Text style={[e.fieldLabel,styles.value]}>{label(current)}</Text>
      <Ionicons name="chevron-down" size={15} color={color.muted}/>
    </Pressable>;
  }
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <View style={{width:paperWidth,alignSelf:'center',paddingTop:4}}>
      <View style={styles.toolbar}>
        {picker(tr('訂單通知樣式'),NOTICE_TEMPLATES,template,t=>tr(templateName[t]),setTemplate)}
        <View style={styles.divider}/>
        {picker(tr('訂單通知語言'),NOTICE_LOCALES,locale,l=>tr(noticeLocaleName[l]),setLocale)}
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{checked:removeBranding,disabled:busy}} disabled={busy}
        onPress={()=>pro.hasPro?setHide(!hide):router.push('/shop/pro')} style={[e.row,{minHeight:44}]}>
        <Ionicons name={removeBranding?'checkbox':'square-outline'} size={18} color={color.muted}/>
        <Text style={[e.caption,{flex:1}]}>{tr('移除 OrderMori 署名 · Pro')}</Text>
      </Pressable>
    </View>
    {paperWidth>0 && <Preview key={JSON.stringify([id,revision,version,locale,template,removeBranding,paperWidth,retry])}
      id={id} revision={Number(revision)} width={paperWidth} template={template} locale={locale} removeBranding={removeBranding}
      store={store} setBusy={setBusy} retry={()=>setRetry(n=>n+1)}/>}
  </SafeAreaView>;
}

function Preview({store,id,revision,width,template,locale,removeBranding,retry,setBusy}:{
  store:ReturnType<typeof useApp>['store'];id:string;revision:number;width:number;template:NoticeTemplate;
  locale:NoticeLocale;removeBranding:boolean;retry:()=>void;setBusy:(busy:boolean)=>void;
}) {
  const [doc,setDoc]=useState<OrderConfirmation>();
  const [image,setImage]=useState<NoticePreview>();
  const [displayed,setDisplayed]=useState(false),[saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const [action,setAction]=useState<'share'|'photo'|null>(null);
  const alive=useRef(true),lock=useRef(false),temp=useRef('');
  const load=()=>store.getOrderConfirmation(id,revision,{template,locale,removeBranding});
  useEffect(()=>{
    let current=true;
    alive.current=true;
    void store.getOrderConfirmation(id,revision,{template,locale,removeBranding})
      .then(value=>{if(current)setDoc(value);})
      .catch(cause=>{if(current)setError(errorMessage(cause));});
    return ()=>{
      current=false;alive.current=false;
      if(!lock.current && temp.current) void releaseNoticeCapture(temp.current);
    };
  },[store,id,revision,template,locale,removeBranding]);
  async function authorize(){
    const live=await load();
    if(!alive.current || JSON.stringify(live)!==JSON.stringify(doc))
      throw new DomainError('stale_task','訂單已改變或任務已取消，請重新預覽。');
  }
  async function ready(result:NoticePreview){
    try {
      await authorize();
      temp.current=result.uri;
      setImage(result);
    } catch(cause){
      await releaseNoticeCapture(result.uri);
      if(alive.current)setError(errorMessage(cause));
    }
  }
  async function output(kind:'share'|'photo'){
    if(lock.current || !displayed || !image || error)return;
    lock.current=true;setBusy(true);setAction(kind);
    try {
      await exportConfirmation(kind,image,authorize,()=>alive.current);
      if(alive.current && kind==='photo')setSaved(true);
    } catch(cause) {
      if(alive.current)setError(cause instanceof DomainError?cause.message:'訂單通知未能匯出，請重新預覽後再試。');
    } finally {
      lock.current=false;setBusy(false);
      if(alive.current)setAction(null);
      else await releaseNoticeCapture(image.uri);
    }
  }
  if(error)return <ScrollView contentContainerStyle={s.content}><ErrorNotice message={trMessage(error)} retry={retry}/></ScrollView>;
  if(!doc)return <Loading/>;
  return <View style={{flex:1,width,alignSelf:'center',gap:10,paddingBottom:10}}>
    {image?<ScrollView style={{flex:1}} minimumZoomScale={1} maximumZoomScale={4} contentInsetAdjustmentBehavior="never">
      <Image source={{uri:image.uri}} resizeMode="contain" style={{width,height:width*image.height/image.width}}
        onLoad={()=>setDisplayed(true)} onError={()=>setError('PNG 未能顯示，請重新產生。')}/>
    </ScrollView>:<NoticeCapture document={doc} width={width} prepare={()=>{}} authorize={authorize}
      onReady={result=>void ready(result)} onError={cause=>setError(cause.message)}/>}
    <Text style={e.caption}>{tr('只供核對商品及金額，不含收款資料或備註。')}</Text>
    <View style={e.row}>
      <View style={{flex:1}}><ActionButton secondary title={saved?tr('已儲存至相簿'):tr('儲存至相簿')}
        disabled={!displayed||!!action||saved} busy={action==='photo'} onPress={()=>void output('photo')}/></View>
      <View style={{flex:1}}><ActionButton title={tr('分享圖片')} disabled={!displayed||!!action}
        busy={action==='share'} onPress={()=>void output('share')}/></View>
    </View>
  </View>;
}

const styles=StyleSheet.create({
  toolbar:{flexDirection:'row',alignItems:'center',backgroundColor:color.surface,borderRadius:12},
  picker:{flex:1,minWidth:0,minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',
    paddingHorizontal:8,paddingVertical:4,gap:6},
  value:{flexShrink:1,textAlign:'center'},
  divider:{width:StyleSheet.hairlineWidth,height:20,backgroundColor:color.line},
});
