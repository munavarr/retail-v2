import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ChevronRight, Package, Plus, Search, X } from 'lucide-react-native';
import { memo, useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { ListRenderItemInfo } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getProducts,
  getProductSummary,
} from '../../src/features/products/products.repository';
import type {
  Product,
  ProductStockFilter,
  ProductSummary,
} from '../../src/features/products/products.types';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import { formatCurrency } from '../../src/utils/currency';

const PAGE_SIZE = 50;
const SEARCH_DELAY = 250;

const COLORS = {
  background: '#FFFFFF',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#2563EB',
  primarySoft: '#EFF6FF',
  warning: '#B45309',
  error: '#DC2626',
  success: '#15803D',
} as const;

type StockFilter = Exclude<ProductStockFilter, 'in-stock'>;
type LoadMode = 'initial' | 'refresh' | 'append';

interface Criteria {
  search: string;
  stock: StockFilter;
}

interface ListState {
  rows: Product[];
  criteria: Criteria;
  offset: number;
  hasMore: boolean;
  ready: boolean;
  loading: LoadMode | null;
  error: LoadMode | null;
}

interface SummaryState {
  data: ProductSummary | null;
  loading: boolean;
  error: boolean;
}

interface SummaryCardProps {
  label: string;
  value: number | null;
  color: string;
  selected: boolean;
  onPress: () => void;
}

const FILTERS: readonly {
  label: string;
  value: StockFilter;
}[] = [
  { label: 'All', value: 'all' },
  { label: 'Low stock', value: 'low-stock' },
  { label: 'Out of stock', value: 'out-of-stock' },
];

function createListState(criteria: Criteria): ListState {
  return {
    rows: [],
    criteria,
    offset: 0,
    hasMore: true,
    ready: false,
    loading: 'initial',
    error: null,
  };
}

function sameCriteria(first: Criteria, second: Criteria): boolean {
  return first.search === second.search && first.stock === second.stock;
}

function getStockDisplay(product: Product): {
  label: string;
  color: string;
} {
  const quantity = product.stock_quantity;

  if (product.track_inventory === 0) {
    return { label: 'Not tracked', color: COLORS.muted };
  }

  if (quantity === 0) {
    return {
      label: 'Out of stock',
      color: COLORS.error,
    };
  }

  const quantityLabel = `${quantity} ${product.unit_symbol}`;

  if (quantity > 0 && quantity <= product.reorder_level) {
    return {
      label: `${quantityLabel} · Low stock`,
      color: COLORS.warning,
    };
  }

  return {
    label: quantityLabel,
    color: COLORS.success,
  };
}

