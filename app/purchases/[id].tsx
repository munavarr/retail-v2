import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';

import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  CalendarDays,
  ReceiptText,
  Truck,
  Wallet,
} from 'lucide-react-native';
import {
  useCallback,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../src/features/dashboard/dashboard.styles';
import { getPurchaseDetails } from '../../src/features/purchases/purchases.repository';
import type {
  PurchaseDetails,
  PurchasePaymentHistory,
} from '../../src/features/purchases/purchases.types';
import { formatCurrency } from '../../src/utils/currency';

const PAYMENT_LABELS = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank_transfer: 'Bank transfer',
  other: 'Other',
} as const;

interface ScreenData {
  id: number;
  details: PurchaseDetails;
  payments: PurchasePaymentHistory[];
  paidAmount: number;
  outstandingAmount: number;
}

function toPaymentHistory(
  payment: PurchaseDetails['payments'][number],
): PurchasePaymentHistory {
  if (typeof payment.payment_date !== 'string') {
    throw new Error('Invalid payment history.');
  }

  return {
    id: payment.id,
    paymentRequestId:
      typeof payment.payment_request_id === 'string'
        ? payment.payment_request_id
        : null,
    amount: payment.amount,
    paymentMethod: payment.payment_method,
    referenceNumber: payment.reference_number,
    notes: payment.notes,
    paymentDate: payment.payment_date,
  };
}

