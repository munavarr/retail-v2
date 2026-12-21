import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';

import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  UserRound,
  ChevronRight,
  Plus,
  Search,
  X,
} from 'lucide-react-native';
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
import { getCustomers } from '../../src/features/customers/customers.repository';
import type { Customer } from '../../src/features/customers/customers.types';

const PAGE_SIZE = 50;
const SEARCH_DELAY = 250;

type Filter = 'active' | 'archived';
type LoadMode = 'initial' | 'refresh' | 'more';

interface LoadError {
  message: string;
  mode: LoadMode;
}

export default function CustomersScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('active');
  const [rows, setRows] = useState<Customer[]>([]);
  const [mode, setMode] = useState<LoadMode | null>('initial');
  const [error, setError] = useState<LoadError | null>(null);

  const focused = useRef(false);
  const loaded = useRef(false);
  const generation = useRef(0);
  const offset = useRef(0);
  const hasMore = useRef(false);
  const pending = useRef<LoadMode | null>(null);
  const failed = useRef(false);
  const resultsStale = useRef(true);
  const rawSearch = useRef('');

  useEffect(() => {
    const timer = setTimeout(
      () => setQuery(search.trim()),
      SEARCH_DELAY,
    );

    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    resultsStale.current = true;
  }, [filter, query]);

  const load = useCallback(
    async (nextMode: LoadMode) => {
      const append = nextMode === 'more';
      if (!focused.current || (append && pending.current)) return false;

      if (
        append &&
        (!hasMore.current ||
          rawSearch.current !== query ||
          resultsStale.current)
      ) return false;

      const token = ++generation.current;
      const start = append ? offset.current : 0;

      pending.current = nextMode;
      failed.current = false;

      setMode(nextMode);
      setError(null);

      try {
        const result = await getCustomers(db, {
          search: query,
          isActive: filter === 'active',
          limit: PAGE_SIZE,
          offset: start,
        });

        if (!focused.current || token !== generation.current) {
          return false;
        }

        offset.current = start + result.length;
        hasMore.current = result.length === PAGE_SIZE;

        setRows((current) => {
          if (!append) return result;

          const existingIds = new Set(
            current.map((customer) => customer.id),
          );

          return [
            ...current,
            ...result.filter(
              (customer) => !existingIds.has(customer.id),
            ),
          ];
        });
        loaded.current = true;
        resultsStale.current = false;
        return true;
      } catch {
        if (!focused.current || token !== generation.current) {
          return false;
        }

        failed.current = true;

        setError({
          message: 'Unable to load customers.',
          mode: nextMode,
        });
        return false;
      } finally {
        if (focused.current && token === generation.current) {
          pending.current = null;
          setMode(null);
        }
      }
    },
    [db, filter, query],
  );

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      pending.current = null;

      return () => {
        focused.current = false;
        generation.current += 1;
        pending.current = null;
        setMode(null);
      };
    }, []),
  );

  const loadFirstPage = useCallback(() => load(loaded.current ? 'refresh' : 'initial'), [load]);
  const refresh = useDatabaseFocusRefresh(db, loadFirstPage);

  const loadMore = () => {
    if (
      !failed.current &&
      rawSearch.current === query &&
      !resultsStale.current
    ) {
      void load('more');
    }
  };

  const updateSearch = (value: string) => {
    const nextQuery = value.trim();
    if (rawSearch.current === nextQuery) {
      setSearch(value);
      return;
    }
    generation.current += 1;
    resultsStale.current = true;
    rawSearch.current = nextQuery;
    setSearch(value);
  };

  const updateFilter = (value: Filter) => {
    if (value === filter) return;
    generation.current += 1;
    resultsStale.current = true;
    setFilter(value);
  };

  const retry = () => {
    if (error) {
      void load(error.mode);
    }
  };

  const renderError = () => (
    <View style={styles.state}>
      <Text style={styles.error}>{error?.message}</Text>

      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={({ pressed }) => [styles.retry, pressed && { opacity: 0.68 }]}
      >
        <Text style={styles.selectedText}>Try again</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView
      style={styles.page}
      edges={['top', 'left', 'right']}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text
            accessibilityRole="header"
            style={styles.title}
          >
            Customers
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add customer"
            onPress={() => router.push('/customers/create')}
            style={({ pressed }) => [
              styles.add,
              pressed && styles.pressed,
            ]}
          >
            <Plus size={18} color={colors.surface} />
            <Text style={styles.addText}>Add customer</Text>
          </Pressable>
        </View>

        <View style={styles.search}>
          <Search size={19} color={colors.secondary} />

          <TextInput
            accessibilityLabel="Search customers"
            style={styles.input}
            placeholder="Search customers"
            placeholderTextColor={colors.secondary}
            value={search}
            onChangeText={updateSearch}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
          />

          {search.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => updateSearch('')}
              style={({ pressed }) => [styles.clearButton, pressed && { opacity: 0.68 }]}
            >
              <X size={17} color={colors.secondary} />
            </Pressable>
          )}
        </View>

        <View style={styles.filters}>
          {(['active', 'archived'] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{
                selected: filter === value,
              }}
              onPress={() => updateFilter(value)}
              style={({ pressed }) => [[
                styles.filter,
                filter === value && styles.selected,
              ], pressed && { opacity: 0.68 }]}
            >
              <Text
                style={[
                  styles.filterText,
                  filter === value && styles.selectedText,
                ]}
              >
                {value === 'active' ? 'Active' : 'Archived'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={mode === 'refresh'}
            onRefresh={() => void refresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.35}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open customer ${item.name}`}
            onPress={() =>
              router.push({
                pathname: '/customers/[id]',
                params: { id: String(item.id) },
              })
            }
            style={({ pressed }) => [
              styles.row,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.icon}>
              <UserRound size={20} color={colors.primary} />
            </View>

            <View style={styles.details}>
              <Text style={styles.name} numberOfLines={1}>
                {item.name}
              </Text>

              {item.phone ? (
                <Text style={styles.phone} numberOfLines={1}>
                  {item.phone}
                </Text>
              ) : null}
            </View>

            <ChevronRight
              size={19}
              color={colors.secondary}
            />
          </Pressable>
        )}
        ItemSeparatorComponent={() => (
          <View style={styles.separator} />
        )}
        ListEmptyComponent={
          mode ? (
            <View style={styles.state}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.muted}>
                Loading customers…
              </Text>
            </View>
          ) : error ? (
            renderError()
          ) : (
            <View style={styles.state}>
              <UserRound size={28} color={colors.secondary} />

              <Text style={styles.name}>
                {query
                  ? 'No matching customers'
                  : filter === 'archived'
                    ? 'No archived customers'
                    : 'No customers yet'}
              </Text>

              {!query && filter === 'active' && (
                <Text style={styles.muted}>
                  Add a customer to get started.
                </Text>
              )}
            </View>
          )
        }
        ListFooterComponent={
          rows.length > 0 && error ? (
            renderError()
          ) : mode === 'more' ? (
            <ActivityIndicator
              style={styles.footer}
              color={colors.primary}
            />
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: appColors.background,
  },
  header: {
    padding: 16,
    paddingBottom: 12,
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    flexShrink: 1,
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    backgroundColor: colors.primary,
    borderRadius: 16,
  },
  addText: {
    color: colors.surface,
    fontWeight: '600',
    fontSize: 13,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingLeft: 12,
    paddingRight: 4,
    backgroundColor: colors.background,
    borderRadius: 16,
  },
  input: {
    flex: 1,
    minHeight: 44,
    color: colors.text,
    fontSize: 14,
  },
  clearButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filters: {
    flexDirection: 'row',
    gap: 8,
  },
  filter: {
    minHeight: 44,
    paddingHorizontal: 14,
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderRadius: 22,
  },
  selected: {
    backgroundColor: colors.primaryLight,
  },
  filterText: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: '500',
  },
  selectedText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 64,
    gap: 12,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  name: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  phone: {
    color: colors.secondary,
    fontSize: 13,
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: 68,
  },
  state: {
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  muted: {
    color: colors.secondary,
    fontSize: 13,
    textAlign: 'center',
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retry: {
    minHeight: 44,
    paddingHorizontal: 20,
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
  },
  footer: {
    padding: 16,
  },
  pressed: {
    opacity: 0.65,
  },
});
