import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ChevronRight,
  CreditCard,
  Plus,
  Receipt,
  Search,
  WalletCards,
  X,
} from 'lucide-react-native';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatCurrency } from '../../src/utils/currency';

const COLORS = {
  background: '#FFFFFF',
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#2563EB',
  primarySoft: '#EFF6FF',
  success: '#15803D',
  successSoft: '#F0FDF4',
  warning: '#B45309',
  warningSoft: '#FFFBEB',
} as const;

type PaymentStatus = 'paid' | 'unpaid' | 'partial';
type Sale = {
  id: string;
  invoiceNumber: string;
  customerName: string;
  date: string;
  time: string;
  paymentMethod: string;
  total: number;
  due: number;
  status: PaymentStatus;
};
type Filter = 'all' | PaymentStatus;

const SALES: readonly Sale[] = [
  { id: 'sale-1048', invoiceNumber: 'INV-1048', customerName: 'Aarav Traders', date: '2026-12-19', time: '4:42 PM', paymentMethod: 'UPI', total: 184500, due: 0, status: 'paid' },
  { id: 'sale-1047', invoiceNumber: 'INV-1047', customerName: 'Priya Menon', date: '2026-12-19', time: '2:18 PM', paymentMethod: 'Cash', total: 72800, due: 28000, status: 'partial' },
  { id: 'sale-1046', invoiceNumber: 'INV-1046', customerName: 'Walk-in customer', date: '2026-12-19', time: '11:06 AM', paymentMethod: 'Card', total: 43650, due: 0, status: 'paid' },
  { id: 'sale-1045', invoiceNumber: 'INV-1045', customerName: 'Nila Stores', date: '2026-12-18', time: '6:35 PM', paymentMethod: 'Credit', total: 256300, due: 256300, status: 'unpaid' },
  { id: 'sale-1044', invoiceNumber: 'INV-1044', customerName: 'Rahul Shah', date: '2026-12-18', time: '1:27 PM', paymentMethod: 'UPI', total: 96800, due: 0, status: 'paid' },
  { id: 'sale-1043', invoiceNumber: 'INV-1043', customerName: 'Meera Supermarket', date: '2026-12-17', time: '10:14 AM', paymentMethod: 'Cash', total: 142500, due: 42500, status: 'partial' },
] as const;

const FILTERS: readonly { label: string; value: Filter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Paid', value: 'paid' },
  { label: 'Unpaid', value: 'unpaid' },
  { label: 'Partial', value: 'partial' },
];

