import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ArrowLeft } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  getStockMovements,
  getStockQuantity,
} from '../../src/features/inventory/inventory.repository';
import type { StockMovement } from '../../src/features/inventory/inventory.types';
import { getProductById } from '../../src/features/products/products.repository';
import type { Product } from '../../src/features/products/products.types';
import { colors } from '../../src/features/dashboard/dashboard.styles';

const C = {
  bg: colors.surface,
  text: colors.text,
  muted: colors.secondary,
  border: colors.border,
  primary: colors.primary,
  success: colors.success,
  error: colors.danger,
};
const fmt = (n: number) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: 6 });
const dateKey = (value: string) => {
  const d = new Date(value);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const dateLabel = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: 'full' });
const timeLabel = (value: string) =>
  new Date(value).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
const title = (type: StockMovement['type']) =>
  ({
    opening: 'Opening stock',
    purchase: 'Purchase',
    sale: 'Sale',
    sale_return: 'Sales return',
    purchase_return: 'Purchase return',
    adjustment: 'Stock adjustment',
  })[type];
const reference = (movement: StockMovement) =>
  movement.type === 'adjustment' ? null : movement.reason;

export default function StockHistoryScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { productId: rawId } = useLocalSearchParams<{ productId?: string }>();
  const productId = Number(rawId);
  const [product, setProduct] = useState<Product | null>(null);
  const [stock, setStock] = useState(0);
  const [items, setItems] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingMore = useRef(false);
  const loadingRef = useRef(true);
  const refreshingRef = useRef(false);
  const generation = useRef(0);
  const itemsRef = useRef<StockMovement[]>([]);
  const hasMoreRef = useRef(true);
  const productRef = useRef<Product | null>(null);
  const PAGE = 30;
  const load = useCallback(
    async (reset: boolean) => {
      if (!Number.isSafeInteger(productId) || productId <= 0) {
        setLoading(false);
        setError('Invalid product.');
        return;
      }
      if (
        !reset &&
        (loadingMore.current ||
          loadingRef.current ||
          refreshingRef.current ||
          !hasMoreRef.current)
      )
        return;
      if (!reset) loadingMore.current = true;
      const token = ++generation.current;
      if (reset) {
        refreshingRef.current = true;
        setRefreshing(true);
      } else {
        loadingRef.current = true;
        setLoading(true);
      }
      try {
        const [p, s, movements] = await Promise.all([
          reset || !productRef.current
            ? getProductById(db, productId)
            : Promise.resolve(productRef.current),
          getStockQuantity(db, productId),
          getStockMovements(
            db,
            productId,
            PAGE,
            reset ? 0 : itemsRef.current.length,
          ),
        ]);
        if (token !== generation.current) return;
        if (!p) throw new Error('Product not found.');
        productRef.current = p;
        setProduct(p);
        setStock(s);
        const next = reset ? movements : [...itemsRef.current, ...movements];
        itemsRef.current = next;
        setItems(next);
        hasMoreRef.current = movements.length === PAGE;
        setError(null);
      } catch {
        if (token === generation.current)
          setError('Unable to load stock history.');
      } finally {
        if (token === generation.current) {
          setLoading(false);
          setRefreshing(false);
          loadingRef.current = false;
          refreshingRef.current = false;
          loadingMore.current = false;
        }
      }
    },
    [db, productId],
  );
  useEffect(() => {
    itemsRef.current = [];
    productRef.current = null;
    hasMoreRef.current = true;
    void Promise.resolve().then(() => {
      setProduct(null);
      setItems([]);
      void load(true);
    });
    return () => {
      generation.current += 1;
      loadingMore.current = false;
    };
  }, [load]);
  const groups = useMemo(() => {
    const result: { key: string; label: string; data: StockMovement[] }[] = [];
    for (const movement of items) {
      const key = dateKey(movement.created_at);
      let group = result.find((g) => g.key === key);
      if (!group) {
        group = { key, label: dateLabel(movement.created_at), data: [] };
        result.push(group);
      }
      group.data.push(movement);
    }
    return result;
  }, [items]);
  const rows = groups.flatMap((group) => [
    { kind: 'header' as const, key: `h-${group.key}`, label: group.label },
    ...group.data.map((movement) => ({
      kind: 'movement' as const,
      key: String(movement.id),
      movement,
    })),
  ]);
  return (
    <SafeAreaView style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.header}>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
        >
          <ArrowLeft size={22} color={C.text} />
        </Pressable>
        <Text accessibilityRole="header" style={s.title}>
          Stock history
        </Text>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
          />
        }
        onEndReached={() => void load(false)}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          product ? (
            <View style={s.summary}>
              <Text style={s.name}>{product.name}</Text>
              <Text style={s.muted}>
                Current stock: {fmt(stock)} {product.unit_symbol}
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) =>
          item.kind === 'header' ? (
            <Text style={s.date}>{item.label}</Text>
          ) : (
            <View style={s.movement}>
              <View style={s.movementTop}>
                <Text style={s.movementTitle}>{title(item.movement.type)}</Text>
                <Text
                  style={[
                    s.quantity,
                    {
                      color: item.movement.quantity >= 0 ? C.success : C.error,
                    },
                  ]}
                >
                  {item.movement.quantity >= 0 ? '+' : ''}
                  {fmt(item.movement.quantity)} {product?.unit_symbol}
                </Text>
              </View>
              <Text style={s.muted}>
                {timeLabel(item.movement.created_at)}
                {item.movement.type === 'adjustment' && item.movement.reason
                  ? ` · Reason: ${item.movement.reason}`
                  : ''}
              </Text>
              {reference(item.movement) && (
                <Text style={s.muted}>
                  Reference: {reference(item.movement)}
                </Text>
              )}
              {item.movement.notes && (
                <Text style={s.notes}>{item.movement.notes}</Text>
              )}
            </View>
          )
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={C.primary} />
          ) : error ? (
            <View style={s.empty}>
              <Text style={s.error}>{error}</Text>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} onPress={() => void load(true)}>
                <Text style={s.retry}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={s.empty}>No stock movements yet</Text>
          )
        }
        ListFooterComponent={
          error && items.length > 0 ? (
            <View style={s.footerError}>
              <Text style={s.error}>{error}</Text>
              <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} onPress={() => void load(false)}>
                <Text style={s.retry}>Try again</Text>
              </Pressable>
            </View>
          ) : loading && items.length > 0 ? (
            <ActivityIndicator color={C.primary} />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: appColors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  title: { fontSize: 20, fontWeight: '700', color: C.text },
  content: { padding: 16, gap: 10 },
  summary: { paddingBottom: 8 },
  name: { fontSize: 22, fontWeight: '700', color: C.text },
  muted: { color: C.muted },
  date: { marginTop: 12, marginBottom: 2, color: C.text, fontWeight: '700' },
  movement: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    paddingVertical: 12,
    gap: 4,
  },
  movementTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  movementTitle: { color: C.text, fontWeight: '700' },
  quantity: { fontWeight: '700' },
  notes: { color: C.text },
  empty: { paddingTop: 60, alignItems: 'center', color: C.muted },
  error: { color: C.error, textAlign: 'center' },
  retry: { color: C.primary, fontWeight: '700', marginTop: 10 },
  footerError: { alignItems: 'center', paddingVertical: 16, gap: 4 },
});
