import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ChevronRight,
  Plus,
  Receipt,
  Search,
  Wallet,
  X,
} from 'lucide-react-native';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { getSalesHistory } from '../../src/features/sales/sales.repository';
import type {
  PaymentMethod,
  SaleHistory,
  SalePaymentStatus,
} from '../../src/features/sales/sales.types';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import { formatCurrency } from '../../src/utils/currency';

const C = {
  background: '#FFF',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#2563EB',
  soft: '#EFF6FF',
  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',
} as const;
const PAGE_SIZE = 20;
const METHODS: readonly { label: string; value: PaymentMethod | undefined }[] =
  [
    { label: 'All', value: undefined },
    { label: 'Cash', value: 'cash' },
    { label: 'UPI', value: 'upi' },
    { label: 'Card', value: 'card' },
    { label: 'Bank', value: 'bank_transfer' },
    { label: 'Other', value: 'other' },
  ];
const STATUSES: readonly {
  label: string;
  value: SalePaymentStatus | undefined;
}[] = [
  { label: 'All statuses', value: undefined },
  { label: 'Paid', value: 'paid' },
  { label: 'Partially paid', value: 'partially_paid' },
  { label: 'Unpaid', value: 'unpaid' },
];
type Item =
  | { type: 'heading'; id: string; date: string }
  | { type: 'sale'; id: string; sale: SaleHistory };
function dateKey(value: string) {
  const d = new Date(value.replace(' ', 'T'));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function dateHeading(value: string) {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.getTime() === today.getTime()) return 'Today';
  if (date.getTime() === yesterday.getTime()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
function time(value: string) {
  return new Date(value.replace(' ', 'T')).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
  });
}
function method(value: PaymentMethod | null) {
  return value
    ? value === 'bank_transfer'
      ? 'Bank transfer'
      : value.toUpperCase()
    : 'No payment';
}
function status(value: SalePaymentStatus) {
  return value === 'partially_paid'
    ? 'Partially paid'
    : value === 'paid'
      ? 'Paid'
      : 'Unpaid';
}