function formatDateHeading(date: string): string {
  const today = new Date();
  const dateValue = new Date(`${date}T00:00:00`);
  const todayValue = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const yesterdayValue = new Date(todayValue);
  yesterdayValue.setDate(todayValue.getDate() - 1);

  if (dateValue.getTime() === todayValue.getTime()) return 'Today';
  if (dateValue.getTime() === yesterdayValue.getTime()) return 'Yesterday';

  return dateValue.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function statusLabel(status: PaymentStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function statusColor(status: PaymentStatus): string {
  if (status === 'paid') return COLORS.success;
  if (status === 'partial') return COLORS.warning;
  return '#DC2626';
}

function statusBackground(status: PaymentStatus): string {
  if (status === 'paid') return COLORS.successSoft;
  if (status === 'partial') return COLORS.warningSoft;
  return '#FEF2F2';
}

function SaleRow({ sale, onPress }: { sale: Sale; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sale.invoiceNumber}, ${sale.customerName}, ${formatCurrency(sale.total)}, ${statusLabel(sale.status)}`}
      accessibilityHint="Opens sale details"
      onPress={onPress}
      style={({ pressed }) => [styles.saleRow, pressed && styles.pressed]}
    >
      <View style={styles.saleIcon} accessible={false}>
        <Receipt size={19} color={COLORS.primary} strokeWidth={1.8} />
      </View>
      <View style={styles.saleContent}>
        <View style={styles.saleTopLine}>
          <Text style={styles.invoiceNumber}>{sale.invoiceNumber}</Text>
          <Text style={styles.saleAmount}>{formatCurrency(sale.total)}</Text>
        </View>
        <Text style={styles.customerName} numberOfLines={1}>{sale.customerName}</Text>
        <View style={styles.saleBottomLine}>
          <Text style={styles.saleMeta}>{sale.time}</Text>
          <View style={styles.metaDot} />
          <Text style={styles.saleMeta}>{sale.paymentMethod}</Text>
          <View style={[styles.status, { backgroundColor: statusBackground(sale.status) }]}>
            <Text style={[styles.statusText, { color: statusColor(sale.status) }]}>{statusLabel(sale.status)}</Text>
          </View>
        </View>
      </View>
      <ChevronRight size={18} color={COLORS.muted} />
    </Pressable>
  );
}

export default function SalesScreen() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const visibleSales = useMemo(() => {
    const query = search.trim().toLowerCase();
    return SALES.filter((sale) => {
      const matchesSearch = query.length === 0 || sale.invoiceNumber.toLowerCase().includes(query) || sale.customerName.toLowerCase().includes(query);
      return matchesSearch && (filter === 'all' || sale.status === filter);
    });
  }, [filter, search]);

  const groupedSales = useMemo(() => {
    const groups = new Map<string, Sale[]>();
    visibleSales.forEach((sale) => {
      const group = groups.get(sale.date) ?? [];
      group.push(sale);
      groups.set(sale.date, group);
    });
    return Array.from(groups.entries()).flatMap(([date, sales]) => [
      { type: 'heading' as const, id: `heading-${date}`, date },
      ...sales.map((sale) => ({ type: 'sale' as const, id: sale.id, sale })),
    ]);
  }, [visibleSales]);

  const todaysSales = SALES.filter((sale) => sale.date === '2026-12-19');
  const todayTotal = todaysSales.reduce((total, sale) => total + sale.total, 0);
  const todayDue = todaysSales.reduce((total, sale) => total + sale.due, 0);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <FlatList
        data={groupedSales}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>Sales</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New sale"
                onPress={() => router.push('/sales/create')}
                style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
              >
                <Plus size={18} color={COLORS.background} strokeWidth={2.4} />
                <Text style={styles.primaryButtonText}>New Sale</Text>
              </Pressable>
            </View>

            <View style={styles.summaryRow}>
              <View style={styles.summaryCard}>
                <View style={[styles.summaryIcon, styles.salesIcon]}><WalletCards size={18} color={COLORS.primary} /></View>
                <Text style={styles.summaryLabel}>Today&apos;s Sales</Text>
                <Text style={styles.summaryValue}>{formatCurrency(todayTotal)}</Text>
                <Text style={styles.summarySubtext}>{todaysSales.length} transactions</Text>
              </View>
              <View style={styles.summaryCard}>
                <View style={[styles.summaryIcon, styles.dueIcon]}><CreditCard size={18} color={COLORS.warning} /></View>
                <Text style={styles.summaryLabel}>Today&apos;s Due</Text>
                <Text style={[styles.summaryValue, styles.dueValue]}>{formatCurrency(todayDue)}</Text>
                <Text style={styles.summarySubtext}>Outstanding balance</Text>
              </View>
            </View>

            <View style={styles.searchBox}>
              <Search size={19} color={COLORS.muted} />
              <TextInput
                accessibilityLabel="Search sales"
                placeholder="Search invoice or customer"
                placeholderTextColor={COLORS.muted}
                value={search}
                onChangeText={setSearch}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {search.length > 0 && (
                <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clearButton}>
                  <X size={17} color={COLORS.muted} />
                </Pressable>
              )}
            </View>

            <View style={styles.filterRow}>
              {FILTERS.map((item) => {
                const selected = filter === item.value;
                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setFilter(item.value)}
                    style={({ pressed }) => [styles.filter, selected && styles.filterActive, pressed && styles.pressed]}
                  >
                    <Text style={[styles.filterText, selected && styles.filterTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        renderItem={({ item }) => item.type === 'heading' ? (
          <Text style={styles.dateHeading}>{formatDateHeading(item.date)}</Text>
        ) : (
          <SaleRow sale={item.sale} onPress={() => router.push({ pathname: '/sales/[id]', params: { id: item.sale.id } })} />
        )}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}><Receipt size={25} color={COLORS.muted} /></View>
            <Text style={styles.emptyTitle}>No sales found</Text>
            <Text style={styles.emptyDescription}>Try a different invoice number, customer name or payment status.</Text>
          </View>
        }
        ItemSeparatorComponent={({ leadingItem }) => leadingItem.type === 'sale' ? <View style={styles.separator} /> : null}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  headerContent: { gap: 18, paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 8 },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '700' },
  primaryButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14, borderRadius: 8, backgroundColor: COLORS.primary },
  primaryButtonText: { color: COLORS.background, fontSize: 14, fontWeight: '600' },
  summaryRow: { flexDirection: 'row', gap: 12 },
  summaryCard: { flex: 1, minWidth: 0, padding: 14, gap: 6, borderWidth: 1, borderColor: COLORS.border, borderRadius: 12, backgroundColor: COLORS.background },
  summaryIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  salesIcon: { backgroundColor: COLORS.primarySoft },
  dueIcon: { backgroundColor: COLORS.warningSoft },
  summaryLabel: { color: COLORS.muted, fontSize: 12, marginTop: 2 },
  summaryValue: { color: COLORS.text, fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dueValue: { color: COLORS.warning },
  summarySubtext: { color: COLORS.muted, fontSize: 11 },
  searchBox: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, borderWidth: 1, borderColor: COLORS.border, borderRadius: 9, backgroundColor: COLORS.surface },
  searchInput: { flex: 1, minHeight: 44, color: COLORS.text, fontSize: 14, padding: 0 },
  clearButton: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  filterRow: { flexDirection: 'row', gap: 8 },
  filter: { minHeight: 40, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: COLORS.border, borderRadius: 20, backgroundColor: COLORS.background },
  filterActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  filterText: { color: COLORS.muted, fontSize: 13, fontWeight: '500' },
  filterTextActive: { color: COLORS.primary, fontWeight: '600' },
  dateHeading: { color: COLORS.text, fontSize: 15, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  saleRow: { minHeight: 83, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, backgroundColor: COLORS.background },
  saleIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.primarySoft },
  saleContent: { flex: 1, minWidth: 0, gap: 4 },
  saleTopLine: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  invoiceNumber: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  saleAmount: { color: COLORS.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  customerName: { color: COLORS.muted, fontSize: 13 },
  saleBottomLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  saleMeta: { color: COLORS.muted, fontSize: 11 },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: COLORS.muted },
  status: { marginLeft: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5 },
  statusText: { fontSize: 10, fontWeight: '600' },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: COLORS.border, marginLeft: 49 },
  emptyState: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingTop: 48 },
  emptyIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: COLORS.surface, marginBottom: 4 },
  emptyTitle: { color: COLORS.text, fontSize: 16, fontWeight: '600' },
  emptyDescription: { color: COLORS.muted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  pressed: { opacity: 0.68 },
});
