import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import type { PaymentLinkRuntime } from './paymentLinkData.ts';

// expo-crypto hashes this exact UTF-8 string as SHA-256, returning lowercase HEX.
export const paymentLinkRuntime: PaymentLinkRuntime = {
  sha256: source => digestStringAsync(CryptoDigestAlgorithm.SHA256, source),
  nonce: randomUUID,
  nowMs: () => performance.now(),
};