function SummaryCard({
  label,
  value,
  color,
  selected,
  onPress,
}: SummaryCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'Unavailable'}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.summaryCard,
        selected && styles.selectedSummaryCard,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.summaryValue, { color }]}>{value ?? '—'}</Text>

      <Text style={[styles.summaryLabel, selected && styles.selectedLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

function keyExtractor(item: Product): string {
  return String(item.id);
}

const ProductRow = memo(function ProductRow({item, onOpen}: {item: Product; onOpen: (id: number) => void}) {
  const stock = getStockDisplay(item);
  const primaryPrice = `${formatCurrency(item.selling_price)}/${item.unit_symbol}`;
  const secondaryPrice = item.secondary_selling_price != null && item.secondary_unit_symbol
    ? `${formatCurrency(item.secondary_selling_price)}/${item.secondary_unit_symbol}`
    : null;
  const priceLabel = secondaryPrice
    ? `${primaryPrice}, ${secondaryPrice}`
    : primaryPrice;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${priceLabel}, ${stock.label}`}
      accessibilityHint="Opens product details"
      onPress={() => onOpen(item.id)}
      style={({ pressed }) => [
        styles.productRow,
        pressed && styles.pressed,
      ]}
    >
      <View
        style={styles.productIcon}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Package size={22} color={COLORS.muted} />
      </View>

      <View style={styles.productInformation}>
        <Text style={styles.productName}>{item.name}</Text>

        <Text style={styles.productSecondary}>
          {item.sku || item.category_name || item.unit_name}
        </Text>

        <View style={styles.productMetrics}>
          <View>
            <Text style={styles.productPrice}>{primaryPrice}</Text>
            {secondaryPrice && (
              <Text style={styles.productPrice}>{secondaryPrice}</Text>
            )}
          </View>

          <Text style={[styles.productStock, { color: stock.color }]}>
            {stock.label}
          </Text>
        </View>
      </View>

      <View
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <ChevronRight size={18} color={COLORS.muted} />
      </View>
    </Pressable>
  );
});

export default function ProductsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const [searchText, setSearchText] = useState('');
  const [list, setList] = useState<ListState>(() =>
    createListState({ search: '', stock: 'all' }),
  );

  const [summary, setSummary] = useState<SummaryState>({
    data: null,
    loading: false,
    error: false,
  });

  const focusedRef = useRef(false);
  const searchTextRef = useRef('');
  const listRef = useRef(list);
  const summaryRef = useRef(summary);

  const listRequestRef = useRef(0);
  const summaryRequestRef = useRef(0);

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Lock pagination immediately; FlatList can fire again before React renders.
  const updateList = useCallback((next: ListState) => {
    listRef.current = next;
    setList(next);
  }, []);

  const updateSummary = useCallback((next: SummaryState) => {
    summaryRef.current = next;
    setSummary(next);
  }, []);

  const cancelSearchTimer = useCallback(() => {
    if (searchTimerRef.current !== null) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
  }, []);

  const loadSummary = useCallback(async () => {
    if (!focusedRef.current) {
      return;
    }

    const requestId = ++summaryRequestRef.current;

    updateSummary({
      ...summaryRef.current,
      loading: true,
      error: false,
    });

    try {
      const data = await getProductSummary(db);

      if (!focusedRef.current || requestId !== summaryRequestRef.current) {
        return;
      }

      updateSummary({
        data,
        loading: false,
        error: false,
      });
    } catch {
      if (!focusedRef.current || requestId !== summaryRequestRef.current) {
        return;
      }

      updateSummary({
        ...summaryRef.current,
        loading: false,
        error: true,
      });
    }
  }, [db, updateSummary]);

  const loadProducts = useCallback(
    async (requestedCriteria: Criteria, append = false) => {
      if (!focusedRef.current) {
        return;
      }

      const current = listRef.current;
      const matches = sameCriteria(current.criteria, requestedCriteria);

      if (append) {
        if (
          !matches ||
          !current.ready ||
          !current.hasMore ||
          current.loading !== null ||
          searchTimerRef.current !== null
        ) {
          return;
        }
      }

      const mode: LoadMode = append
        ? 'append'
        : matches && current.ready
          ? 'refresh'
          : 'initial';

      const offset = mode === 'append' ? current.offset : 0;
      const requestId = ++listRequestRef.current;

      const previous =
        mode === 'initial' ? { ...createListState(requestedCriteria), rows: current.rows } : current;

      updateList({
        ...previous,
        loading: mode,
        error: null,
      });

      try {
        const result = await getProducts(db, {
          search: requestedCriteria.search,
          stock: requestedCriteria.stock,
          limit: PAGE_SIZE + 1,
          offset,
        });

        if (requestId !== listRequestRef.current) {
          return;
        }

        // Leave the lookahead row for the next page.
        const page = result.slice(0, PAGE_SIZE);
        const hasMore = result.length > PAGE_SIZE;

        const rows = mode === 'append' ? [...previous.rows] : [];

        const existingIds = new Set(rows.map((product) => product.id));

        for (const product of page) {
          if (!existingIds.has(product.id)) {
            existingIds.add(product.id);
            rows.push(product);
          }
        }

        updateList({
          rows,
          criteria: requestedCriteria,
          offset: offset + page.length,
          hasMore,
          ready: true,
          loading: null,
          error: null,
        });
      } catch {
        if (requestId !== listRequestRef.current) {
          return;
        }

        updateList({
          ...previous,
          loading: null,
          error: mode,
        });
      }
    },
    [db, updateList],
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      searchTextRef.current = value;
      setSearchText(value);
      cancelSearchTimer();

      const search = value.trim();

      if (search === listRef.current.criteria.search) {
        return;
      }

      if (!search) {
        void loadProducts({ ...listRef.current.criteria, search });
        return;
      }

      searchTimerRef.current = setTimeout(() => {
        searchTimerRef.current = null;
        void loadProducts({ ...listRef.current.criteria, search });
      }, SEARCH_DELAY);
    },
    [cancelSearchTimer, loadProducts],
  );

  const selectFilter = useCallback(
    (stock: StockFilter) => {
      if (listRef.current.criteria.stock === stock) {
        return;
      }

      cancelSearchTimer();
      void loadProducts({ search: searchTextRef.current.trim(), stock });
    },
    [cancelSearchTimer, loadProducts],
  );

  const handleRefresh = useCallback(async () => {
    cancelSearchTimer();
    await Promise.all([loadProducts({
      ...listRef.current.criteria,
      search: searchTextRef.current.trim(),
    }), loadSummary()]);
    return listRef.current.ready && listRef.current.error === null && !summaryRef.current.error;
  }, [cancelSearchTimer, loadProducts, loadSummary]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;

      return () => {
        focusedRef.current = false;
        cancelSearchTimer();
        listRequestRef.current += 1;
        summaryRequestRef.current += 1;
        updateList({ ...listRef.current, loading: null });
        updateSummary({ ...summaryRef.current, loading: false });
      };
    }, [cancelSearchTimer, updateList, updateSummary]),
  );

  const canReuse = useCallback(() => listRef.current.ready && listRef.current.error === null && !summaryRef.current.error && searchTextRef.current.trim() === listRef.current.criteria.search, []);
  const refresh = useDatabaseFocusRefresh(db, handleRefresh, canReuse);

  const handleEndReached = useCallback(() => {
    const current = listRef.current;

    if (current.error === null) {
      void loadProducts(current.criteria, true);
    }
  }, [loadProducts]);

  const retryList = useCallback(() => {
    const current = listRef.current;

    if (
      current.loading === null &&
      current.error !== null &&
      searchTimerRef.current === null
    ) {
      void loadProducts(current.criteria, current.error === 'append');
    }
  }, [loadProducts]);

  const retrySummary = useCallback(() => {
    if (!summaryRef.current.loading) {
      void loadSummary();
    }
  }, [loadSummary]);

  const openAddProduct = useCallback(() => {
    router.push('/products/create');
  }, [router]);

  const openProduct = useCallback((id: number) => router.push({pathname: '/products/[id]', params: {id: String(id)}}), [router]);
  const renderProduct = useCallback(({ item }: ListRenderItemInfo<Product>) => <ProductRow item={item} onOpen={openProduct}/>, [openProduct]);

  const { criteria } = list;
  const searchPending = searchText.trim() !== criteria.search;
  const visibleRows = list.rows;
  const isInitialLoading =
    searchPending || (!list.ready && list.loading !== null);
  const isRefreshing = !searchPending && list.loading === 'refresh';
  const hasCriteria = criteria.search !== '' || criteria.stock !== 'all';

  const renderEmpty = () => {
    if (isInitialLoading) {
      return (
        <View style={styles.emptyState} accessibilityLiveRegion="polite">
          <ActivityIndicator color={COLORS.primary} />

          <Text style={styles.emptyDescription}>Loading products...</Text>
        </View>
      );
    }

    if (list.error !== null) {
      return (
        <View style={styles.emptyState} accessibilityLiveRegion="polite">
          <Text style={styles.emptyTitle}>Unable to load products</Text>

          <Text style={styles.emptyDescription}>Please try again.</Text>

          <Pressable
            accessibilityRole="button"
            onPress={retryList}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      );
    }

    if (!list.ready || isRefreshing) {
      return undefined;
    }

    return (
      <View style={styles.emptyState}>
        <View
          style={styles.emptyIcon}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Package size={30} color={COLORS.muted} />
        </View>

        <Text style={styles.emptyTitle}>
          {hasCriteria ? 'No matching products' : 'No products yet'}
        </Text>

        <Text style={styles.emptyDescription}>
          {hasCriteria
            ? 'Try changing your search or stock filter.'
            : 'Add your first product to start managing inventory.'}
        </Text>

        {!hasCriteria && (
          <Pressable
            accessibilityRole="button"
            onPress={openAddProduct}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Add product</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const renderFooter = () => {
    if (visibleRows.length === 0) {
      return undefined;
    }

    if (list.loading === 'append') {
      return (
        <View style={styles.footer} accessibilityLiveRegion="polite">
          <ActivityIndicator color={COLORS.primary} />

          <Text style={styles.statusText}>Loading more products...</Text>
        </View>
      );
    }

    if (list.error === 'append') {
      return (
        <View style={styles.footer} accessibilityLiveRegion="polite">
          <Text style={styles.errorText}>Unable to load more products.</Text>

          <Pressable
            accessibilityRole="button"
            onPress={retryList}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Try again</Text>
          </Pressable>
        </View>
      );
    }

    return undefined;
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.controls}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Products
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add product"
            onPress={openAddProduct}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
            ]}
          >
            <View
              accessible={false}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Plus size={18} color={COLORS.background} />
            </View>

            <Text style={styles.primaryButtonText}>Add product</Text>
          </Pressable>
        </View>

        <View style={styles.summaryRow}>
          <SummaryCard
            label="Products"
            value={summary.data?.total_products ?? null}
            color={COLORS.text}
            selected={criteria.stock === 'all'}
            onPress={() => selectFilter('all')}
          />

          <SummaryCard
            label="Low stock"
            value={summary.data?.low_stock ?? null}
            color={COLORS.warning}
            selected={criteria.stock === 'low-stock'}
            onPress={() => selectFilter('low-stock')}
          />

          <SummaryCard
            label="Out of stock"
            value={summary.data?.out_of_stock ?? null}
            color={COLORS.error}
            selected={criteria.stock === 'out-of-stock'}
            onPress={() => selectFilter('out-of-stock')}
          />
        </View>

        {summary.loading && (
          <View style={styles.summaryStatus} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={COLORS.primary} />

            <Text style={styles.statusText}>Updating counts...</Text>
          </View>
        )}

        {summary.error && (
          <View style={styles.summaryStatus} accessibilityLiveRegion="polite">
            <Text style={[styles.statusText, styles.flex]}>
              {summary.data
                ? 'Product counts may be outdated.'
                : 'Product counts unavailable.'}
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry product counts"
              onPress={retrySummary}
              style={styles.textButton}
            >
              <Text style={styles.secondaryButtonText}>Retry</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.searchContainer}>
          <View
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Search size={20} color={COLORS.muted} />
          </View>

          <TextInput
            accessibilityLabel="Search products"
            style={styles.searchInput}
            placeholder="Search products..."
            placeholderTextColor={COLORS.muted}
            value={searchText}
            onChangeText={handleSearchChange}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />

          {searchText.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => handleSearchChange('')}
              style={styles.clearButton}
            >
              <View
                accessible={false}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <X size={18} color={COLORS.muted} />
              </View>
            </Pressable>
          )}
        </View>

        <View style={styles.filters}>
          {FILTERS.map((filter) => {
            const selected = criteria.stock === filter.value;

            return (
              <Pressable
                key={filter.value}
                accessibilityRole="button"
                accessibilityLabel={filter.label}
                accessibilityState={{ selected }}
                onPress={() => selectFilter(filter.value)}
                style={({ pressed }) => [
                  styles.filter,
                  selected && styles.selectedFilter,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.filterLabel, selected && styles.selectedLabel]}
                >
                  {filter.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {list.error === 'refresh' && visibleRows.length > 0 && (
        <View
          style={[styles.summaryStatus, styles.refreshError]}
          accessibilityLiveRegion="polite"
        >
          <Text style={[styles.statusText, styles.flex]}>
            Unable to refresh products.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry refreshing products"
            onPress={retryList}
            style={styles.textButton}
          >
            <Text style={styles.secondaryButtonText}>Retry</Text>
          </Pressable>
        </View>
      )}

      <FlatList
        style={styles.list}
        contentContainerStyle={[
          styles.listContent,
          visibleRows.length === 0 && styles.emptyListContent,
        ]}
        data={visibleRows}
        renderItem={renderProduct}
        keyExtractor={keyExtractor}
        ItemSeparatorComponent={Separator}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={renderFooter()}
        keyboardShouldPersistTaps="handled"
        refreshing={isRefreshing}
        onRefresh={() => void refresh()}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.3}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={7}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  controls: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.text,
  },
  primaryButton: {
    minHeight: 44,
    minWidth: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.background,
  },
  pressed: {
    opacity: 0.75,
  },
  summaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryCard: {
    flexGrow: 1,
    flexBasis: 88,
    minWidth: 88,
    minHeight: 76,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.background,
    padding: 12,
    gap: 4,
  },
  selectedSummaryCard: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.muted,
  },
  selectedLabel: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  summaryStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  refreshError: {
    paddingHorizontal: 16,
  },
  statusText: {
    fontSize: 13,
    color: COLORS.muted,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingLeft: 12,
    paddingRight: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 0,
    fontSize: 14,
    color: COLORS.text,
  },
  clearButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filter: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  selectedFilter: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  filterLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.muted,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  emptyListContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  productRow: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 12,
  },
  productIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productInformation: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  productName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
  },
  productSecondary: {
    fontSize: 12,
    color: COLORS.muted,
  },
  productMetrics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 12,
    rowGap: 4,
  },
  productPrice: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
    fontVariant: ['tabular-nums'],
  },
  productStock: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 12,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: COLORS.text,
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: 14,
    color: COLORS.muted,
    textAlign: 'center',
  },
  secondaryButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.primary,
  },
  textButton: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  footer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  errorText: {
    fontSize: 13,
    color: COLORS.error,
    textAlign: 'center',
  },
});
