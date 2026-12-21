import { Stack } from 'expo-router';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import type { ReactElement } from 'react';
import { PurchaseCartProvider } from '../../src/features/purchases/PurchaseCartProvider';
export default function PurchasesLayout(): ReactElement {
  const reducedMotion = useReducedMotion();
  return (
    <PurchaseCartProvider>
      <Stack
        screenOptions={{ animation: reducedMotion ? 'none' : 'fade', animationDuration: 120 }}
      />
    </PurchaseCartProvider>
  );
}
