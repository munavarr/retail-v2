import { Stack } from 'expo-router';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import type { ReactElement } from 'react';

import { SaleCartProvider } from '../../src/features/sales/SaleCartProvider';

export default function SalesLayout(): ReactElement {
  const reducedMotion = useReducedMotion();
  return (
    <SaleCartProvider>
      <Stack
        screenOptions={{ animation: reducedMotion ? 'none' : 'fade', animationDuration: 120 }}
      />
    </SaleCartProvider>
  );
}
