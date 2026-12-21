import { Stack } from 'expo-router';
import type { ReactElement } from 'react';
import { PurchaseCartProvider } from '../../src/features/purchases/PurchaseCartProvider';
export default function PurchasesLayout(): ReactElement {
  return (
    <PurchaseCartProvider>
      <Stack
        screenOptions={{ animation: 'none' }}
      />
    </PurchaseCartProvider>
  );
}
