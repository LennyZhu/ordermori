import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../src/AppProvider';
import { useLanguage } from '../../src/i18n/react';
import { tr, trMessage } from '../../src/i18n';
import { ActionButton, e } from '../../src/ui/editorial';
import { ErrorNotice, Loading, color, s } from '../../src/ui/common';
import { CurrencyChoices } from '../../src/ui/CurrencyChoices';
import { ShopCurrencySettingsController } from '../../src/ui/shopCurrencySettings';

export default function CurrencySettingsScreen() {
  useLanguage();
  const {store}=useApp();
  const controller=useMemo(()=>new ShopCurrencySettingsController(store),[store]);
  const state=useSyncExternalStore(controller.subscribe,controller.getSnapshot,controller.getSnapshot);
  useEffect(()=>{void controller.start();return()=>controller.stop();},[controller]);
  const busy=state.phase!=='ready';
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}>
    <ScrollView contentContainerStyle={e.content}>
      <Text style={e.body}>{tr('預設貨幣適用於之後新增的訂單，不會變更已有訂單及商品價格。')}</Text>
      <Text style={e.caption}>{tr('已有草稿會保留原有貨幣。')}</Text>
      {state.phase==='loading'?<Loading/>:state.choice && <CurrencyChoices value={state.choice} onChange={code=>controller.choose(code)} disabled={busy||!!state.error}/>}
      <Text style={e.caption}>{tr('更改預設貨幣不會進行匯率換算。')}</Text>
      {!!state.error && <ErrorNotice message={trMessage(state.error)} retry={()=>{void controller.load(true);}}/>}
      {state.saved && <Text accessibilityLiveRegion="polite" style={[e.caption,{color:color.green}]}>{tr('預設貨幣已儲存。')}</Text>}
    </ScrollView>
    <View style={{paddingHorizontal:20,paddingTop:12,paddingBottom:16}}><ActionButton title={tr('儲存設定')} busy={state.phase==='saving'} disabled={busy||!state.settings||!!state.error} onPress={()=>{void controller.save();}}/></View>
  </SafeAreaView>;
}
