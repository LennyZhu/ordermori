import { useState } from 'react';
import { Text, View } from 'react-native';
import { tr } from '../i18n';
import { useLanguage } from '../i18n/react';
import type { PaymentLinkSnapshotV2 } from '../domain/paymentLink';
import { validatePaymentUrl } from '../domain/paymentLinkUrl';
import { TextAction, e } from './editorial';
import { color } from './theme';

export function PaymentLinkDetails({ payment }: { payment: PaymentLinkSnapshotV2 }) {
  useLanguage();
  const [expanded, setExpanded] = useState(false);
  let host = '';
  try { if (payment.paymentUrl) host = validatePaymentUrl(payment.paymentUrl).displayHost; } catch { /* Safe generic state, never echo errors containing input. */ }
  return <View style={[e.surface, e.inset]}>
    <Text style={e.fieldLabel}>{tr('付款連結')}</Text><Text style={e.body}>{payment.serviceName}</Text>
    {!!payment.accountName && <Text style={e.body}>{payment.accountName}</Text>}
    {!!host && <><Text style={e.caption}>{tr('付款網域')}</Text><Text style={e.body}>{host}</Text></>}
    <Text style={[e.caption, payment.confirmed && { color: color.green }]}>{payment.confirmed ? tr('本單已確認') : tr('尚未確認本單付款資料')}</Text>
    {!!payment.paymentUrl && <TextAction title={expanded ? tr('隱藏完整連結') : tr('查看完整連結')} onPress={() => setExpanded(value => !value)} />}
    {expanded && <><Text style={e.caption}>{tr('完整連結可能包含訂單識別碼及存取憑據，請留意旁人及螢幕截圖。')}</Text><Text style={e.body}>{payment.paymentUrl}</Text></>}
    <Text style={e.caption}>{tr('保留儲存當時的資料；店舖設定不會回寫此訂單。')}</Text>
  </View>;
}
