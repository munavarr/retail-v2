import { colors as appColors } from '../../../src/features/dashboard/dashboard.styles';
import {
  Stack,
  useFocusEffect,
  useRouter,
  type Href,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  ChevronRight,
  Search,
  Truck,
  Wallet,
  X,
} from 'lucide-react-native';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../../src/features/dashboard/dashboard.styles';
import {
  getOutstandingSupplierBalances,
  getOutstandingSummary,
} from '../../../src/features/purchases/purchases.repository';
import type {
  OutstandingSupplierBalance,
  OutstandingSummary,
} from '../../../src/features/purchases/purchases.types';
import { formatCurrency } from '../../../src/utils/currency';

const PAGE_SIZE = 20;
const SEARCH_DELAY = 300;

type RequestType = 'refresh' | 'pagination';

interface RequestError {
  type: RequestType;
  message: string;
}

interface SupplierRowProps {
  supplier: OutstandingSupplierBalance;
  onPress: (supplierId: number) => void;
}

const SupplierRow = memo(function SupplierRow({
  supplier,
  onPress,
}: SupplierRowProps) {
  const count = supplier.outstandingInvoiceCount;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${supplier.supplierName}, ${formatCurrency(
        supplier.outstandingAmount,
      )} outstanding, ${count} invoices`}
      accessibilityHint="View outstanding invoices"
      onPress={() => onPress(supplier.supplierId)}
      style={({ pressed }) => [
        styles.supplierRow,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.supplierIcon}>
        <Truck size={19} color={colors.primary} strokeWidth={1.8} />
      </View>

      <View style={styles.supplierInfo}>
        <Text style={styles.supplierName} numberOfLines={2}>
          {supplier.supplierName}
        </Text>

        <Text style={styles.secondaryText}>
          {count} outstanding {count === 1 ? 'invoice' : 'invoices'}
        </Text>
      </View>

      <View style={styles.balanceContainer}>
        <Text style={styles.balanceAmount}>
          {formatCurrency(supplier.outstandingAmount)}
        </Text>
        <Text style={styles.balanceLabel}>Outstanding</Text>
      </View>

      <ChevronRight
        size={17}
        color={colors.secondary}
        strokeWidth={1.8}
      />
    </Pressable>
  );
});

function SummaryCard({
  summary,
}: {
  summary: OutstandingSummary | null;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryHeader}>
        <Text style={styles.summaryLabel}>Total outstanding</Text>

        <View style={styles.summaryIcon}>
          <Wallet size={19} color={colors.primary} strokeWidth={1.8} />
        </View>
      </View>

      <Text style={styles.summaryAmount}>
        {summary ? formatCurrency(summary.outstandingAmount) : '—'}
      </Text>

      <View style={styles.summaryMetrics}>
        <View style={styles.metric}>
          <Text style={styles.metricValue}>
            {summary?.outstandingSupplierCount ?? '—'}
          </Text>
          <Text style={styles.metricLabel}>Suppliers</Text>
        </View>

        <View style={styles.metricDivider} />

        <View style={styles.metric}>
          <Text style={styles.metricValue}>
            {summary?.outstandingInvoiceCount ?? '—'}
          </Text>
          <Text style={styles.metricLabel}>Outstanding invoices</Text>
        </View>
      </View>
    </View>
  );
}

function RetryState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.retryContainer}>
      <Text accessibilityRole="alert" style={styles.errorText}>
        {message}
      </Text>

      <Pressable
        accessibilityRole="button"
        onPress={onRetry}
        style={({ pressed }) => [
          styles.retryButton,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function OutstandingSuppliersScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');

  const [suppliers, setSuppliers] = useState<
    OutstandingSupplierBalance[]
  >([]);

  const [summary, setSummary] =
    useState<OutstandingSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);

  const listRef = useRef<FlatList<OutstandingSupplierBalance>>(null);
  const focusedRef = useRef(false);
  const generationRef = useRef(0);
  const rawSearchRef = useRef('');
  const activeQueryRef = useRef<string | null>(null);
  const pageRef = useRef(0);
  const hasMoreRef = useRef(false);
  const busyRef = useRef(false);
  const errorRef = useRef<RequestError | null>(null);

  const handleSearch = useCallback((value: string) => {
    rawSearchRef.current = value.trim();
    setSearch(value);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
    }, SEARCH_DELAY);

    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(
    async (type: RequestType, explicitRetry = false) => {
      if (!focusedRef.current) return;

      const reset = type === 'refresh';

      if (!reset) {
        if (
          busyRef.current ||
          !hasMoreRef.current ||
          activeQueryRef.current !== query ||
          rawSearchRef.current !== query ||
          (errorRef.current !== null &&
            !(explicitRetry && errorRef.current.type === 'pagination'))
        ) {
          return;
        }
      }

      const generation = ++generationRef.current;
      const requestedPage = reset ? 0 : pageRef.current + 1;
      const queryChanged = activeQueryRef.current !== query;

      busyRef.current = true;
      errorRef.current = null;
      setError(null);

      if (reset) {
        setLoadingMore(false);
        hasMoreRef.current = false;

        if (queryChanged) {
          setSuppliers([]);
          setLoading(true);
          setRefreshing(false);
        } else {
          setRefreshing(true);
        }
      } else {
        setLoadingMore(true);
      }

      const isCurrent = () =>
        focusedRef.current &&
        generationRef.current === generation;

      try {
        const [result, nextSummary] = await Promise.all([
          getOutstandingSupplierBalances(
            db,
            query,
            requestedPage,
            PAGE_SIZE,
          ),
          reset
            ? getOutstandingSummary(db)
            : Promise.resolve(null),
        ]);

        if (!isCurrent()) return;

        if (reset) {
          setSuppliers(result.suppliers);
          activeQueryRef.current = query;

          if (nextSummary !== null) {
            setSummary(nextSummary);
          }
        } else {
          setSuppliers((previous) => {
            const ids = new Set(
              previous.map((supplier) => supplier.supplierId),
            );

            const next = [...previous];

            for (const supplier of result.suppliers) {
              if (!ids.has(supplier.supplierId)) {
                ids.add(supplier.supplierId);
                next.push(supplier);
              }
            }

            return next;
          });
        }

        pageRef.current = result.page;
        hasMoreRef.current = result.hasMore;
      } catch {
        if (!isCurrent()) return;

        const requestError: RequestError = {
          type,
          message: reset
            ? 'Unable to load supplier balances.'
            : 'Unable to load more suppliers.',
        };

        errorRef.current = requestError;
        setError(requestError);
      } finally {
        if (isCurrent()) {
          busyRef.current = false;
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [db, query],
  );

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;

      void load('refresh');

      return () => {
        focusedRef.current = false;
        generationRef.current += 1;
        busyRef.current = false;
      };
    }, [load]),
  );

  const handleRefresh = useCallback(() => {
    if (
      busyRef.current ||
      rawSearchRef.current !== query
    ) {
      return;
    }

    void load('refresh');
  }, [load, query]);

  const handleLoadMore = useCallback(() => {
    void load('pagination');
  }, [load]);

  const handleRetry = useCallback(() => {
    const failedRequest = errorRef.current;

    if (
      !failedRequest ||
      busyRef.current ||
      rawSearchRef.current !== query
    ) {
      return;
    }

    void load(failedRequest.type, true);
  }, [load, query]);

  const handleSupplierPress = useCallback(
    (supplierId: number) => {
      router.push(
        `/purchases/outstanding/${supplierId}` as Href,
      );
    },
    [router],
  );

  const renderSupplier: ListRenderItem<OutstandingSupplierBalance> =
    useCallback(
      ({ item }) => (
        <SupplierRow
          supplier={item}
          onPress={handleSupplierPress}
        />
      ),
      [handleSupplierPress],
    );

  const keyExtractor = useCallback(
    (item: OutstandingSupplierBalance) => String(item.supplierId),
    [],
  );

  const clearSearch = useCallback(() => {
    handleSearch('');
  }, [handleSearch]);

  const searchPending = search.trim() !== query;

  const renderEmpty = () => {
    if (loading || refreshing || searchPending) {
      return (
        <View style={styles.emptyContainer}>
          <ActivityIndicator size="small" color={colors.primary} />
        </View>
      );
    }

    if (error) {
      return (
        <RetryState
          message={error.message}
          onRetry={handleRetry}
        />
      );
    }

    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIcon}>
          {query ? (
            <Search size={25} color={colors.secondary} />
          ) : (
            <Wallet size={25} color={colors.primary} />
          )}
        </View>

        <Text style={styles.emptyTitle}>
          {query ? 'No suppliers found' : 'All payments settled'}
        </Text>

        {query ? (
          <Text style={styles.emptyDescription}>
            Try a different supplier name.
          </Text>
        ) : null}
      </View>
    );
  };

  const renderFooter = () => {
    if (loadingMore) {
      return (
        <View style={styles.footer}>
          <ActivityIndicator size="small" color={colors.primary} />
        </View>
      );
    }

    if (error?.type === 'pagination' && suppliers.length > 0) {
      return (
        <RetryState
          message={error.message}
          onRetry={handleRetry}
        />
      );
    }

    return null;
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <ArrowLeft size={23} color={colors.text} strokeWidth={2} />
        </Pressable>

        <Text accessibilityRole="header" style={styles.headerTitle}>
            Supplier balances
        </Text>
      </View>

      <View style={styles.topContent}>
        <SummaryCard summary={summary} />

        <View style={styles.searchContainer}>
          <Search
            size={19}
            color={colors.secondary}
            strokeWidth={1.8}
          />

          <TextInput
            accessibilityLabel="Search suppliers"
            placeholder="Search suppliers"
            placeholderTextColor={colors.secondary}
            value={search}
            onChangeText={handleSearch}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxLength={150}
          />

          {search.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={clearSearch}
              hitSlop={8}
              style={({ pressed }) => [styles.clearButton, pressed && { opacity: 0.68 }]}
            >
              <X size={17} color={colors.secondary} />
            </Pressable>
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Suppliers with balances
          </Text>

          {searchPending && (
            <ActivityIndicator
              size="small"
              color={colors.primary}
            />
          )}
        </View>

        {error?.type === 'refresh' && suppliers.length > 0 && (
          <RetryState
            message={error.message}
            onRetry={handleRetry}
          />
        )}
      </View>

      <FlatList
        ref={listRef}
        data={suppliers}
        renderItem={renderSupplier}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={renderEmpty}
        ListFooterComponent={renderFooter}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: appColors.background,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 12,
  },

  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },

  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },

  pressed: {
    opacity: 0.7,
  },

  topContent: {
    paddingHorizontal: 16,
    gap: 14,
  },

  summaryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 16,
  },

  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  summaryLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.secondary,
  },

  summaryIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  summaryAmount: {
    fontSize: 30,
    fontWeight: '700',
    color: colors.warning,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    marginTop: 4,
  },

  summaryMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },

  metric: {
    flex: 1,
    gap: 4,
  },

  metricValue: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },

  metricLabel: {
    fontSize: 12,
    color: colors.secondary,
  },

  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: colors.border,
    marginHorizontal: 16,
  },

  searchContainer: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },

  searchInput: {
    flex: 1,
    minHeight: 46,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 8,
  },

  clearButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },

  sectionHeader: {
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },

  listContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 8,
  },

  supplierRow: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
  },

  supplierIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  supplierInfo: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },

  supplierName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },

  secondaryText: {
    fontSize: 12,
    color: colors.secondary,
  },

  balanceContainer: {
    flexShrink: 1,
    alignItems: 'flex-end',
    gap: 5,
  },

  balanceAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.warning,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },

  balanceLabel: {
    fontSize: 11,
    color: colors.secondary,
  },

  emptyContainer: {
    flex: 1,
    minHeight: 220,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 10,
  },

  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },

  emptyDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.secondary,
    textAlign: 'center',
  },

  retryContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    paddingHorizontal: 12,
    gap: 10,
  },

  errorText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.danger,
    textAlign: 'center',
  },

  retryButton: {
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },

  footer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
});
