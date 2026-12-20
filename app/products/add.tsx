import { useEffect, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Text, View } from 'react-native';

import { ProductForm } from '../../src/features/products/components/ProductForm';
import {
  createProduct,
  getCategories,
  getUnits,
} from '../../src/features/products/products.repository';

import type { Category, Unit } from '../../src/features/products/products.types';
import type { ProductFormValues, SelectOption } from '../../src/features/products/product-form.types';
import { toPaise } from '../../src/utils/currency';

function toOptions(items: Category[] | Unit[]): SelectOption[] {
  return items.map((item) => ({
    label: 'symbol' in item ? `${item.name} (${item.symbol})` : item.name,
    value: String(item.id),
  }));
}

export default function AddProductScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [categories, setCategories] = useState<SelectOption[]>([]);
  const [units, setUnits] = useState<SelectOption[]>([]);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    void Promise.all([getCategories(db), getUnits(db)]).then(([loadedCategories, loadedUnits]) => {
      setCategories(toOptions(loadedCategories));
      setUnits(toOptions(loadedUnits));
    }).catch(() => setLoadError(true));
  }, [db]);

  async function handleSubmit(values: ProductFormValues): Promise<void> {
    await createProduct(db, {
      name: values.name,
      sku: values.sku,
      barcode: values.barcode,
      categoryId: values.categoryId ? Number(values.categoryId) : null,
      unitId: Number(values.primaryUnitId),
      purchasePrice: toPaise(values.purchasePrice || '0'),
      sellingPrice: toPaise(values.sellingPrice),
      secondaryUnitId: values.secondaryUnitId ? Number(values.secondaryUnitId) : null,
      conversionRate: values.conversionRate ? Number(values.conversionRate) : null,
      secondarySellingPrice: values.secondarySellingPrice !== '' ? toPaise(values.secondarySellingPrice) : null,
      trackInventory: values.trackInventory,
      reorderLevel: values.minimumStock ? Number(values.minimumStock) : 0,
      openingStock: values.trackInventory ? Number(values.openingStock || 0) : 0,
    });

    router.replace('/products');
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      {loadError && <View><Text>Unable to load categories and units.</Text></View>}
      <ProductForm
        mode="add"
        categories={categories}
        brands={[]}
        units={units}
        suppliers={[]}
        onSubmit={handleSubmit}
        onCancel={() => router.back()}
      />
    </>
  );
}
