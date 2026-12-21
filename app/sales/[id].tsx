import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { ArrowLeft, Wallet } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getSaleReceipt } from '../../src/features/sales/sales.repository';
import type { PaymentMethod } from '../../src/features/sales/sales.types';
import { formatCurrency } from '../../src/utils/currency';
import { colors } from '../../src/features/dashboard/dashboard.styles';

type Receipt = NonNullable<Awaited<ReturnType<typeof getSaleReceipt>>>;
type State =
  | { status: 'loading' }
  | { status: 'ready'; receipt: Receipt }
  | { status: 'not-found' }
  | { status: 'error' };
function parseId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}
function localTimestamp(value: string): string {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const date = new Date(
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)
      ? normalized
      : `${normalized}Z`,
  );
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}
function methodLabel(value: PaymentMethod): string {
  return value === 'bank_transfer' ? 'Bank transfer' : value.toUpperCase();
}
function statusLabel(value: Receipt['sale']['payment_status']): string {
  return value === 'partially_paid'
    ? 'Partially paid'
    : value === 'paid'
      ? 'Paid'
      : 'Unpaid';
}

export default function ReceiptScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = parseId(params.id);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void retry;
      if (id === null) {
        setState({ status: 'not-found' });
        return () => {
          active = false;
        };
      }
      setState((previous) =>
        previous.status === 'ready' && previous.receipt.sale.id === id
          ? previous
          : { status: 'loading' },
      );
      const timer = setTimeout(() => {
        void getSaleReceipt(db, id)
          .then((receipt) => {
            if (!active) return;
            setState(
              receipt ? { status: 'ready', receipt } : { status: 'not-found' },
            );
          })
          .catch(() => {
            if (active) setState({ status: 'error' });
          });
      }, 0);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }, [db, id, retry]),
  );
  const goNew = () => router.replace('/sales/create');
  if (state.status === 'loading')
    return (
      <SafeAreaView style={s.center}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color="#15803D" />
        <Text style={s.muted}>Loading receipt…</Text>
      </SafeAreaView>
    );
  if (state.status === 'not-found')
    return (
      <SafeAreaView style={s.center}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={s.heading}>Sale not found</Text>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} accessibilityRole="button" onPress={goNew}>
          <Text style={s.link}>New sale</Text>
        </Pressable>
      </SafeAreaView>
    );
  if (state.status === 'error')
    return (
      <SafeAreaView style={s.center}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={s.heading}>Unable to load sale</Text>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
          accessibilityRole="button"
          onPress={() => setRetry((value) => value + 1)}
        >
          <Text style={s.link}>Try again</Text>
        </Pressable>
      </SafeAreaView>
    );
  const { receipt } = state;
  const sale = receipt.sale;
  const canRecordPayment =
    sale.status === 'completed' &&
    sale.customer_id !== null &&
    sale.outstanding_amount > 0;
  return (
    <SafeAreaView style={s.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.canGoBack() ? router.back() : router.replace('/sales')}
          style={({ pressed }) => [s.backButton, pressed && s.pressed]}
        >
          <ArrowLeft size={22} color="#0F172A" />
        </Pressable>
        <Text accessibilityRole="header" style={s.headerTitle}>Sale receipt</Text>
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={s.muted}>Invoice: {sale.invoice_number}</Text>
        <Text style={s.muted}>{localTimestamp(sale.sale_date)}</Text>
        <View style={s.card}>
          <Text style={s.label}>Customer</Text>
          <Text style={s.value}>
            {sale.customer_name_snapshot || 'Walk-in customer'}
          </Text>
        </View>
        <View style={s.card}>
          <Text style={s.label}>Items</Text>
          {receipt.items.map((item) => (
            <View key={item.id} style={s.row}>
              <View style={s.grow}>
                <Text style={s.value}>{item.product_name}</Text>
                <Text style={s.muted}>
                  {item.quantity} {item.unit_name} ×{' '}
                  {formatCurrency(item.unit_price)}
                </Text>
              </View>
              <Text style={s.value}>{formatCurrency(item.total)}</Text>
            </View>
          ))}
        </View>
        <View style={s.card}>
          <Text style={s.label}>Payment</Text>
          <View style={s.row}>
            <Text style={s.muted}>Status</Text>
            <Text style={s.value}>{statusLabel(sale.payment_status)}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.muted}>Total</Text>
            <Text style={s.value}>{formatCurrency(sale.total)}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.muted}>Paid</Text>
            <Text style={s.value}>{formatCurrency(sale.paid_amount)}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.muted}>Outstanding</Text>
            <Text style={s.value}>
              {formatCurrency(sale.outstanding_amount)}
            </Text>
          </View>
          {receipt.payments.length > 0 && (
            <>
              <Text style={s.label}>Payment history</Text>
              {receipt.payments.map((payment) => (
                <View key={payment.id} style={s.row}>
                  <View style={s.grow}>
                    <Text style={s.value}>
                      {methodLabel(payment.payment_method)}
                    </Text>
                    <Text style={s.muted}>
                      {localTimestamp(payment.payment_date)}
                    </Text>
                    {payment.reference_number && (
                      <Text style={s.muted}>
                        Reference: {payment.reference_number}
                      </Text>
                    )}
                    {payment.notes && (
                      <Text style={s.muted}>{payment.notes}</Text>
                    )}
                  </View>
                  <Text style={s.value}>{formatCurrency(payment.amount)}</Text>
                </View>
              ))}
            </>
          )}
        </View>
        {canRecordPayment && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Record payment"
            onPress={() =>
              router.push(`/sales/outstanding/payment/${sale.id}`)
            }
            style={({ pressed }) => [
              s.paymentButton,
              pressed && s.pressed,
            ]}
          >
            <Wallet size={18} color={colors.surface} />
            <Text style={s.paymentButtonText}>Record payment</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" onPress={goNew} style={({ pressed }) => [s.button, pressed && { opacity: 0.68 }]}>
          <Text style={s.buttonText}>New sale</Text>
        </Pressable>
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
          accessibilityRole="button"
          onPress={() => router.replace('/')}
        >
          <Text style={s.link}>Done</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: appColors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  backButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  heading: { fontSize: 22, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  value: { fontSize: 14, color: '#0F172A' },
  muted: { fontSize: 13, color: '#64748B' },
  card: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  grow: { flex: 1 },
  link: { color: '#15803D', fontWeight: '600', paddingVertical: 10 },
  paymentButton: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  paymentButtonText: { color: colors.surface, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  button: {
    minHeight: 48,
    borderRadius: 16,
    backgroundColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFF', fontWeight: '700' },
});
