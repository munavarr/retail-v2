import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ActivityIndicator, Text, View } from 'react-native';

import { ProductForm } from '../../src/features/products/components/ProductForm';
import {
  getCategories,
  getProductById,
  getUnits,
  productHasTransactions,
  updateProduct,
} from '../../src/features/products/products.repository';
import type { Category, Product, Unit } from '../../src/features/products/products.types';
import type { ProductFormValues, SelectOption } from '../../src/features/products/product-form.types';
import { toPaise } from '../../src/utils/currency';

const toOptions = (items: (Category | Unit)[]): SelectOption[] => items.map((item) => ({
  label: 'symbol' in item ? `${item.name} (${item.symbol})` : item.name,
  value: String(item.id),
}));

function initialValues(product: Product): ProductFormValues {
  return {
    name: product.name, imageUri: null, description: '', categoryId: product.category_id ? String(product.category_id) : '', brandId: '',
    sku: product.sku ?? '', barcode: product.barcode ?? '', hsnCode: '',
    primaryUnitId: String(product.unit_id), secondaryUnitId: product.secondary_unit_id ? String(product.secondary_unit_id) : '',
    conversionRate: product.conversion_rate != null ? String(product.conversion_rate) : '',
    purchasePrice: (product.purchase_price / 100).toFixed(2), sellingPrice: (product.selling_price / 100).toFixed(2),
    secondarySellingPrice: product.secondary_selling_price != null ? (product.secondary_selling_price / 100).toFixed(2) : '',
    mrp: '', wholesalePrice: '', discount: '', trackInventory: Boolean(product.track_inventory), openingStock: '0',
    minimumStock: product.track_inventory ? String(product.reorder_level) : '', maximumStock: '', stockLocation: '',
    taxPreference: 'none', taxRate: '', taxInclusive: false, supplierId: '', supplierProductCode: '',
    trackBatch: false, trackExpiry: false, trackSerial: false, variantsEnabled: false, variantAttribute: '', variantValues: '',
    status: product.is_active ? 'active' : 'inactive', availableForSale: true, availableForPurchase: true, allowDiscount: true, allowPriceOverride: false,
  };
}

export default function EditProductScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : NaN;
  const invalidId = !Number.isSafeInteger(productId) || productId <= 0;
  const [state, setState] = useState<{ product: Product; categories: SelectOption[]; units: SelectOption[]; hasTransactions: boolean } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (invalidId) return;
    void Promise.all([getProductById(db, productId), getCategories(db), getUnits(db), productHasTransactions(db, productId)])
      .then(([product, categories, units, hasTransactions]) => {
        if (!product) { setError('Product not found.'); return; }
        setState({ product, categories: toOptions(categories), units: toOptions(units), hasTransactions });
      }).catch(() => setError('Unable to load product.'));
  }, [db, invalidId, productId]);

  async function save(values: ProductFormValues) {
    await updateProduct(db, productId, {
      name: values.name, sku: values.sku, barcode: values.barcode, categoryId: values.categoryId ? Number(values.categoryId) : null,
      unitId: Number(values.primaryUnitId), purchasePrice: toPaise(values.purchasePrice), sellingPrice: toPaise(values.sellingPrice),
      secondaryUnitId: values.secondaryUnitId ? Number(values.secondaryUnitId) : null,
      conversionRate: values.secondaryUnitId ? Number(values.conversionRate) : null,
      secondarySellingPrice: values.secondaryUnitId && values.secondarySellingPrice !== '' ? toPaise(values.secondarySellingPrice) : null,
      trackInventory: values.trackInventory, reorderLevel: values.trackInventory && values.minimumStock ? Number(values.minimumStock) : 0,
    });
    router.replace(`/products/${productId}`);
  }

  if (invalidId || error) return <View><Stack.Screen options={{ headerShown: false }} /><Text>{error || 'Product not found.'}</Text></View>;
  if (!state) return <View><Stack.Screen options={{ headerShown: false }} /><ActivityIndicator /></View>;
  return <><Stack.Screen options={{ headerShown: false, gestureEnabled: false }} /><ProductForm mode="edit" initialValues={initialValues(state.product)} categories={state.categories} brands={[]} units={state.units} suppliers={[]} currentStock={`${state.product.stock_quantity} ${state.product.unit_symbol}`} hasTransactions={state.hasTransactions} onSubmit={save} onCancel={() => router.back()} /></>;
}
