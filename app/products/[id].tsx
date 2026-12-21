import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ArrowLeft, History, Package, Pencil, SlidersHorizontal } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getProductById } from '../../src/features/products/products.repository';
import type { Product } from '../../src/features/products/products.types';
import { formatCurrency } from '../../src/utils/currency';

const colors = {
  background: '#FFFFFF',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#15803D',
  success: '#15803D',
  warning: '#B45309',
  error: '#DC2626',
};
const quantity = (value: number) =>
  value.toLocaleString('en-IN', { maximumFractionDigits: 6 });
type State =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; product: Product };

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detail}>
      <Text style={[styles.label, { textAlign: 'left' }]}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

export default function ProductDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId =
    typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : NaN;
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(
    useCallback(() => {
      void attempt;
      let active = true;
      setState(previous => previous.status === 'ready' ? previous : { status: 'loading' });
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        setState({ status: 'missing' });
      } else {
        void getProductById(db, productId)
          .then((product) => {
            if (active)
              setState(
                product ? { status: 'ready', product } : { status: 'missing' },
              );
          })
          .catch(() => {
            if (active) setState({ status: 'error' });
          });
      }
      return () => {
        active = false;
      };
    }, [db, productId, attempt]),
  );
  const product = state.status === 'ready' ? state.product : null;
  const secondary =
    product?.secondary_unit_name &&
    product.secondary_unit_symbol &&
    product.conversion_rate != null &&
    product.conversion_rate > 0;
  const stockColor =
    !product || !product.track_inventory
      ? colors.muted
      : product.stock_quantity === 0
        ? colors.error
        : product.stock_quantity <= product.reorder_level
          ? colors.warning
          : colors.success;
  const stockStatus =
    !product || !product.track_inventory
      ? 'Not tracked'
      : product.stock_quantity === 0
        ? 'Out of stock'
        : product.stock_quantity <= product.reorder_level
          ? 'Low stock'
          : 'In stock';
  return (
    <SafeAreaView style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.68 }]}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace('/products')
          }
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Product details
        </Text>
        {product && <Pressable accessibilityRole="button" accessibilityLabel="Edit product" style={({ pressed }) => [styles.action, pressed && { opacity: 0.68 }]} onPress={() => router.push(`/products/edit?id=${product.id}`)}><Pencil size={20} color={colors.text} /></Pressable>}
      </View>
      {product ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.identity}>
            <View style={styles.icon} accessible={false}>
              <Package size={30} color={colors.muted} />
            </View>
            <View style={styles.identityText}>
              <Text style={styles.name}>{product.name}</Text>
              <Text style={styles.label}>
                {product.category_name ?? 'Uncategorized'}
              </Text>
              <Text
                style={{
                  color: product.is_active ? colors.success : colors.muted,
                }}
              >
                {product.is_active ? 'Active' : 'Archived'}
              </Text>
            </View>
          </View>
          <View style={styles.stock}>
            <View style={styles.stockHeader}>
              <Text style={styles.stockTitle}>Available stock</Text>
              <Package size={18} color={colors.muted} strokeWidth={1.7} />
            </View>
            <View style={styles.stockQuantityRow}>
              <View style={styles.stockAmount}>
                <Text style={[styles.stockValue, { color: stockColor }]}>
                  {product.track_inventory ? quantity(product.stock_quantity) : '—'}
                </Text>
                <Text style={styles.stockUnit}>
                  {product.track_inventory ? product.unit_symbol : 'Inventory not tracked'}
                </Text>
              </View>
              <View style={styles.stockStatusWrap}>
                <View style={[styles.stockDot, { backgroundColor: stockColor }]} />
                <Text style={[styles.stockStatus, { color: stockColor }]}>{stockStatus}</Text>
              </View>
            </View>
          </View>
          {product.is_active && product.track_inventory && (
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.adjustButton, pressed && { opacity: 0.68 }]} onPress={() => router.push(`/inventory/adjustment?productId=${product.id}`)}>
              <SlidersHorizontal size={18} color={colors.background} />
              <Text style={styles.adjustButtonText}>Adjust stock</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" style={({ pressed }) => [styles.historyButton, pressed && { opacity: 0.68 }]} onPress={() => router.push(`/inventory/history?productId=${product.id}`)}>
            <History size={18} color={colors.text} />
            <Text style={styles.historyButtonText}>Stock history</Text>
          </Pressable>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Pricing
            </Text>
            <Detail
              label="Purchase price"
              value={`${formatCurrency(product.purchase_price)}/${product.unit_symbol}`}
            />
            <Detail
              label="Primary selling price"
              value={`${formatCurrency(product.selling_price)}/${product.unit_symbol}`}
            />
            {!!secondary && product.secondary_selling_price != null && (
              <Detail
                label="Secondary selling price"
                value={`${formatCurrency(product.secondary_selling_price)}/${product.secondary_unit_symbol}`}
              />
            )}
          </View>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Units
            </Text>
            <Detail
              label="Primary unit"
              value={`${product.unit_name} (${product.unit_symbol})`}
            />
            {!!secondary && (
              <>
                <Detail
                  label="Secondary unit"
                  value={product.secondary_unit_name!}
                />
                <Detail
                  label="Conversion"
                  value={`1 ${product.secondary_unit_symbol} = ${quantity(product.conversion_rate!)} ${product.unit_symbol}`}
                />
              </>
            )}
          </View>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Inventory
            </Text>
            <Detail
              label="Track inventory"
              value={product.track_inventory ? 'Enabled' : 'Disabled'}
            />
            {!!product.track_inventory && (
              <Detail
                label="Low-stock threshold"
                value={`${quantity(product.reorder_level)} ${product.unit_symbol}`}
              />
            )}
          </View>
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Product identification
            </Text>
            <Detail label="SKU" value={product.sku || 'Not set'} />
            <Detail label="Barcode" value={product.barcode || 'Not set'} />
          </View>
        </ScrollView>
      ) : (
        <View style={styles.center} accessibilityLiveRegion="polite">
          {state.status === 'loading' ? (
            <>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.label}>Loading product…</Text>
            </>
          ) : (
            <>
              <Text style={styles.sectionTitle}>
                {state.status === 'missing'
                  ? 'Product not found'
                  : 'Unable to load product'}
              </Text>
              {state.status === 'error' && (
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.action, pressed && { opacity: 0.68 }]}
                  onPress={() => setAttempt((n) => n + 1)}
                >
                  <Text style={styles.retry}>Try again</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: appColors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  action: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, fontSize: 18, fontWeight: '600', color: colors.text },
  content: { padding: 16, paddingBottom: 32, gap: 20, width: '100%', maxWidth: 640, alignSelf: 'center' },
  identity: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  identityText: { alignItems: 'center', gap: 6, width: '100%' },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
  stock: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  stockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stockTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.text },
  stockQuantityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stockAmount: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  adjustButton: { backgroundColor: colors.primary, borderRadius: 16, minHeight: 48, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  adjustButtonText: { color: colors.background, fontWeight: '600' },
  historyButton: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  historyButtonText: { color: colors.text, fontWeight: '500' },
  stockValue: {
    flexShrink: 1,
    fontSize: 24,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  stockUnit: { flexShrink: 1, fontSize: 13, color: colors.muted },
  stockStatusWrap: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  stockDot: { width: 7, height: 7, borderRadius: 4 },
  stockStatus: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  section: {
    gap: 12,
    paddingBottom: 16,
  },
  sectionTitle: { fontSize: 17, fontWeight: '600', fontStyle: 'italic', color: colors.text },
  detail: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  label: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  value: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    textAlign: 'right',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  retry: { color: colors.primary, fontWeight: '600' },
});
