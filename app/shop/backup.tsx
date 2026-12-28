import { uiDate, tr, trMessage } from "../../src/i18n";
import { useLanguage } from "../../src/i18n/react";
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { usePreventRemove } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../../src/AppProvider';
import { backupLastCreated, chooseBackup, createBackup, exportBackup, releaseBackup } from '../../src/data/backupNative';
import type { BackupPreview } from '../../src/data/backupNative';
import { errorMessage, FREE_LIMIT } from '../../src/domain/model';
import { ActionButton, AmountRow, SectionHeading, e } from '../../src/ui/editorial';
import { ErrorNotice, color, s } from '../../src/ui/common';

function impactMessage({impact}: BackupPreview) {
  if (!impact?.total) return '';
  const {arrivals,notes,settings} = impact;
  return [
    ...(impact.batchLinks ? [tr`將新增、變更或移除 ${impact.batchLinks} 筆訂單批次關聯。`] : []),
    ...(impact.batches ? [tr`將取代或移除 ${impact.batches} 個批次。`] : []),
    ...(impact.logistics ? [tr`將更改或移除 ${impact.logistics} 張訂單的物流資料，可能恢復已清空的內容。`] : []),
    ...(impact.drafts ? [tr`將取代或移除 ${impact.drafts} 份草稿。`] : []),
    ...(impact.costs ? [tr`將取代或移除 ${impact.costs} 張訂單的成本資料。`] : []),
    ...(impact.customers ? [tr`將取代或移除 ${impact.customers} 位客戶的資料或訂單關聯。`] : []),
    ...(impact.cancellations ? [tr`有 ${impact.cancellations} 張訂單的恢復或移除紀錄不同。還原後，訂單可能重新出現、隱藏或回到取消狀態。`] : []),
    ...(arrivals.removed || arrivals.replaced ? [tr`到貨紀錄：刪除 ${arrivals.removed}，覆寫 ${arrivals.replaced}`] : []),
    ...(notes.removed || notes.replaced ? [tr`內部備註：刪除 ${notes.removed}，覆寫 ${notes.replaced}`] : []),
    ...(settings.removed || settings.replaced ? [tr`追蹤設定：刪除 ${settings.removed}，覆寫 ${settings.replaced}`] : []),
  ].join('\n');
}

