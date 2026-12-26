import { useLocalSearchParams } from 'expo-router';
import { OrderEditor } from '../../src/ui/OrderEditor';

export default function NewOrderScreen() {
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  return <OrderEditor key={draftId} draftId={draftId ?? null} />;
}
