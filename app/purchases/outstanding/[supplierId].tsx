import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
  type Href,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  ReceiptText,
  Wallet,
} from 'lucide-react-native';
import {
  memo,
  useCallback,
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
  View,
  type ListRenderItem,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../../src/features/dashboard/dashboard.styles';
import { getOutstandingPurchasesBySupplier } from '../../../src/features/purchases/purchases.repository';
import type { OutstandingPurchase } from '../../../src/features/purchases/purchases.types';
import { getSupplierById } from '../../../src/features/suppliers/suppliers.repository';
import { formatCurrency } from '../../../src/utils/currency';

interface ScreenData {
  supplierId: number;
  supplierName: string;
  invoices: OutstandingPurchase[];
  outstandingAmount: number;
}

interface InvoiceCardProps {
  invoice: OutstandingPurchase;
  onView: (purchaseId: number) => void;
  onPayment: (purchaseId: number) => void;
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

function AmountRow({
  label,
  amount,
  outstanding = false,
}: {
  label: string;
  amount: number;
  outstanding?: boolean;
}) {
  return (
    <View style={styles.amountRow}>
      <Text
        style={[
          styles.amountLabel,
          outstanding && styles.outstandingLabel,
        ]}
      >
        {label}
      </Text>

      <Text
        style={[
          styles.amountValue,
          outstanding && styles.outstandingValue,
        ]}
      >
        {formatCurrency(amount)}
      </Text>
    </View>
  );
}

const InvoiceCard = memo(function InvoiceCard({
  invoice,
  onView,
  onPayment,
}: InvoiceCardProps) {
  const partiallyPaid =
    invoice.paymentStatus === 'partially_paid';

  return (
    <View style={styles.invoiceCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View purchase ${invoice.purchaseNumber}`}
        onPress={() => onView(invoice.id)}
        style={({ pressed }) => [
          styles.invoiceHeader,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.invoiceIcon}>
          <ReceiptText
            size={20}
            color={colors.primary}
            strokeWidth={1.8}
          />
        </View>

        <View style={styles.invoiceInfo}>
          <Text style={styles.invoiceNumber}>
            {invoice.purchaseNumber}
          </Text>

          <Text style={styles.secondaryText}>
            {formatDate(invoice.purchaseDate)}
          </Text>

          {!!invoice.supplierInvoiceNumber && (
            <Text style={styles.secondaryText}>
              Invoice: {invoice.supplierInvoiceNumber}
            </Text>
          )}
        </View>

        <ChevronRight
          size={18}
          color={colors.secondary}
        />
      </Pressable>

      <View style={styles.statusRow}>
        <View
          style={[
            styles.statusDot,
            {
              backgroundColor: partiallyPaid
                ? colors.warning
                : colors.danger,
            },
          ]}
        />

        <Text
          style={[
            styles.statusText,
            {
              color: partiallyPaid
                ? colors.warning
                : colors.danger,
            },
          ]}
        >
          {partiallyPaid ? 'Partially paid' : 'Unpaid'}
        </Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.amounts}>
        <AmountRow
          label="Purchase total"
          amount={invoice.totalAmount}
        />

        <AmountRow
          label="Paid amount"
          amount={invoice.paidAmount}
        />

        <AmountRow
          label="Outstanding"
          amount={invoice.outstandingAmount}
          outstanding
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Record payment for ${invoice.purchaseNumber}`}
        onPress={() => onPayment(invoice.id)}
        style={({ pressed }) => [
          styles.paymentButton,
          pressed && styles.pressed,
        ]}
      >
        <Wallet
          size={17}
          color={colors.surface}
          strokeWidth={2}
        />

        <Text style={styles.paymentButtonText}>
          Record payment
        </Text>
      </Pressable>
    </View>
  );
});

function SummaryCard({ data }: { data: ScreenData }) {
  const count = data.invoices.length;

  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryHeader}>
        <Text style={styles.summaryLabel}>
          Total outstanding
        </Text>

        <View style={styles.summaryIcon}>
          <Wallet
            size={21}
            color={colors.primary}
            strokeWidth={1.8}
          />
        </View>
      </View>

      <Text style={styles.summaryAmount}>
        {formatCurrency(data.outstandingAmount)}
      </Text>

      <Text style={styles.summaryDescription}>
        {count} outstanding {count === 1 ? 'invoice' : 'invoices'}
      </Text>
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
    <View style={styles.stateContainer}>
      <Text
        accessibilityRole="alert"
        style={styles.errorText}
      >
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

const keyExtractor = (item: OutstandingPurchase) =>
  String(item.id);

export default function SupplierOutstandingInvoicesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const params = useLocalSearchParams<{
    supplierId?: string | string[];
  }>();

  const rawId = params.supplierId;

  const supplierId =
    typeof rawId === 'string' && /^\d+$/.test(rawId)
      ? Number(rawId)
      : NaN;

  const validSupplierId =
    Number.isSafeInteger(supplierId) && supplierId > 0;

  const [data, setData] = useState<ScreenData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const focusedRef = useRef(false);
  const busyRef = useRef(false);
  const generationRef = useRef(0);
  const loadedSupplierRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    if (!focusedRef.current || busyRef.current) {
      return;
    }

    if (!validSupplierId) {
      setData(null);
      setError('Invalid supplier.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const generation = ++generationRef.current;
    const initialLoad =
      loadedSupplierRef.current !== supplierId;

    busyRef.current = true;
    setError(null);

    if (initialLoad) {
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
      const [supplier, invoices] = await Promise.all([
        getSupplierById(db, supplierId),
        getOutstandingPurchasesBySupplier(db, supplierId),
      ]);

      if (!isCurrent()) return;

      if (!supplier) {
        setData(null);
        setError('Supplier not found.');
        return;
      }

      const outstandingAmount = invoices.reduce(
        (total, invoice) => total + invoice.outstandingAmount,
        0,
      );

      if (!Number.isSafeInteger(outstandingAmount)) {
        throw new Error('Invalid outstanding balance.');
      }

      setData({
        supplierId,
        supplierName: supplier.name,
        invoices,
        outstandingAmount,
      });

      loadedSupplierRef.current = supplierId;
    } catch {
      if (!isCurrent()) return;

      setError('Unable to load outstanding invoices.');
    } finally {
      if (isCurrent()) {
        busyRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [db, supplierId, validSupplierId]);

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

  const handleViewPurchase = useCallback(
    (purchaseId: number) => {
      router.push({
        pathname: '/purchases/[id]',
        params: {
          id: String(purchaseId),
        },
      });
    },
    [router],
  );

  const handleRecordPayment = useCallback(
    (purchaseId: number) => {
      // Destination will be implemented in the next phase.
      router.push(
        `/purchases/outstanding/payment/${purchaseId}` as Href,
      );
    },
    [router],
  );

  const renderInvoice: ListRenderItem<OutstandingPurchase> =
    useCallback(
      ({ item }) => (
        <InvoiceCard
          invoice={item}
          onView={handleViewPurchase}
          onPayment={handleRecordPayment}
        />
      ),
      [handleViewPurchase, handleRecordPayment],
    );

  const currentData = data?.supplierId === supplierId ? data : null;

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

        <View style={styles.headerInfo}>
          <Text
            accessibilityRole="header"
            style={styles.headerTitle}
            numberOfLines={1}
          >
            {currentData?.supplierName ?? 'Supplier payments'}
          </Text>

          <Text style={styles.headerSubtitle}>
            Outstanding invoices
          </Text>
        </View>
      </View>

      {loading && !currentData ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator
            size="small"
            color={colors.primary}
          />
        </View>
      ) : !currentData ? (
        <RetryState
          message={error ?? 'Supplier not found.'}
          onRetry={handleRefresh}
        />
      ) : (
        <FlatList
          data={currentData.invoices}
          renderItem={renderInvoice}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <SummaryCard data={currentData} />

              {error && (
                <RetryState
                  message={error}
                  onRetry={handleRefresh}
                />
              )}

              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  Outstanding invoices
                </Text>

                <Text style={styles.invoiceCount}>
                  {currentData.invoices.length}
                </Text>
              </View>
            </View>
          }
          ListEmptyComponent={
            error ? undefined : (
              <View style={styles.stateContainer}>
                <View style={styles.emptyIcon}>
                  <CheckCircle2
                    size={30}
                    color={colors.success}
                    strokeWidth={1.8}
                  />
                </View>

                <Text style={styles.emptyTitle}>
                  All payments settled
                </Text>

                <Text style={styles.emptyDescription}>
                  This supplier has no outstanding invoices.
                </Text>
              </View>
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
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
    borderRadius: 12,
  },

  headerInfo: {
    flex: 1,
    gap: 3,
  },

  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },

  headerSubtitle: {
    fontSize: 12,
    color: colors.secondary,
  },

  pressed: {
    opacity: 0.7,
  },

  listContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 12,
  },

  listHeader: {
    gap: 18,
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
    width: 38,
    height: 38,
    borderRadius: 11,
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

  summaryDescription: {
    fontSize: 13,
    color: colors.secondary,
    marginTop: 8,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },

  invoiceCount: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.secondary,
    fontVariant: ['tabular-nums'],
  },

  invoiceCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },

  invoiceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },

  invoiceIcon: {
    width: 42,
    height: 42,
    borderRadius: 11,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  invoiceInfo: {
    flex: 1,
    gap: 4,
  },

  invoiceNumber: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },

  secondaryText: {
    fontSize: 12,
    color: colors.secondary,
  },

  statusRow: {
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
    fontWeight: '500',
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },

  amounts: {
    gap: 10,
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

  outstandingLabel: {
    fontWeight: '600',
    color: colors.text,
  },

  outstandingValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.warning,
  },

  paymentButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.primary,
    marginTop: 2,
  },

  paymentButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.surface,
  },

  stateContainer: {
    flex: 1,
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 24,
    gap: 12,
  },

  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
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
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
});
