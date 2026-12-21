import { Stack } from 'expo-router';
import type { ReactElement } from 'react';

import { SaleCartProvider } from '../../src/features/sales/SaleCartProvider';

export default function SalesLayout(): ReactElement {
  return (
    <SaleCartProvider>
      <Stack
        screenOptions={{ animation: 'none' }}
      />
    </SaleCartProvider>
  );
}
