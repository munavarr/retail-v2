import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ArrowLeft, Plus, Search, Wallet, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../../src/features/dashboard/dashboard.styles';
import { getPurchasesHistory } from '../../src/features/purchases/purchases.repository';
import type { PurchaseHistory } from '../../src/features/purchases/purchases.types';
import { formatCurrency } from '../../src/utils/currency';

const PAGE_SIZE = 20;
const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return (
    date.getFullYear() === Number(value.slice(0, 4)) &&
    date.getMonth() + 1 === Number(value.slice(5, 7)) &&
    date.getDate() === Number(value.slice(8, 10))
  );
};
const dateLabel = (value: string) => value.slice(0, 10);

export default function PurchasesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [items, setItems] = useState<PurchaseHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMoreState, setLoadingMoreState] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filterError, setFilterError] = useState<string | null>(null);
  const [query, setQuery] = useState({ search: '', fromDate: '', toDate: '' });
  const rawFiltersRef = useRef({ search: '', fromDate: '', toDate: '' });
  const [failedRequest, setFailedRequest] = useState<
    'refresh' | 'pagination' | null
  >(null);
  const failedRequestRef = useRef<'refresh' | 'pagination' | null>(null);

  useEffect(() => {
    rawFiltersRef.current = { search: search.trim(), fromDate, toDate };
  }, [fromDate, search, toDate]);
  const loadingMore = useRef(false);
  const refreshingRef = useRef(false);
  const generation = useRef(0);
  const itemsRef = useRef<PurchaseHistory[]>([]);
  const hasMore = useRef(true);

  useEffect(() => {
    const timer = setTimeout(
      () => setQuery(previous => previous.search === search.trim() && previous.fromDate === fromDate && previous.toDate === toDate ? previous : { search: search.trim(), fromDate, toDate }),
      300,
    );
    return () => clearTimeout(timer);
  }, [fromDate, search, toDate]);

  const load = useCallback(
    async (reset: boolean, explicitRetry = false) => {
      if (
        !reset &&
        !explicitRetry &&
        (loadingMore.current ||
          refreshingRef.current ||
          !hasMore.current ||
          failedRequestRef.current === 'pagination' ||
          rawFiltersRef.current.search !== query.search ||
          rawFiltersRef.current.fromDate !== query.fromDate ||
          rawFiltersRef.current.toDate !== query.toDate)
      )
        return false;
      if (reset) {
        // A new filter also supersedes pending pages when date validation fails.
        generation.current += 1;
        loadingMore.current = false;
        refreshingRef.current = false;
        setLoadingMoreState(false);
        setRefreshing(false);
      }
      const invalidDate =
        (query.fromDate !== '' && !validDate(query.fromDate)) ||
        (query.toDate !== '' && !validDate(query.toDate));
      if (invalidDate) {
        setFilterError('Enter dates as YYYY-MM-DD.');
        if (reset) setLoading(false);
        return false;
      }
      if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
        setFilterError('From date must be on or before To date.');
        if (reset) setLoading(false);
        return false;
      }
      setFilterError(null);
      const token = ++generation.current;
      if (reset) {
        refreshingRef.current = true;
        setRefreshing(true);
      } else {
        loadingMore.current = true;
        setLoadingMoreState(true);
      }
      if (reset) setLoading(true);
      failedRequestRef.current = null;
      setFailedRequest(null);
      try {
        const result = await getPurchasesHistory(
          db,
          {
            search: query.search,
            fromDate: query.fromDate || undefined,
            toDate: query.toDate || undefined,
          },
          reset ? 0 : Math.floor(itemsRef.current.length / PAGE_SIZE),
          PAGE_SIZE,
        );
        if (token !== generation.current) return false;
        const next = reset
          ? result.purchases
          : [...itemsRef.current, ...result.purchases];
        itemsRef.current = next;
        setItems(next);
        hasMore.current = result.hasMore;
        setError(null);
        failedRequestRef.current = null;
        setFailedRequest(null);
        return true;
      } catch {
        if (token === generation.current) {
          failedRequestRef.current = reset ? 'refresh' : 'pagination';
          setFailedRequest(failedRequestRef.current);
          setError('Unable to load purchases.');
        }
        return false;
      } finally {
        if (token === generation.current) {
          setLoading(false);
          setRefreshing(false);
          loadingMore.current = false;
          setLoadingMoreState(false);
          refreshingRef.current = false;
        }
      }
    },
    [db, query],
  );

  useFocusEffect(
    useCallback(() => {
      return () => {
        generation.current += 1;
        loadingMore.current = false;
        refreshingRef.current = false;
        setLoading(false); setRefreshing(false); setLoadingMoreState(false);
      };
    }, []),
  );

  const loadFirstPage = useCallback(() => load(true), [load]);
  const refresh = useDatabaseFocusRefresh(db, loadFirstPage);

  const status = (purchase: PurchaseHistory) =>
    purchase.outstandingAmount <= 0
      ? (['Paid', styles.paid] as const)
      : purchase.paidAmount > 0
        ? (['Partially paid', styles.partial] as const)
        : (['Unpaid', styles.unpaid] as const);

  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.header}>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          onPress={() => router.back()}
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Purchases
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New purchase"
          onPress={() => router.push('/purchases/create')}
          style={({ pressed }) => [styles.newButton, pressed && { opacity: 0.68 }]}
        >
          <Plus size={18} color={colors.surface} />
          <Text style={styles.newText}>New purchase</Text>
        </Pressable>
      </View>
      <View style={styles.filters}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Supplier balances"
          onPress={() => router.push('/purchases/outstanding')}
          style={({ pressed }) => [
            styles.outstandingButton,
            pressed && styles.outstandingButtonPressed,
          ]}
        >
          <Wallet size={18} color={colors.primary} />
          <Text style={styles.outstandingButtonText}>
            Supplier balances
          </Text>
        </Pressable>
        <View style={styles.search}>
          <Search size={18} color={colors.secondary} />
          <TextInput
            accessibilityLabel="Search purchases"
            value={search}
            onChangeText={setSearch}
            placeholder="Search purchase or supplier"
            placeholderTextColor={colors.secondary}
            style={styles.input}
          />
        </View>
        <View style={styles.dateRow}>
          <TextInput
            accessibilityLabel="From date"
            value={fromDate}
            onChangeText={setFromDate}
            placeholder="From YYYY-MM-DD"
            placeholderTextColor={colors.secondary}
            style={[
              styles.dateInput,
              fromDate !== '' && !validDate(fromDate) && styles.invalid,
            ]}
          />
          <TextInput
            accessibilityLabel="To date"
            value={toDate}
            onChangeText={setToDate}
            placeholder="To YYYY-MM-DD"
            placeholderTextColor={colors.secondary}
            style={[
              styles.dateInput,
              toDate !== '' && !validDate(toDate) && styles.invalid,
            ]}
          />
          {(fromDate || toDate) && (
            <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
              accessibilityLabel="Clear dates"
              onPress={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              <X size={20} color={colors.secondary} />
            </Pressable>
          )}
        </View>
      </View>
      {filterError && <Text style={styles.filterError}>{filterError}</Text>}
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={items.length ? styles.list : styles.emptyList}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh()}
          />
        }
        onEndReached={() => void load(false)}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <View style={styles.state}>
              <Text style={styles.stateText}>
                {error || 'No purchases found.'}
              </Text>
              {error && (
                <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
                  onPress={() => void load(failedRequest === 'refresh', true)}
                >
                  <Text style={styles.retry}>Try again</Text>
                </Pressable>
              )}
            </View>
          )
        }
        ListFooterComponent={
          items.length > 0 ? (
            <View style={styles.footer}>
              {loadingMoreState && <ActivityIndicator color={colors.primary} />}
              {!loadingMoreState && error && (
                <>
                  <Text style={styles.stateText}>{error}</Text>
                  <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
                    onPress={() => void load(failedRequest === 'refresh', true)}
                  >
                    <Text style={styles.retry}>Try again</Text>
                  </Pressable>
                </>
              )}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const [label, badge] = status(item);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/purchases/${item.id}`)}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.68 }]}
            >
              <View style={styles.cardTop}>
                <Text style={styles.number}>{item.purchaseNumber}</Text>
                <Text style={[styles.badge, badge]}>{label}</Text>
              </View>
              <Text style={styles.supplier}>
                {item.supplierName || 'No supplier'}
              </Text>
              <Text style={styles.date}>{dateLabel(item.purchaseDate)}</Text>
              <View style={styles.amounts}>
                <View>
                  <Text style={styles.caption}>Total</Text>
                  <Text style={styles.amount}>
                    {formatCurrency(item.totalAmount)}
                  </Text>
                </View>
                <View>
                  <Text style={styles.caption}>Paid</Text>
                  <Text style={styles.amount}>
                    {formatCurrency(item.paidAmount)}
                  </Text>
                </View>
                <View>
                  <Text style={styles.caption}>Outstanding</Text>
                  <Text style={styles.amount}>
                    {formatCurrency(item.outstandingAmount)}
                  </Text>
                </View>
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: appColors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    backgroundColor: colors.background,
  },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text },
  newButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  newText: { color: colors.surface, fontWeight: '600' },
  filters: { padding: 12, gap: 8 },
  outstandingButton: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    backgroundColor: colors.surface,
  },
  outstandingButtonPressed: { opacity: 0.7 },
  outstandingButtonText: { color: colors.primary, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
  },
  input: { flex: 1, minHeight: 42, color: colors.text },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    color: colors.text,
    fontSize: 12,
  },
  invalid: { backgroundColor: '#FEF2F2', color: colors.danger },
  list: { padding: 12, paddingTop: 4, gap: 10 },
  emptyList: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 5,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  number: { flex: 1, fontWeight: '700', color: colors.text },
  supplier: { color: colors.text },
  date: { color: colors.secondary, fontSize: 12 },
  amounts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    marginTop: 6,
    paddingTop: 8,
  },
  caption: { color: colors.secondary, fontSize: 11 },
  amount: { color: colors.text, fontWeight: '600', fontSize: 13 },
  badge: {
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '700',
  },
  paid: { color: colors.success, backgroundColor: '#DCFCE7' },
  partial: { color: colors.warning, backgroundColor: '#FEF3C7' },
  unpaid: { color: colors.danger, backgroundColor: '#FEE2E2' },
  state: { alignItems: 'center', gap: 10 },
  stateText: { color: colors.secondary, textAlign: 'center' },
  retry: { color: colors.primary, fontWeight: '600' },
  filterError: { paddingHorizontal: 12, color: colors.danger, fontSize: 12 },
  footer: { alignItems: 'center', gap: 8, padding: 16 },
});
