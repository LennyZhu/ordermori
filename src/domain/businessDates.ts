import { QUOTA_TIME_ZONE, validQuotaPeriod } from './quota.ts';

export type BusinessRange={start:string;end:string};
export type BusinessPreset='today'|'month'|'previous';

const formatter=new Intl.DateTimeFormat('en',{timeZone:QUOTA_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
export function hongKongDay(date:Date) {
  const parts=formatter.formatToParts(date);
  return ['year','month','day'].map(key=>parts.find(p=>p.type===key)!.value).join('-');
}

// Calendar arithmetic on date labels, independent of the device time zone.
export function monthDay(month:string,day:number,offset=0) {
  const [y,m]=month.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+offset,day)).toISOString().slice(0,10);
}
export function businessRange(preset:BusinessPreset,today:string):BusinessRange {
  const month=today.slice(0,7);
  if(preset==='previous') return {start:monthDay(month,1,-1),end:monthDay(month,0)};
  return {start:preset==='today'?today:month+'-01',end:today};
}
export function validDay(value:string) {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && validQuotaPeriod(value.slice(0,7))
    && monthDay(value.slice(0,7),Number(value.slice(8)))===value;
}
export function validBusinessRange(range:BusinessRange,today:string) {
  return !!range && validDay(range.start) && validDay(range.end) && range.start<=range.end && range.end<=today;
}
