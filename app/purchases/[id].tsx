import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getPurchaseDetails } from '../../src/features/purchases/purchases.repository';
import type { PurchaseDetails } from '../../src/features/purchases/purchases.types';
import { formatCurrency } from '../../src/utils/currency';
const labels = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank_transfer: 'Bank Transfer',
  other: 'Other',
};
export default function PurchaseDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [details, setDetails] = useState<PurchaseDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void getPurchaseDetails(db, Number(id))
      .then((result) => {
        if (active) {
          setDetails(result);
          setError(result ? '' : 'Purchase not found.');
        }
      })
      .catch(() => {
        if (active) setError('Unable to load purchase.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [db, id, retry]);
  const paid = details?.payments.reduce((sum, p) => sum + p.amount, 0) ?? 0;
  return (
    <ScrollView contentContainerStyle={s.page}>
      <Stack.Screen options={{ title: 'Purchase Details' }} />
      {loading ? (
        <ActivityIndicator />
      ) : error || !details ? (
        <>
          <Text style={s.muted}>{error || 'Purchase not found.'}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              setError('');
              setRetry((v) => v + 1);
            }}
          >
            <Text style={s.link}>Retry</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={s.heading}>Purchase Details</Text>
          <Text style={s.label}>{details.purchase.purchase_number}</Text>
          <Text style={s.muted}>{details.purchase.purchase_date}</Text>
          <Text style={s.label}>
            {typeof details.purchase.supplier_name_snapshot === 'string'
              ? details.purchase.supplier_name_snapshot
              : 'No supplier'}
          </Text>
          {typeof details.purchase.supplier_invoice_number === 'string' && (
            <Text style={s.muted}>
              Supplier invoice: {details.purchase.supplier_invoice_number}
            </Text>
          )}
          <Text style={s.heading}>Items</Text>
          {details.items.map((i) => (
            <View key={i.id} style={s.row}>
              <View style={s.grow}>
                <Text style={s.label}>{i.product_name}</Text>
                <Text style={s.muted}>
                  {i.quantity} {i.unit_name} × {formatCurrency(i.unit_cost)}
                </Text>
              </View>
              <Text style={s.label}>{formatCurrency(i.total)}</Text>
            </View>
          ))}
          <View style={s.row}>
            <Text style={s.heading}>Total</Text>
            <Text style={s.heading}>
              {formatCurrency(details.purchase.total)}
            </Text>
          </View>
          <View style={s.row}>
            <Text style={s.label}>Paid</Text>
            <Text style={s.label}>{formatCurrency(paid)}</Text>
          </View>
          <View style={s.row}>
            <Text style={s.label}>Outstanding</Text>
            <Text style={s.label}>
              {formatCurrency(details.purchase.total - paid)}
            </Text>
          </View>
          <Text style={s.heading}>Payments</Text>
          {details.payments.length ? (
            details.payments.map((p) => (
              <View key={p.id} style={s.row}>
                <Text style={s.label}>{labels[p.payment_method]}</Text>
                <Text style={s.label}>{formatCurrency(p.amount)}</Text>
              </View>
            ))
          ) : (
            <Text style={s.muted}>
              {details.purchase.total === 0 ? 'No payment required' : 'Unpaid'}
            </Text>
          )}
          {typeof details.purchase.notes === 'string' &&
            details.purchase.notes !== '' && (
              <Text style={s.muted}>{details.purchase.notes}</Text>
            )}
          <Pressable
            style={s.button}
            onPress={() => router.replace('/purchases/create')}
          >
            <Text style={s.buttonText}>New Purchase</Text>
          </Pressable>
          <Pressable onPress={() => router.replace('/')}>
            <Text style={s.link}>Done</Text>
          </Pressable>
        </>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { padding: 16, gap: 14, flexGrow: 1, backgroundColor: '#FFF' },
  heading: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  muted: { color: '#64748B', fontSize: 13 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  grow: { flex: 1, gap: 4 },
  link: {
    color: '#2563EB',
    fontWeight: '600',
    paddingVertical: 12,
    textAlign: 'center',
  },
  button: {
    minHeight: 48,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFF', fontWeight: '700' },
});
