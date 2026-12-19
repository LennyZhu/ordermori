import { SafeAreaView } from 'react-native-safe-area-context';
import { CustomerDirectory } from '../../src/ui/Customers';
import { s } from '../../src/ui/common';

export default function CustomersScreen() {
  return <SafeAreaView edges={['left','right','bottom']} style={s.page}><CustomerDirectory/></SafeAreaView>;
}
