import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight, Plus, Receipt, Search, X } from 'lucide-react-native';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { getSalesHistory } from '../../src/features/sales/sales.repository';
import type { PaymentMethod, SaleHistory } from '../../src/features/sales/sales.types';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import { formatCurrency } from '../../src/utils/currency';

const COLORS = { background: '#FFFFFF', text: '#0F172A', muted: '#64748B', border: '#E2E8F0', surface: '#F8FAFC', primary: '#2563EB', primarySoft: '#EFF6FF', danger: '#B91C1C', dangerSoft: '#FEF2F2' } as const;
const PAGE_SIZE = 20;
const PAYMENT_METHODS: readonly { label: string; value: PaymentMethod | undefined }[] = [{ label: 'All', value: undefined }, { label: 'Cash', value: 'cash' }, { label: 'UPI', value: 'upi' }, { label: 'Card', value: 'card' }, { label: 'Bank', value: 'bank_transfer' }, { label: 'Other', value: 'other' }];
type ListItem = { type: 'heading'; id: string; date: string } | { type: 'sale'; id: string; sale: SaleHistory };

function localDateKey(value: string): string { const date = new Date(value.replace(' ', 'T')); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function formatDateHeading(value: string): string { const [year, month, day] = value.split('-').map(Number); const date = new Date(year, month - 1, day); const today = new Date(); const todayValue = new Date(today.getFullYear(), today.getMonth(), today.getDate()); const yesterday = new Date(todayValue); yesterday.setDate(yesterday.getDate() - 1); if (date.getTime() === todayValue.getTime()) return 'Today'; if (date.getTime() === yesterday.getTime()) return 'Yesterday'; return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }); }
function formatTime(value: string): string { return new Date(value.replace(' ', 'T')).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }
function paymentLabel(value: PaymentMethod | null): string { if (!value) return 'No payment'; return value === 'bank_transfer' ? 'Bank transfer' : value.toUpperCase(); }

