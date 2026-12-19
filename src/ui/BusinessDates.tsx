import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { businessRange, monthDay, validBusinessRange, type BusinessPreset, type BusinessRange } from '../domain/businessDates';
import { tr } from '../i18n';
import { useLanguage } from '../i18n/react';
import { color, s } from './common';
import { ActionButton, SectionHeading, TextAction, e } from './editorial';

export type Selection=BusinessPreset|BusinessRange;
export function BusinessDates({today,selection,close,apply}:{
  today:string;selection:Selection;close:()=>void;apply:(value:Selection)=>void;
}) {
  const {locale}=useLanguage();
  const [choice,setChoice]=useState(selection);
  const range=typeof choice==='string'?businessRange(choice,today):choice;
  const [field,setField]=useState<'start'|'end'>('start');
  const [month,setMonth]=useState(range.start.slice(0,7));
  const offset=new Date(month+'-01T00:00:00Z').getUTCDay();
  const count=Number(monthDay(month,0,1).slice(8));
  const weekdays=locale==='en'?['Su','Mo','Tu','We','Th','Fr','Sa']:Array.from('日一二三四五六');
  function focus(key:'start'|'end') {
    setField(key);
    setMonth(range[key].slice(0,7));
  }
  function pick(day:string) {
    if(field==='start') {
      setChoice({start:day,end:day>range.end?day:range.end});
      setField('end');
    } else setChoice({...range,end:day});
  }
  return <Modal visible presentationStyle="pageSheet" animationType="slide" onRequestClose={close}>
    <SafeAreaView style={s.page}>
      <ScrollView contentContainerStyle={{padding:12,gap:12}}>
        <SectionHeading title={tr('日期範圍')} right={<TextAction title={tr('取消')} onPress={close}/>}/>
        <View style={[e.rowWrap,{gap:6}]}>
          {(['today','month','previous','custom'] as const).map((key,i)=>{
            const selected=key==='custom'?typeof choice!=='string':key===choice;
            return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected}}
              style={{flexGrow:1,minHeight:44,paddingHorizontal:8,borderRadius:10,justifyContent:'center',
                backgroundColor:selected?color.ink:color.surface}}
              onPress={()=>{if(key==='custom'){setChoice(range);focus('start');}else setChoice(key);}}>
              <Text style={[e.fieldLabel,{textAlign:'center',color:selected?color.surface:color.ink}]}>
                {[tr('今日'),tr('本月'),tr('上月'),tr('自訂')][i]}
              </Text>
            </Pressable>;
          })}
        </View>
        <View style={e.rowWrap}>
          {(['start','end'] as const).map(key=>{
            const selected=typeof choice!=='string'&&field===key;
            return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected}}
              style={[e.surface,{flexGrow:1,padding:10,borderWidth:1,borderColor:selected?color.ink:color.line}]}
              onPress={()=>{setChoice(range);focus(key);}}>
              <Text style={e.caption}>{key==='start'?tr('開始日期'):tr('結束日期')}</Text>
              <Text style={e.body}>{range[key]}</Text>
            </Pressable>;
          })}
        </View>
        {typeof choice!=='string' && <>
          <View style={[e.rowWrap,{justifyContent:'space-between'}]}>
            <TextAction title={tr('上個月')} disabled={month==='1970-01'||(field==='end'&&month<=range.start.slice(0,7))}
              onPress={()=>setMonth(monthDay(month,1,-1).slice(0,7))}/>
            <Text style={e.sectionTitle}>{month}</Text>
            <TextAction title={tr('下個月')} disabled={month>=today.slice(0,7)} onPress={()=>setMonth(monthDay(month,1,1).slice(0,7))}/>
          </View>
          <View style={{flexDirection:'row',flexWrap:'wrap'}}>
            {weekdays.map(day=><Text key={day} style={[e.caption,{width:'14.28%',textAlign:'center'}]}>{day}</Text>)}
            {Array.from({length:offset+count},(_,i)=>{
              const n=i-offset+1;
              if(n<=0) return <View key={i} style={{width:'14.28%'}}/>;
              const day=monthDay(month,n);
              const disabled=day>today||(field==='end'&&day<range.start);
              const selected=day===range.start||day===range.end;
              return <Pressable key={i} accessibilityRole="button" accessibilityLabel={day} disabled={disabled}
                accessibilityState={{selected,disabled}} onPress={()=>pick(day)}
                style={{width:'14.28%',minHeight:44,justifyContent:'center',borderRadius:10,
                  backgroundColor:selected?color.ink:day>range.start&&day<range.end?color.mutedSurface:undefined}}>
                <Text style={[e.body,{textAlign:'center',color:selected?color.surface:color.ink,opacity:disabled?0.3:1}]}>{n}</Text>
              </Pressable>;
            })}
          </View>
        </>}
        <ActionButton title={tr('套用')} disabled={!validBusinessRange(range,today)} onPress={()=>apply(choice)}/>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