const date = (value: string) => uiDate(value);
export default function BackupScreen() {
  useLanguage();
  const { store, restoreData, restoreResult } = useApp();
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [expanded,setExpanded]=useState(false);
  const [last, setLast] = useState<string | null>();
  const [created, setCreated] = useState<BackupPreview | null>(null), [selected, setSelected] = useState<BackupPreview | null>(null);
  const lock = useRef(false), alive = useRef(true), createdRef = useRef<BackupPreview | null>(null), selectedRef = useRef<BackupPreview | null>(null);
  useEffect(() => {
    alive.current = true;
    void backupLastCreated(store).then(value => { if (alive.current) setLast(value); }).catch(cause => { if (alive.current) setError(errorMessage(cause)); });
    return () => { alive.current = false; void releaseBackup(createdRef.current).catch(() => undefined); void releaseBackup(selectedRef.current).catch(() => undefined); };
  }, [store]);
  usePreventRemove(!!busy);
  async function run(label: string, work: () => Promise<void>) {
    if (lock.current) return; lock.current = true; setBusy(label); setError(''); setMessage('');
    try { await work(); } catch (cause) { if (alive.current) setError(errorMessage(cause)); }
    finally { lock.current = false; if (alive.current) setBusy(''); }
  }
  function build() {
    Alert.alert(tr("建立未加密備份"), tr('備份未加密，包含客戶聯絡資料、收件地址、運單號碼、內部備註、預付款流水、訂單成本、收款資料及可能含存取權杖的付款連結。請只儲存到可信位置，不要把完整備份傳給客人。'), [
      { text:tr("取消"),style:'cancel' }, { text:tr("建立備份"),onPress:() => { void run("正在建立及核對備份…",async() => {
        const preview = await createBackup(store); await releaseBackup(createdRef.current); createdRef.current = preview;
        if (alive.current) { setCreated(preview); setLast(preview.createdAt); }
      }); } },
    ]);
  }
  function restore() {
    if (!selected || selected.blockedReason || lock.current) return;
    const impact = impactMessage(selected);
    const warning = tr("還原將取代此裝置現有的店舖及訂單資料，建議先建立備份。常用商品庫亦會取代；舊備份沒有商品時還原為空庫。不合併訂單、不恢復 Pro，保留本機與備份已知的月度建立記錄，用量不回退。");
    Alert.alert(tr("取代此裝置的資料？"),impact ? [impact,warning].join('\n\n') : warning,[
      {text:tr("取消"),style:'cancel'}, {text:impact ? tr('確認刪除或覆寫並還原') : tr("確認還原並取代"),style:'destructive',onPress:() => {
        if (lock.current || selectedRef.current !== selected) return;
        const preview=selectedRef.current; selectedRef.current=null; // Provider owns the restore lease while pages unmount.
        lock.current=true; void restoreData(preview,!!impact);
      }},
    ]);
  }
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}><ScrollView contentContainerStyle={e.content}>
    {last!==undefined && <View style={{gap:6}}>
      <Text style={e.fieldLabel}>{last ? tr`最近本機成功建立：${date(last)}` : tr('此裝置尚未建立備份。')}</Text>
      {last && <Text style={e.caption}>{tr('請在「檔案」確認備份已儲存。')}</Text>}
    </View>}
    <Text style={e.caption}>{tr('備份未加密，含客戶及收款資料。請妥善保管，只還原可信的備份。')}</Text>
    <View style={{gap:10}}><ActionButton title={tr("建立備份")} icon="archive-outline" busy={!!busy && busy.startsWith('正在建立')} disabled={!!busy} onPress={build}/>
      <ActionButton title={tr("從備份還原")} icon="document-outline" secondary disabled={!!busy} onPress={() => { void run("正在只讀檢查備份…",async() => {
        const preview=await chooseBackup(store);
        if (!preview) { setMessage('已取消選擇，現有資料未變更。'); return; }
        await releaseBackup(selectedRef.current); selectedRef.current=preview; if(alive.current)setSelected(preview);
      }); }}/>
    </View>
    {!!busy && <Text accessibilityLiveRegion="polite" style={e.body}>{trMessage(busy)}</Text>}
    {!!error && <ErrorNotice message={trMessage(error)}/>}
    {!!message && <Text accessibilityLiveRegion="polite" style={e.body}>{trMessage(message)}</Text>}
    {!!restoreResult && <Text accessibilityLiveRegion="polite" style={e.body}>{trMessage(restoreResult)}</Text>}
    {created && <View style={{gap:10}}><SectionHeading title={tr("本機備份已就緒")}/><Summary preview={created}/>
      <ActionButton secondary title={tr("儲存到檔案")} icon="share-outline" disabled={!!busy} onPress={() => { void run("正在開啟系統面板…",async() => setMessage(await exportBackup(created))); }}/>
    </View>}
    {selected && <View style={{gap:12}}><View style={e.divider}/><SectionHeading title={tr("還原前確認")}/><Summary preview={selected}/>
      {selected.blockedReason?<ErrorNotice message={trMessage(selected.blockedReason)}/>:<>
      {!!selected.impact?.total && <Text style={e.body}>{impactMessage(selected)}</Text>}
      <Text style={e.body}>{tr`還原將取代此裝置現有的店舖及訂單資料。`}</Text>
      <Text style={e.caption}>{tr('還原不合併資料、不重設額度，也不授予 Pro。缺少已確認的預付款交易，或與本機財務紀錄衝突時，將無法還原。')}</Text>
      <ActionButton title={tr("檢查並確認還原")} danger secondary disabled={!!busy} onPress={restore}/>
      </>}
      <ActionButton title={tr("取消還原")} secondary disabled={!!busy} onPress={() => { void releaseBackup(selectedRef.current).catch(() => undefined); selectedRef.current=null; setSelected(null); setMessage('已取消還原，現有資料未變更。'); }}/></View>}
    <View style={[e.surface,{paddingHorizontal:14}]}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={()=>setExpanded(v=>!v)}
        style={({pressed})=>[e.row,{minHeight:48},pressed&&e.pressed]}>
        <Text style={[e.actionText,{flex:1}]}>{tr('備份與還原說明')}</Text>
        <Ionicons name={expanded?'chevron-up':'chevron-down'} size={17} color={color.muted}/>
      </Pressable>
      {expanded && <View style={{gap:8,paddingBottom:14}}>
        <View style={e.divider}/>
        <Text style={e.caption}>{tr`完整備份包含店舖、訂單、客戶、預付款、成本、常用商品、草稿、物流資料、收款原圖及本機付款通知。`}</Text>
        <Text style={e.caption}>{tr`替換還原，不合併訂單。支援本 App 的 .ordermori.zip 及舊版 .ordermori 備份；目前上限 256 MB、512 個檔案。請保持 App 開啟直到完成。`}</Text>
      </View>}
    </View>
  </ScrollView></SafeAreaView>;
}
function Summary({preview}:{preview:BackupPreview}) {
  useLanguage();
  return <View style={[e.surface,e.inset]}><AmountRow label={tr("備份日期")} value={date(preview.createdAt)}/><View style={e.divider}/>
    <AmountRow label={tr("訂單 / 商品項目")} value={`${preview.summary.orders} / ${preview.summary.items}`}/><AmountRow label={tr("常用商品")} value={tr`${preview.summary.products ?? 0} 件`}/><AmountRow label={tr("實際圖片檔案")} value={tr`${preview.summary.media} 個`}/>
    {preview.business && <>
      <AmountRow label={tr('客戶檔案')} value={String(preview.business.customers)}/>
      <AmountRow label={tr('預付款交易（含抵扣及返還）')} value={String(preview.business.entries)}/>
      <AmountRow label={tr('曾抵扣預付款的訂單')} value={String(preview.business.applications)}/>
      <AmountRow label={tr('批次')} value={String(preview.business.batches)}/>
      <AmountRow label={tr('物流資料')} value={String(preview.business.logistics)}/>
      <AmountRow label={tr('成本紀錄（訂單）')} value={String(preview.business.costs)}/>
    </>}
    <AmountRow label={tr("累計已建立訂單")} value={tr`${preview.summary.createdCount} 張`}/>
    {preview.summary.quotaPeriod && <><AmountRow label={tr('已記錄額度月份')} value={preview.summary.quotaPeriod}/><AmountRow label={tr('該月已建立訂單')} value={`${preview.summary.quotaUsed} / ${FREE_LIMIT}`}/></>}
    <AmountRow label={tr("備份包大小")} value={`${(preview.bytes/1024/1024).toFixed(1)} MB`}/></View>;
}