const SaleRow = memo(function SaleRow({ sale, onPress }: { sale: SaleHistory; onPress: (id: number) => void }) {
  const customer = sale.customerName?.trim() || 'Walk-in customer';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${sale.invoiceNumber}, ${customer}, ${formatCurrency(sale.totalAmount)}`} accessibilityHint="Opens sale receipt" onPress={() => onPress(sale.id)} style={({ pressed }) => [styles.saleRow, pressed && styles.pressed]}><View style={styles.saleIcon}><Receipt size={19} color={COLORS.primary} strokeWidth={1.8} /></View><View style={styles.saleContent}><View style={styles.saleTopLine}><Text style={styles.invoice}>{sale.invoiceNumber}</Text><Text style={styles.amount}>{formatCurrency(sale.totalAmount)}</Text></View><Text style={styles.customer} numberOfLines={1}>{customer}</Text><View style={styles.meta}><Text style={styles.metaText}>{formatTime(sale.saleDate)}</Text><View style={styles.dot} /><Text style={styles.metaText}>{paymentLabel(sale.paymentMethod)}</Text></View></View><ChevronRight size={18} color={COLORS.muted} /></Pressable>;
});

function SaleSeparator({ leadingItem }: { leadingItem?: ListItem }) { return leadingItem?.type === 'sale' ? <View style={styles.separator} /> : null; }
const itemKey = (item: ListItem) => item.id;

export default function SalesScreen() {
  const db = useSQLiteContext(); const router = useRouter();
  const [search, setSearch] = useState(''); const [filters, setFilters] = useState({ search: '', fromDate: '', toDate: '' }); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState(''); const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>();
  const [sales, setSales] = useState<SaleHistory[]>([]); const [page, setPage] = useState(0); const [hasMore, setHasMore] = useState(false); const [loading, setLoading] = useState(true); const [loadingMore, setLoadingMore] = useState(false); const [refreshing, setRefreshing] = useState(false); const [error, setError] = useState<string | null>(null); const requestRef = useRef(0); const loadingMoreRef = useRef(false);
  const resettingRef = useRef(false);
  const loadedFilters = useRef('');
  const filterKey = JSON.stringify([filters, paymentMethod]);
  const filtersPending = search.trim() !== filters.search || fromDate !== filters.fromDate || toDate !== filters.toDate;
  useEffect(() => {
    const timer = setTimeout(() => setFilters(previous => previous.search === search.trim() && previous.fromDate === fromDate && previous.toDate === toDate ? previous : { search: search.trim(), fromDate, toDate }), 200);
    return () => clearTimeout(timer);
  }, [search, fromDate, toDate]);
  const load = useCallback(async (nextPage = 0, refresh = false) => {
    if (nextPage > 0 && (loadingMoreRef.current || resettingRef.current || loadedFilters.current !== filterKey)) return false;
    const requestId = ++requestRef.current;
    if (nextPage > 0) { loadingMoreRef.current = true; setLoadingMore(true); }
    else { resettingRef.current = true; loadingMoreRef.current = false; setLoadingMore(false); setLoading(true); if (refresh) setRefreshing(true); }
    setError(null);
    try {
      const result = await getSalesHistory(db, { search: filters.search, fromDate: filters.fromDate || undefined, toDate: filters.toDate || undefined, paymentMethod }, nextPage, PAGE_SIZE);
      if (requestId !== requestRef.current) return false;
      setSales(current => {
        if (nextPage === 0) return result.sales;
        const ids = new Set(current.map(sale => sale.id));
        return [...current, ...result.sales.filter(sale => !ids.has(sale.id))];
      });
      loadedFilters.current = filterKey;
      setPage(nextPage); setHasMore(result.hasMore);
      return true;
    } catch (cause) {
      if (requestId === requestRef.current) setError(cause instanceof Error ? cause.message : 'Unable to load sales.');
      return false;
    } finally {
      if (requestId === requestRef.current) {
        resettingRef.current = false; loadingMoreRef.current = false;
        setLoading(false); setRefreshing(false); setLoadingMore(false);
      }
    }
  }, [db, filterKey, filters, paymentMethod]);
  useFocusEffect(useCallback(() => () => {
    ++requestRef.current;
    resettingRef.current = false; loadingMoreRef.current = false;
    setLoadingMore(false); setRefreshing(false); setLoading(false);
  }, []));
  const refreshFirstPage = useCallback(() => load(0, true), [load]);
  const refresh = useDatabaseFocusRefresh(db, refreshFirstPage);
  const listItems = useMemo<ListItem[]>(() => {
    const groups = new Map<string, SaleHistory[]>();
    for (const sale of sales) {
      const key = localDateKey(sale.saleDate);
      const group = groups.get(key);
      if (group) group.push(sale); else groups.set(key, [sale]);
    }
    return Array.from(groups.entries()).flatMap(([date, grouped]) => [{ type: 'heading' as const, id: `heading-${date}`, date }, ...grouped.map(sale => ({ type: 'sale' as const, id: String(sale.id), sale }))]);
  }, [sales]);
  const openSale = useCallback((id: number) => router.push({ pathname: '/sales/[id]', params: { id: String(id) } }), [router]);
  const renderItem = useCallback(({ item }: { item: ListItem }) => item.type === 'heading' ? <Text style={styles.heading}>{formatDateHeading(item.date)}</Text> : <SaleRow sale={item.sale} onPress={openSale} />, [openSale]);
  const reload = () => void refresh();
  const loadNext = () => { if (hasMore && !loading && !refreshing && !error && !filtersPending) void load(page + 1); };

  return <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}><FlatList data={listItems} keyExtractor={itemKey} keyboardShouldPersistTaps="handled" initialNumToRender={12} maxToRenderPerBatch={8} windowSize={7} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={COLORS.primary} />} onEndReached={loadNext} onEndReachedThreshold={0.35} ListHeaderComponent={<View style={styles.headerContent}><View style={styles.header}><Text accessibilityRole="header" style={styles.title}>Sales</Text><Pressable accessibilityRole="button" accessibilityLabel="New sale" onPress={() => router.push('/sales/create')} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}><Plus size={18} color={COLORS.background} strokeWidth={2.4} /><Text style={styles.primaryText}>New Sale</Text></Pressable></View><View style={styles.searchBox}><Search size={19} color={COLORS.muted} /><TextInput accessibilityLabel="Search sales" placeholder="Search invoice or customer" placeholderTextColor={COLORS.muted} value={search} onChangeText={setSearch} style={styles.searchInput} />{search.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clear}><X size={17} color={COLORS.muted} /></Pressable>}</View><View style={styles.dateRow}><TextInput accessibilityLabel="From date" placeholder="From YYYY-MM-DD" placeholderTextColor={COLORS.muted} value={fromDate} onChangeText={setFromDate} style={styles.dateInput} /><TextInput accessibilityLabel="To date" placeholder="To YYYY-MM-DD" placeholderTextColor={COLORS.muted} value={toDate} onChangeText={setToDate} style={styles.dateInput} /></View><FlatList horizontal data={PAYMENT_METHODS} keyExtractor={item => item.label} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow} renderItem={({ item }) => { const selected = paymentMethod === item.value; return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setPaymentMethod(item.value)} style={({ pressed }) => [styles.filter, selected && styles.filterActive, pressed && styles.pressed]}><Text style={[styles.filterText, selected && styles.filterTextActive]}>{item.label}</Text></Pressable>; }} /></View>} renderItem={renderItem} ItemSeparatorComponent={SaleSeparator} ListFooterComponent={loadingMore ? <Text style={styles.footer}>Loading more…</Text> : error && sales.length > 0 ? <Pressable onPress={reload} style={styles.retry}><Text style={styles.error}>{error}</Text><Text style={styles.retryText}>Try again</Text></Pressable> : undefined} ListEmptyComponent={loading ? <Text style={styles.stateText}>Loading sales…</Text> : error ? <View style={styles.state}><Text style={styles.error}>{error}</Text><Pressable onPress={reload} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View> : <View style={styles.state}><View style={styles.emptyIcon}><Receipt size={25} color={COLORS.muted} /></View><Text style={styles.emptyTitle}>No sales found</Text><Text style={styles.emptyDescription}>Try a different search or filter.</Text></View>} /></SafeAreaView>;
}

const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: COLORS.background }, content: { paddingHorizontal: 16, paddingBottom: 28 }, headerContent: { gap: 14, paddingBottom: 8 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8 }, title: { color: COLORS.text, fontSize: 26, fontWeight: '700' }, primaryButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 8, backgroundColor: COLORS.primary }, primaryText: { color: COLORS.background, fontSize: 14, fontWeight: '600' }, searchBox: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, backgroundColor: COLORS.surface }, searchInput: { flex: 1, minHeight: 44, color: COLORS.text, fontSize: 14, padding: 0 }, clear: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }, dateRow: { flexDirection: 'row', gap: 8 }, dateInput: { flex: 1, minHeight: 42, color: COLORS.text, fontSize: 12, paddingHorizontal: 11, borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, backgroundColor: COLORS.surface }, filterRow: { gap: 8 }, filter: { minHeight: 38, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 19 }, filterActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft }, filterText: { color: COLORS.muted, fontSize: 13 }, filterTextActive: { color: COLORS.primary, fontWeight: '600' }, heading: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginTop: 14, marginBottom: 8 }, saleRow: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 11 }, saleIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySoft }, saleContent: { flex: 1, minWidth: 0, gap: 4 }, saleTopLine: { flexDirection: 'row', justifyContent: 'space-between' }, invoice: { color: COLORS.text, fontSize: 14, fontWeight: '600' }, amount: { color: COLORS.text, fontSize: 14, fontWeight: '700' }, customer: { color: COLORS.muted, fontSize: 13 }, meta: { flexDirection: 'row', alignItems: 'center', gap: 6 }, metaText: { color: COLORS.muted, fontSize: 11 }, dot: { width: 3, height: 3, borderRadius: 2, backgroundColor: COLORS.muted }, separator: { height: StyleSheet.hairlineWidth, backgroundColor: COLORS.border, marginLeft: 49 }, state: { alignItems: 'center', gap: 8, padding: 48 }, stateText: { color: COLORS.muted, textAlign: 'center', padding: 32 }, emptyIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface }, emptyTitle: { color: COLORS.text, fontSize: 16, fontWeight: '600' }, emptyDescription: { color: COLORS.muted, fontSize: 13 }, error: { color: COLORS.danger, textAlign: 'center' }, retry: { padding: 10, borderRadius: 8, backgroundColor: COLORS.dangerSoft }, retryText: { color: COLORS.danger, fontWeight: '600' }, footer: { color: COLORS.muted, textAlign: 'center', padding: 14 }, pressed: { opacity: 0.68 } });
