import { AppState, Platform } from 'react-native';
import { tr } from '../i18n';
import { DomainError } from '../domain/model';
import { waitForPermissionForeground } from '../domain/permissionForeground';
import { inspectNoticePng } from './noticeFiles';
import type { NoticePreviewImage } from '../domain/noticePreviewState';

// Only hand off a validated temporary capture. Never register it as a payment notice.
export async function exportConfirmation(kind:'share'|'photo',image:NoticePreviewImage,
  authorize:()=>Promise<void>,mounted:()=>boolean) {
  if(Platform.OS!=='ios') throw new DomainError('notice_export_platform','目前只開放 iOS 圖片分享與相簿儲存。');
  async function check(){
    const size=await inspectNoticePng(image.uri);
    if(!image.sha256 || size.sha256!==image.sha256 || size.width!==image.width || size.height!==image.height) throw new DomainError('png','找不到完整 PNG 檔案，請重新產生。');
    await authorize();
    if(!mounted() || AppState.currentState!=='active') throw new DomainError('stale_task','請返回此頁後再匯出圖片。');
  }
  if(kind==='share'){
    const share=await import('expo-sharing');
    if(!await share.isAvailableAsync()) throw new DomainError('notice_share_unavailable','此裝置目前無法開啟系統分享面板，請稍後重試。');
    await check();
    await share.shareAsync(image.uri,{mimeType:'image/png',UTI:'public.png',dialogTitle:tr('訂單通知')});
    return;
  }
  const photos=await import('expo-media-library');
  let permission=await photos.getPermissionsAsync(true,['photo']);
  if(!permission.granted && permission.canAskAgain && mounted()){
    permission=await photos.requestPermissionsAsync(true,['photo']);
    if(permission.granted) await waitForPermissionForeground({
      current:()=>AppState.currentState??null,
      subscribe:listener=>{
        const sub=AppState.addEventListener('change',listener);
        return ()=>sub.remove();
      },
    },mounted);
  }
  if(!permission.granted) throw new DomainError('notice_photos_permission','未獲允許新增相片。請到系統設定允許 OrderMori 儲存圖片，再重試。');
  await check();
  await photos.Asset.create(image.uri);
}
