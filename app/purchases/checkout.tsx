import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { usePurchaseCart } from '../../src/features/purchases/PurchaseCartProvider';
import { createPurchase } from '../../src/features/purchases/purchases.repository';
import type { CreatePurchaseInput } from '../../src/features/purchases/purchases.types';
import { getSupplierById } from '../../src/features/suppliers/suppliers.repository';
import type { PaymentMethod } from '../../src/features/sales/sales.types';
import { formatCurrency } from '../../src/utils/currency';

const methods: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'other', label: 'Other' },
];
const statuses = [
  { value: 'full', label: 'Fully paid' },
  { value: 'partial', label: 'Partially paid' },
  { value: 'unpaid', label: 'Unpaid' },
] as const;
type Status = (typeof statuses)[number]['value'];

function createPurchaseRequestId() {
  return `purchase-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function parseAmount(value: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(amount) ? amount : null;
}
export default function PurchaseCheckout() {
  const db = useSQLiteContext();
  const router = useRouter();
  const cart = usePurchaseCart();
  const [status, setStatus] = useState<Status>('full');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const supplierId = cart.state.supplierId;
  useEffect(() => {
    let active = true;
    if (supplierId !== null) {
      void getSupplierById(db, supplierId)
        .then((v) => {
          if (active) setSupplier(v?.name ?? 'Supplier unavailable');
        })
        .catch(() => {
          if (active) setSupplier('Unable to load supplier');
        });
    }
    return () => {
      active = false;
    };
  }, [db, supplierId]);
  const total = cart.totalPaise;
  const paid =
    total === 0
      ? 0
      : status === 'full'
        ? total
        : status === 'unpaid'
          ? 0
          : parseAmount(amount);
  const validAmount =
    paid !== null &&
    paid >= 0 &&
    paid <= total &&
    (total === 0 || status !== 'partial' || (paid > 0 && paid < total));
  const outstanding = validAmount && paid !== null ? total - paid : null;
  const needsSupplier =
    outstanding !== null && outstanding > 0 && supplierId === null;
  const valid = cart.state.items.length > 0 && validAmount && !needsSupplier;
  async function complete() {
    if (busy.current || !valid || paid === null) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const payload: Omit<CreatePurchaseInput, 'purchaseRequestId'> = {
      supplierId,
      supplierInvoiceNumber: cart.state.supplierInvoiceNumber,
      purchaseDate: cart.state.purchaseDate,
      notes: cart.state.notes,
      items: cart.state.items.map((i) => ({
        productId: i.productId,
        unitId: i.purchaseUnitId,
        quantity: i.quantity,
        unitCost: i.purchasePricePaise,
        updatePurchasePrice: i.updatePurchasePrice,
      })),
      payments: paid > 0 ? [{ amount: paid, paymentMethod: method }] : [],
    };
    const key = JSON.stringify(payload);
    if (attempt.current?.key !== key)
      attempt.current = {
        key,
        id: createPurchaseRequestId(),
      };
    try {
      const result = await createPurchase(db, {
        ...payload,
        purchaseRequestId: attempt.current.id,
      });
      cart.reset();
      router.replace(`/purchases/${result.id}`);
    } catch {
      setError('Unable to complete purchase. Review the details and try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }
  return (
    <ScrollView
      contentContainerStyle={s.page}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: 'Purchase checkout',
          gestureEnabled: !saving,
          headerBackVisible: !saving,
        }}
      />
      <Text style={s.heading}>Purchase summary</Text>
      <Text style={s.muted}>
        {supplierId === null
          ? 'No supplier selected'
          : supplier || 'Loading supplier…'}
      </Text>
      <Text style={s.muted}>
        {cart.state.purchaseDate}
        {cart.state.supplierInvoiceNumber
          ? ` · ${cart.state.supplierInvoiceNumber}`
          : ''}
      </Text>
      {cart.state.items.map((i) => (
        <View key={`${i.productId}-${i.purchaseUnitId}`} style={s.row}>
          <View style={s.grow}>
            <Text style={s.label}>{i.productName}</Text>
            <Text style={s.muted}>
              {i.quantity} {i.unit} × {formatCurrency(i.purchasePricePaise)}
            </Text>
          </View>
          <Text style={s.label}>{formatCurrency(i.lineTotalPaise)}</Text>
        </View>
      ))}
      <View style={s.row}>
        <Text style={s.heading}>Total payable</Text>
        <Text style={s.heading}>{formatCurrency(total)}</Text>
      </View>
      {total > 0 && (
        <>
          <Text style={s.label}>Payment status</Text>
          <View style={s.options}>
            {statuses.map((x) => (
              <Pressable
                key={x.value}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ selected: status === x.value }}
                style={({ pressed }) => [[s.option, status === x.value && s.selected], pressed && { opacity: 0.68 }]}
                onPress={() => {
                  setStatus(x.value);
                  setError('');
                }}
              >
                <Text style={s.label}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
          {status === 'partial' && (
            <>
              <Text style={s.label}>Amount paid (₹)</Text>
              <TextInput
                accessibilityLabel="Amount paid"
                editable={!saving}
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
                placeholder="0.00"
                style={s.input}
              />
              {!validAmount && (
                <Text style={s.error}>
                  Enter an amount greater than zero and less than the total.
                </Text>
              )}
            </>
          )}
          {status !== 'unpaid' && (
            <>
              <Text style={s.label}>Payment method</Text>
              <View style={s.options}>
                {methods.map((x) => (
                  <Pressable
                    key={x.value}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityState={{ selected: method === x.value }}
                    style={({ pressed }) => [[s.option, method === x.value && s.selected], pressed && { opacity: 0.68 }]}
                    onPress={() => setMethod(x.value)}
                  >
                    <Text style={s.label}>{x.label}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </>
      )}
      <View style={s.row}>
        <Text style={s.label}>Paid</Text>
        <Text style={s.label}>
          {validAmount && paid !== null ? formatCurrency(paid) : '—'}
        </Text>
      </View>
      <View style={s.row}>
        <Text style={s.label}>Outstanding</Text>
        <Text style={s.label}>
          {outstanding === null ? '—' : formatCurrency(outstanding)}
        </Text>
      </View>
      {needsSupplier && (
        <>
          <Text style={s.error}>
            Select a supplier for an outstanding balance.
          </Text>
          <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} disabled={saving} onPress={() => router.back()}>
            <Text style={s.link}>Select supplier</Text>
          </Pressable>
        </>
      )}
      {error !== '' && (
        <Text accessibilityLiveRegion="polite" style={s.error}>
          {error}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        disabled={!valid || saving}
        style={({ pressed }) => [[s.button, (!valid || saving) && s.disabled], pressed && { opacity: 0.68 }]}
        onPress={() => void complete()}
      >
        <Text style={s.buttonText}>
          {saving ? 'Completing…' : 'Complete purchase'}
        </Text>
      </Pressable>
      {!cart.state.items.length && (
        <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} onPress={() => router.replace('/purchases/create')}>
          <Text style={s.link}>New purchase</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { padding: 16, gap: 14, backgroundColor: appColors.background, flexGrow: 1 },
  heading: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  label: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  muted: { fontSize: 13, color: '#64748B' },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  grow: { flex: 1, gap: 4 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  option: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
  },
  selected: { backgroundColor: '#F0FDF4', borderColor: '#15803D' },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    padding: 12,
    color: '#0F172A',
  },
  error: { color: '#DC2626' },
  link: { color: '#15803D', fontWeight: '600', paddingVertical: 8 },
  button: {
    minHeight: 50,
    backgroundColor: '#15803D',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: '#FFF', fontWeight: '700' },
  disabled: { opacity: 0.45 },
});