const SaleRow = memo(function SaleRow({
  sale,
  onPress,
}: {
  sale: SaleHistory;
  onPress: (id: number) => void;
}) {
  const customer = sale.customerName?.trim() || 'Walk-in customer';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sale.invoiceNumber}, ${customer}, ${formatCurrency(sale.totalAmount)}`}
      onPress={() => onPress(sale.id)}
      style={({ pressed }) => [styles.saleRow, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <Receipt size={19} color={C.primary} />
      </View>
      <View style={styles.saleContent}>
        <View style={styles.top}>
          <Text style={styles.invoice}>{sale.invoiceNumber}</Text>
          <Text style={styles.amount}>{formatCurrency(sale.totalAmount)}</Text>
        </View>
        <Text style={styles.customer} numberOfLines={1}>
          {customer}
        </Text>
        <View style={styles.meta}>
          <Text style={styles.metaText}>{time(sale.saleDate)}</Text>
          <Text style={styles.metaText}>{method(sale.paymentMethod)}</Text>
          <Text style={styles.metaText}>{status(sale.paymentStatus)}</Text>
        </View>
        {sale.outstandingAmount > 0 && (
          <Text style={styles.outstanding}>
            Outstanding {formatCurrency(sale.outstandingAmount)}
          </Text>
        )}
      </View>
      <ChevronRight size={18} color={C.muted} />
    </Pressable>
  );
});
function Separator({ leadingItem }: { leadingItem?: Item }) {
  return leadingItem?.type === 'sale' ? (
    <View style={styles.separator} />
  ) : null;
}

export default function SalesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({
    search: '',
    fromDate: '',
    toDate: '',
  });
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>();
  const [paymentStatus, setPaymentStatus] = useState<SalePaymentStatus>();
  const [sales, setSales] = useState<SaleHistory[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const loadingMoreRef = useRef(false);
  const resetting = useRef(false);
  const loadedFilters = useRef('');
  const filterKey = JSON.stringify([filters, paymentMethod, paymentStatus]);
  const filtersPending =
    search.trim() !== filters.search ||
    fromDate !== filters.fromDate ||
    toDate !== filters.toDate;
  useEffect(() => {
    const timer = setTimeout(
      () => setFilters({ search: search.trim(), fromDate, toDate }),
      200,
    );
    return () => clearTimeout(timer);
  }, [search, fromDate, toDate]);
  useEffect(() => {
    request.current += 1;
    loadedFilters.current = '';
  }, [filterKey]);
  const load = useCallback(
    async (nextPage = 0, refresh = false) => {
      if (
        nextPage > 0 &&
        (loadingMoreRef.current ||
          resetting.current ||
          loadedFilters.current !== filterKey)
      )
        return false;
      const token = ++request.current;
      if (nextPage > 0) {
        loadingMoreRef.current = true;
        setLoadingMore(true);
      } else {
        resetting.current = true;
        setLoading(true);
        if (refresh) setRefreshing(true);
      }
      setError(null);
      try {
        const result = await getSalesHistory(
          db,
          {
            search: filters.search,
            fromDate: filters.fromDate || undefined,
            toDate: filters.toDate || undefined,
            paymentMethod,
            paymentStatus,
          },
          nextPage,
          PAGE_SIZE,
        );
        if (token !== request.current) return false;
        setSales((current) =>
          nextPage === 0
            ? result.sales
            : [
                ...current,
                ...result.sales.filter(
                  (item) =>
                    !current.some((existing) => existing.id === item.id),
                ),
              ],
        );
        loadedFilters.current = filterKey;
        setPage(nextPage);
        setHasMore(result.hasMore);
        return true;
      } catch (cause) {
        if (token === request.current)
          setError(
            cause instanceof Error ? cause.message : 'Unable to load sales.',
          );
        return false;
      } finally {
        if (token === request.current) {
          loadingMoreRef.current = false;
          resetting.current = false;
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [db, filterKey, filters, paymentMethod, paymentStatus],
  );
  useFocusEffect(
    useCallback(
      () => () => {
        request.current += 1;
        loadingMoreRef.current = false;
        resetting.current = false;
        setLoadingMore(false);
        setRefreshing(false);
      },
      [],
    ),
  );
  const refresh = useDatabaseFocusRefresh(
    db,
    useCallback(() => load(0, true), [load]),
  );
  const reload = () => void refresh();
  const loadNext = () => {
    if (
      hasMore &&
      !loading &&
      !refreshing &&
      !error &&
      !filtersPending &&
      !loadingMoreRef.current
    )
      void load(page + 1);
  };
  const items = useMemo<Item[]>(() => {
    const groups = new Map<string, SaleHistory[]>();
    for (const sale of sales) {
      const key = dateKey(sale.saleDate);
      groups.set(key, [...(groups.get(key) || []), sale]);
    }
    return Array.from(groups.entries()).flatMap(([date, group]) => [
      { type: 'heading' as const, id: `heading-${date}`, date },
      ...group.map((sale) => ({
        type: 'sale' as const,
        id: String(sale.id),
        sale,
      })),
    ]);
  }, [sales]);
  const open = useCallback(
    (id: number) =>
      router.push({ pathname: '/sales/[id]', params: { id: String(id) } }),
    [router],
  );
  const render = useCallback(
    ({ item }: { item: Item }) =>
      item.type === 'heading' ? (
        <Text style={styles.heading}>{dateHeading(item.date)}</Text>
      ) : (
        <SaleRow sale={item.sale} onPress={open} />
      ),
    [open],
  );
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={reload}
            tintColor={C.primary}
          />
        }
        onEndReached={loadNext}
        onEndReachedThreshold={0.35}
        renderItem={render}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>
                Sales
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New sale"
                onPress={() => router.push('/sales/create')}
                style={styles.primary}
              >
                <Plus size={18} color={C.background} />
                <Text style={styles.primaryText}>New Sale</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Outstanding Payments"
              onPress={() => router.push('/sales/outstanding')}
              style={({ pressed }) => [
                styles.outstandingButton,
                pressed && styles.pressed,
              ]}
            >
              <Wallet size={18} color={C.primary} />
              <Text style={styles.outstandingButtonText}>
                Outstanding Payments
              </Text>
            </Pressable>
            <View style={styles.search}>
              <Search size={19} color={C.muted} />
              <TextInput
                accessibilityLabel="Search sales"
                placeholder="Search invoice or customer"
                placeholderTextColor={C.muted}
                value={search}
                onChangeText={setSearch}
                style={styles.searchInput}
              />
              {search.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearch('')}
                  style={styles.clear}
                >
                  <X size={17} color={C.muted} />
                </Pressable>
              )}
            </View>
            <View style={styles.dateRow}>
              <TextInput
                accessibilityLabel="From date"
                placeholder="From YYYY-MM-DD"
                placeholderTextColor={C.muted}
                value={fromDate}
                onChangeText={setFromDate}
                style={styles.dateInput}
              />
              <TextInput
                accessibilityLabel="To date"
                placeholder="To YYYY-MM-DD"
                placeholderTextColor={C.muted}
                value={toDate}
                onChangeText={setToDate}
                style={styles.dateInput}
              />
            </View>
            <FlatList
              horizontal
              data={METHODS}
              keyExtractor={(item) => item.label}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: paymentMethod === item.value,
                  }}
                  onPress={() => setPaymentMethod(item.value)}
                  style={[
                    styles.filter,
                    paymentMethod === item.value && styles.selected,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      paymentMethod === item.value && styles.selectedText,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
            <FlatList
              horizontal
              data={STATUSES}
              keyExtractor={(item) => item.label}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filters}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: paymentStatus === item.value,
                  }}
                  onPress={() => setPaymentStatus(item.value)}
                  style={[
                    styles.filter,
                    paymentStatus === item.value && styles.selected,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterText,
                      paymentStatus === item.value && styles.selectedText,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        }
        ListFooterComponent={
          loadingMore ? (
            <Text style={styles.footer}>Loading more…</Text>
          ) : error && sales.length > 0 ? (
            <Pressable onPress={reload} style={styles.retry}>
              <Text style={styles.error}>{error}</Text>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          loading ? (
            <Text style={styles.state}>Loading sales…</Text>
          ) : error ? (
            <View style={styles.state}>
              <Text style={styles.error}>{error}</Text>
              <Pressable onPress={reload}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.state}>
              <Receipt size={25} color={C.muted} />
              <Text style={styles.emptyTitle}>No sales found</Text>
              <Text style={styles.emptyDescription}>
                Try a different search or filter.
              </Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  headerContent: { gap: 14, paddingBottom: 8 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
  },
  title: { color: C.text, fontSize: 26, fontWeight: '700' },
  primary: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: C.primary,
  },
  primaryText: { color: C.background, fontSize: 14, fontWeight: '600' },
  outstandingButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    backgroundColor: C.surface,
  },
  outstandingButtonText: { color: C.primary, fontSize: 14, fontWeight: '600' },
  search: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    backgroundColor: C.surface,
  },
  searchInput: { flex: 1, minHeight: 44, color: C.text, fontSize: 14 },
  clear: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRow: { flexDirection: 'row', gap: 8 },
  dateInput: {
    flex: 1,
    minHeight: 42,
    color: C.text,
    fontSize: 12,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 8,
    backgroundColor: C.surface,
  },
  filters: { gap: 8 },
  filter: {
    minHeight: 38,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 19,
  },
  selected: { borderColor: C.primary, backgroundColor: C.soft },
  filterText: { color: C.muted, fontSize: 13 },
  selectedText: { color: C.primary, fontWeight: '600' },
  heading: {
    color: C.text,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 8,
  },
  saleRow: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 11,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.soft,
  },
  saleContent: { flex: 1, minWidth: 0, gap: 4 },
  top: { flexDirection: 'row', justifyContent: 'space-between' },
  invoice: { color: C.text, fontSize: 14, fontWeight: '600' },
  amount: { color: C.text, fontSize: 14, fontWeight: '700' },
  customer: { color: C.muted, fontSize: 13 },
  meta: { flexDirection: 'row', gap: 8 },
  metaText: { color: C.muted, fontSize: 11 },
  outstanding: { color: C.danger, fontSize: 12, fontWeight: '600' },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: C.border,
    marginLeft: 49,
  },
  state: { alignItems: 'center', gap: 8, padding: 48, color: C.muted },
  emptyTitle: { color: C.text, fontSize: 16, fontWeight: '600' },
  emptyDescription: { color: C.muted, fontSize: 13 },
  error: { color: C.danger, textAlign: 'center' },
  retry: { padding: 10, borderRadius: 8, backgroundColor: C.dangerSoft },
  retryText: { color: C.danger, fontWeight: '600' },
  footer: { color: C.muted, textAlign: 'center', padding: 14 },
  pressed: { opacity: 0.68 },
});