function formatDate(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatPaymentDate(value: string): string {
  const normalized = value.includes('T')
    ? value
    : value.replace(' ', 'T');

  const date = new Date(
    /(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized)
      ? normalized
      : `${normalized}Z`,
  );

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function AmountRow({
  label,
  amount,
  emphasis = false,
  color,
}: {
  label: string;
  amount: number;
  emphasis?: boolean;
  color?: string;
}) {
  return (
    <View style={styles.amountRow}>
      <Text
        style={[
          styles.amountLabel,
          emphasis && styles.emphasisLabel,
        ]}
      >
        {label}
      </Text>

      <Text
        style={[
          styles.amountValue,
          emphasis && styles.emphasisValue,
          color ? { color } : undefined,
        ]}
      >
        {formatCurrency(amount)}
      </Text>
    </View>
  );
}

function PaymentStatus({
  paid,
  outstanding,
}: {
  paid: number;
  outstanding: number;
}) {
  const settled = outstanding === 0;

  const label = settled
    ? 'Paid'
    : paid > 0
      ? 'Partially paid'
      : 'Unpaid';

  const color = settled
    ? colors.success
    : paid > 0
      ? colors.warning
      : colors.danger;

  return (
    <View style={styles.status}>
      <View
        style={[
          styles.statusDot,
          { backgroundColor: color },
        ]}
      />

      <Text style={[styles.statusText, { color }]}>
        {label}
      </Text>
    </View>
  );
}

function PaymentRow({
  payment,
  last,
}: {
  payment: PurchasePaymentHistory;
  last: boolean;
}) {
  return (
    <View
      style={[
        styles.paymentRow,
        !last && styles.rowDivider,
      ]}
    >
      <View style={styles.paymentHeader}>
        <View style={styles.paymentIcon}>
          <Wallet
            size={18}
            color={colors.success}
            strokeWidth={1.8}
          />
        </View>

        <View style={styles.flex}>
          <Text style={styles.itemName}>
            {PAYMENT_LABELS[payment.paymentMethod]}
          </Text>

          <Text style={styles.secondaryText}>
            {formatPaymentDate(payment.paymentDate)}
          </Text>
        </View>

        <Text style={styles.paymentAmount}>
          {formatCurrency(payment.amount)}
        </Text>
      </View>

      {!!payment.referenceNumber && (
        <Text style={styles.paymentMetadata}>
          Reference: {payment.referenceNumber}
        </Text>
      )}

      {!!payment.notes && (
        <Text style={styles.paymentMetadata}>
          {payment.notes}
        </Text>
      )}
    </View>
  );
}

export default function PurchaseDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const { id } = useLocalSearchParams<{
    id?: string | string[];
  }>();

  const purchaseId =
    typeof id === 'string' && /^\d+$/.test(id)
      ? Number(id)
      : NaN;

  const validId =
    Number.isSafeInteger(purchaseId) && purchaseId > 0;

  const [data, setData] =
    useState<ScreenData | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const focusedRef = useRef(false);
  const busyRef = useRef(false);
  const generationRef = useRef(0);
  const loadedIdRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!focusedRef.current || busyRef.current) {
      return;
    }

    if (!validId) {
      setData(null);
      setError('Invalid purchase.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const generation = ++generationRef.current;
    const initial = loadedIdRef.current !== purchaseId;

    busyRef.current = true;
    setError(null);

    if (initial) {
      setData(null);
      setLoading(true);
      setRefreshing(false);
    } else {
      setRefreshing(true);
    }

    const isCurrent = () =>
      focusedRef.current &&
      generationRef.current === generation;

    try {
      const details = await getPurchaseDetails(db, purchaseId);

      if (!isCurrent()) return;

      if (!details) {
        setData(null);
        setError('Purchase not found.');
        return;
      }

      const payments = details.payments.map(toPaymentHistory);

      const total = details.purchase.total;

      const paidAmount = payments.reduce(
        (sum, payment) => sum + payment.amount,
        0,
      );

      if (
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(paidAmount) ||
        total < 0 ||
        paidAmount < 0 ||
        paidAmount > total
      ) {
        throw new Error('Invalid purchase balance.');
      }

      setData({
        id: purchaseId,
        details,
        payments,
        paidAmount,
        outstandingAmount: total - paidAmount,
      });

      loadedIdRef.current = purchaseId;
    } catch {
      if (!isCurrent()) return;

      setError('Unable to load purchase details.');
    } finally {
      if (isCurrent()) {
        busyRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [db, purchaseId, validId]);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;

      void load();

      return () => {
        focusedRef.current = false;
        busyRef.current = false;
        generationRef.current += 1;
      };
    }, [load]),
  );

  const handleRefresh = useCallback(() => {
    void load();
  }, [load]);

  const current =
    data?.id === purchaseId ? data : null;

  const handleRecordPayment = useCallback(() => {
    if (
      !current ||
      current.outstandingAmount <= 0 ||
      busyRef.current ||
      error
    ) {
      return;
    }

    router.push({
      pathname: '/purchases/outstanding/payment/[purchaseId]',
      params: {
        purchaseId: String(current.id),
      },
    });
  }, [current, error, router]);

  const purchase = current?.details.purchase;

  const supplierName =
    typeof purchase?.supplier_name_snapshot === 'string' &&
    purchase.supplier_name_snapshot.trim()
      ? purchase.supplier_name_snapshot
      : 'No supplier';

  return (
    <SafeAreaView
      style={styles.screen}
      edges={['top', 'bottom']}
    >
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
          <ArrowLeft
            size={23}
            color={colors.text}
            strokeWidth={2}
          />
        </Pressable>

        <Text
          accessibilityRole="header"
          style={styles.headerTitle}
        >
          Purchase details
        </Text>
      </View>

      {loading && !current ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator
            size="small"
            color={colors.primary}
          />
        </View>
      ) : !current || !purchase ? (
        <View style={styles.stateContainer}>
          <Text
            accessibilityRole="alert"
            style={styles.errorText}
          >
            {error ?? 'Purchase not found.'}
          </Text>

          {validId && (
            <Pressable
              accessibilityRole="button"
              onPress={handleRefresh}
              style={({ pressed }) => [styles.retryButton, pressed && { opacity: 0.68 }]}
            >
              <Text style={styles.retryText}>
                Try again
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={handleRefresh}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {!!error && (
              <View style={styles.errorCard}>
                <Text
                  accessibilityRole="alert"
                  style={styles.errorText}
                >
                  {error}
                </Text>

                <Pressable
                  accessibilityRole="button"
                  onPress={handleRefresh}
                  style={({ pressed }) => [styles.retryButton, pressed && { opacity: 0.68 }]}
                >
                  <Text style={styles.retryText}>
                    Try again
                  </Text>
                </Pressable>
              </View>
            )}

            <View style={styles.card}>
              <View style={styles.purchaseHeader}>
                <View style={styles.purchaseIcon}>
                  <ReceiptText
                    size={24}
                    color={colors.primary}
                    strokeWidth={1.8}
                  />
                </View>

                <View style={styles.flex}>
                  <Text style={styles.purchaseNumber}>
                    {purchase.purchase_number}
                  </Text>

                  <PaymentStatus
                    paid={current.paidAmount}
                    outstanding={current.outstandingAmount}
                  />
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.metadataRow}>
                <Truck
                  size={17}
                  color={colors.secondary}
                  strokeWidth={1.8}
                />

                <Text style={styles.metadataValue}>
                  {supplierName}
                </Text>
              </View>

              <View style={styles.metadataRow}>
                <CalendarDays
                  size={17}
                  color={colors.secondary}
                  strokeWidth={1.8}
                />

                <Text style={styles.metadataValue}>
                  {formatDate(purchase.purchase_date)}
                </Text>
              </View>

              {typeof purchase.supplier_invoice_number ===
                'string' &&
                !!purchase.supplier_invoice_number && (
                  <View style={styles.metadataRow}>
                    <ReceiptText
                      size={17}
                      color={colors.secondary}
                      strokeWidth={1.8}
                    />

                    <Text style={styles.metadataValue}>
                      Supplier invoice: {
                        purchase.supplier_invoice_number
                      }
                    </Text>
                  </View>
                )}
            </View>

            <View style={styles.section}>
              <Text
                accessibilityRole="header"
                style={styles.sectionTitle}
              >
                Payment summary
              </Text>

              <View style={styles.card}>
                <AmountRow
                  label="Purchase total"
                  amount={purchase.total}
                />

                <AmountRow
                  label="Paid amount"
                  amount={current.paidAmount}
                  color={colors.success}
                />

                <View style={styles.divider} />

                <AmountRow
                  label="Outstanding"
                  amount={current.outstandingAmount}
                  emphasis
                  color={
                    current.outstandingAmount > 0
                      ? colors.warning
                      : colors.success
                  }
                />

                {current.outstandingAmount > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={refreshing || !!error}
                    onPress={handleRecordPayment}
                    style={({ pressed }) => [
                      styles.primaryButton,
                      (refreshing || !!error) &&
                        styles.disabled,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Wallet
                      size={18}
                      color={colors.surface}
                      strokeWidth={2}
                    />

                    <Text style={styles.primaryButtonText}>
                      Record payment
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  accessibilityRole="header"
                  style={styles.sectionTitle}
                >
                  Items
                </Text>

                <Text style={styles.count}>
                  {current.details.items.length}
                </Text>
              </View>

              <View style={styles.itemsCard}>
                {current.details.items.map((item, index) => (
                  <View
                    key={item.id}
                    style={[
                      styles.itemRow,
                      index <
                        current.details.items.length - 1 &&
                        styles.rowDivider,
                    ]}
                  >
                    <View style={styles.flex}>
                      <Text style={styles.itemName}>
                        {item.product_name}
                      </Text>

                      <Text style={styles.secondaryText}>
                        {item.quantity} {item.unit_name}
                        {' × '}
                        {formatCurrency(item.unit_cost)}
                      </Text>
                    </View>

                    <Text style={styles.itemAmount}>
                      {formatCurrency(item.total)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text
                  accessibilityRole="header"
                  style={styles.sectionTitle}
                >
                  Payment history
                </Text>

                <Text style={styles.count}>
                  {current.payments.length}
                </Text>
              </View>

              <View style={styles.itemsCard}>
                {current.payments.length > 0 ? (
                  current.payments.map((payment, index) => (
                    <PaymentRow
                      key={payment.id}
                      payment={payment}
                      last={
                        index === current.payments.length - 1
                      }
                    />
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Wallet
                      size={24}
                      color={colors.secondary}
                      strokeWidth={1.7}
                    />

                    <Text style={styles.secondaryText}>
                      {purchase.total === 0
                        ? 'No payment required'
                        : 'No payments recorded'}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {typeof purchase.notes === 'string' &&
              !!purchase.notes.trim() && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>
                    Purchase notes
                  </Text>

                  <View style={styles.card}>
                    <Text style={styles.notes}>
                      {purchase.notes}
                    </Text>
                  </View>
                </View>
              )}
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.replace('/purchases/create')
              }
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.secondaryButtonText}>
                New purchase
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/')}
              style={({ pressed }) => [
                styles.doneButton,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryButtonText}>
                Done
              </Text>
            </Pressable>
          </View>
        </>
      )}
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
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: colors.text,
  },

  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 20,
  },

  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    gap: 13,
  },

  purchaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  purchaseIcon: {
    width: 48,
    height: 48,
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  purchaseNumber: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },

  flex: {
    flex: 1,
    gap: 5,
  },

  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },

  metadataRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  metadataValue: {
    flex: 1,
    fontSize: 13,
    color: colors.text,
  },

  section: {
    gap: 10,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },

  count: {
    fontSize: 13,
    color: colors.secondary,
    fontVariant: ['tabular-nums'],
  },

  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  amountLabel: {
    flexShrink: 1,
    fontSize: 13,
    color: colors.secondary,
  },

  amountValue: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },

  emphasisLabel: {
    fontWeight: '600',
    color: colors.text,
  },

  emphasisValue: {
    fontSize: 20,
    fontWeight: '700',
  },

  primaryButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.primary,
    marginTop: 2,
  },

  primaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.surface,
    textAlign: 'center',
  },

  itemsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
  },

  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    gap: 12,
  },

  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },

  secondaryText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.secondary,
  },

  itemAmount: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },

  paymentRow: {
    paddingVertical: 14,
    gap: 8,
  },

  paymentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },

  paymentIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },

  paymentAmount: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.success,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },

  paymentMetadata: {
    marginLeft: 46,
    fontSize: 12,
    lineHeight: 18,
    color: colors.secondary,
  },

  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 26,
    gap: 10,
  },

  notes: {
    fontSize: 13,
    lineHeight: 21,
    color: colors.text,
  },

  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 10,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },

  secondaryButton: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },

  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    textAlign: 'center',
  },

  doneButton: {
    flex: 1,
    minHeight: 48,
    backgroundColor: colors.primary,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },

  pressed: {
    opacity: 0.7,
  },

  disabled: {
    opacity: 0.5,
  },

  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },

  errorCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    gap: 12,
  },

  errorText: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.danger,
    textAlign: 'center',
  },

  retryButton: {
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
  },

  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});
