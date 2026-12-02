import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SUPPORTED_CURRENCIES, getCurrencyDefinition } from '../domain/staged/currency';
import type { CurrencyCode } from '../domain/staged/currency';
import { useLanguage } from '../i18n/react';
import { tr } from '../i18n';
import { currencyName } from './currencyPresentation';
import { e } from './editorial';
import { color } from './common';

export function CurrencyChoices({value,onChange,disabled=false,compact=false}:{value:CurrencyCode;onChange:(code:CurrencyCode)=>void;disabled?:boolean;compact?:boolean}) {
  useLanguage();
  return <View accessibilityRole="radiogroup" accessibilityLabel={tr('貨幣')} style={compact?[e.rowWrap,{gap:8}]:e.surface}>
    {SUPPORTED_CURRENCIES.map((code,index)=><View key={code} style={compact?{flexGrow:1}:undefined}>
      {!compact && index>0 && <View style={[e.divider,{marginHorizontal:14}]}/>}
      <Pressable accessibilityRole="radio" accessibilityLabel={`${code} ${currencyName(code)} ${getCurrencyDefinition(code).symbol}`} accessibilityState={{checked:value===code,disabled}}
        disabled={disabled} onPress={()=>onChange(code)} style={({pressed})=>[e.row,compact?{minHeight:44,paddingHorizontal:10,paddingVertical:10,borderWidth:1,borderColor:value===code?color.ink:color.line,borderRadius:10,justifyContent:'center'}:[e.inset,{minHeight:64}],(pressed||disabled)&&e.pressed]}>
        {compact?<Text style={e.fieldLabel}>{code}</Text>:<View style={{flex:1,minWidth:0,gap:2}}><Text style={e.body}>{currencyName(code)}</Text><Text style={e.caption}>{code} · {getCurrencyDefinition(code).symbol}</Text></View>}
        {!compact && <Ionicons name={value===code?'checkmark-circle':'ellipse-outline'} size={22} color={color.ink} accessible={false}/>}
      </Pressable>
    </View>)}
  </View>;
}
