import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import { Stack } from 'expo-router';
import type { ReactElement } from 'react';

import { SaleCartProvider } from '../../src/features/sales/SaleCartProvider';

export default function SalesLayout(): ReactElement {
  const reducedMotion = useReducedMotion();
  return (
    <SaleCartProvider>
      <Stack
        screenOptions={{ animation: reducedMotion ? 'none' : 'default' }}
      />
    </SaleCartProvider>
  );
}
