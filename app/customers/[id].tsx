
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  UserRound,
  Pencil,
} from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../src/features/dashboard/dashboard.styles';
import {
  archiveCustomer,
  getCustomerById,
  restoreCustomer,
} from '../../src/features/customers/customers.repository';
import type { Customer } from '../../src/features/customers/customers.types';
import { getOutstandingCustomerBalance } from '../../src/features/sales/customer-payments.repository';
import { formatCurrency } from '../../src/utils/currency';

type ScreenState =
  | { status: 'loading' }
  | { status: 'ready'; customer: Customer }
  | { status: 'not-found' }
  | { status: 'error' };

interface DetailFieldProps {
  label: string;
  value: string | null;
}

type BalanceState =
  | { status: 'loading' }
  | { status: 'ready'; outstandingAmount: number; outstandingInvoiceCount: number }
  | { status: 'error' };

function DetailField({ label, value }: DetailFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>

      <Text
        selectable={Boolean(value)}
        style={[
          styles.value,
          !value && styles.muted,
        ]}
      >
        {value || 'Not provided'}
      </Text>
    </View>
  );
}

function parseCustomerId(value: unknown): number | null {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value)
  ) {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) ? id : null;
}

export default function CustomerDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();

  const customerId = parseCustomerId(params.id);

  const [state, setState] = useState<ScreenState>({
    status: 'loading',
  });

  const [retryCount, setRetryCount] = useState(0);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [balanceState, setBalanceState] = useState<BalanceState>({ status: 'loading' });
  const focused = useRef(false);
  const generation = useRef(0);
  const balanceGeneration = useRef(0);
  const mutating = useRef(false);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      const token = ++generation.current;
      void retryCount;

      if (customerId === null) {
        setState({ status: 'not-found' });
        setBalanceState({ status: 'error' });
        return () => {
          focused.current = false;
          generation.current += 1;
          balanceGeneration.current += 1;
        };
      }

      setState((previous) =>
        previous.status === 'ready' && previous.customer.id === customerId
          ? previous
          : { status: 'loading' },
      );

      const balanceToken = ++balanceGeneration.current;
      setBalanceState({ status: 'loading' });
      void getOutstandingCustomerBalance(db, customerId)
        .then((balance) => {
          if (!focused.current || balanceToken !== balanceGeneration.current) return;
          setBalanceState({ status: 'ready', ...balance });
        })
        .catch(() => {
          if (focused.current && balanceToken === balanceGeneration.current) {
            setBalanceState({ status: 'error' });
          }
        });

      const load = async () => {
        try {
          const customer = await getCustomerById(db, customerId);

          if (!focused.current || token !== generation.current) return;

          setState(
            customer
              ? { status: 'ready', customer }
              : { status: 'not-found' },
          );
        } catch {
          if (focused.current && token === generation.current) {
            setState({ status: 'error' });
          }
        }
      };

      void load();

      return () => {
        focused.current = false;
        generation.current += 1;
        balanceGeneration.current += 1;
      };
    }, [db, customerId, retryCount]),
  );

  const customer =
    state.status === 'ready' ? state.customer : null;

  const isActive = customer?.is_active === 1;

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/customers');
    }
  };

  const editCustomer = () => {
    if (!customer || updatingStatus) return;

    router.push({
      pathname: '/customers/edit',
      params: {
        id: String(customer.id),
      },
    });
  };

  const updateStatus = async () => {
    if (!customer || mutating.current) return;

    const targetId = customer.id;
    const shouldArchive = customer.is_active === 1;
    mutating.current = true;
    generation.current += 1;
    setUpdatingStatus(true);
    setStatusError(null);

    try {
      if (shouldArchive) {
        await archiveCustomer(db, targetId);
      } else {
        await restoreCustomer(db, targetId);
      }

      if (!focused.current) return;

      setState((current) =>
        current.status === 'ready' && current.customer.id === targetId
          ? {
              status: 'ready',
              customer: {
                ...current.customer,
                is_active: shouldArchive ? 0 : 1,
              },
            }
          : current,
      );
    } catch {
      if (focused.current) {
        setStatusError(
          shouldArchive
            ? 'Unable to archive customer. Please try again.'
            : 'Unable to restore customer. Please try again.',
        );
      }
    } finally {
      mutating.current = false;
      if (focused.current) setUpdatingStatus(false);
    }
  };

  const confirmArchive = () => {
    if (!customer || mutating.current) return;

    if (customer.is_active === 0) {
      void updateStatus();
      return;
    }

    Alert.alert(
      'Archive customer?',
      'Archived customers are kept for historical sales and can be restored later.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Archive',
          style: 'destructive',
          onPress: () => void updateStatus(),
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={goBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>

        <Text
          accessibilityRole="header"
          style={styles.title}
        >
          Customer Details
        </Text>

        {customer && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit customer"
            onPress={editCustomer}
            disabled={updatingStatus}
            style={({ pressed }) => [
              styles.editButton,
              pressed && styles.pressed,
            ]}
          >
            <Pencil size={16} color={colors.primary} />
            <Text style={styles.editText}>Edit</Text>
          </Pressable>
        )}
      </View>

      {state.status === 'loading' && (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} />

          <Text style={styles.muted}>
            Loading customer...
          </Text>
        </View>
      )}

      {state.status === 'not-found' && (
        <View style={styles.center}>
          <UserRound size={32} color={colors.secondary} />

          <Text style={styles.stateTitle}>
            Customer not found
          </Text>

          <Text style={styles.stateMessage}>
            This customer could not be found.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={goBack}
            style={styles.secondaryButton}
          >
            <Text style={styles.editText}>
              Back to Customers
            </Text>
          </Pressable>
        </View>
      )}

      {state.status === 'error' && (
        <View style={styles.center}>
          <Text style={styles.stateTitle}>
            Unable to load customer
          </Text>

          <Text style={styles.stateMessage}>
            Please try again.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              setRetryCount((current) => current + 1)
            }
            style={styles.secondaryButton}
          >
            <Text style={styles.editText}>Retry</Text>
          </Pressable>
        </View>
      )}

      {customer && (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.profile}>
            <View style={styles.profileIcon}>
              <UserRound size={28} color={colors.primary} />
            </View>

            <View style={styles.profileInfo}>
              <Text
                accessibilityRole="header"
                style={styles.customerName}
              >
                {customer.name}
              </Text>

              <View
                style={[
                  styles.statusBadge,
                  isActive
                    ? styles.activeBadge
                    : styles.archivedBadge,
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    isActive
                      ? styles.activeText
                      : styles.archivedText,
                  ]}
                >
                  {isActive ? 'Active' : 'Archived'}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.balanceCard}>
            <View style={styles.balanceHeader}>
              <Text style={styles.sectionTitle}>Outstanding balance</Text>
              {balanceState.status === 'loading' && (
                <ActivityIndicator size="small" color={colors.primary} />
              )}
            </View>

            {balanceState.status === 'error' ? (
              <Text accessibilityRole="alert" style={styles.statusError}>
                Unable to load outstanding balance.
              </Text>
            ) : balanceState.status === 'ready' ? (
              <>
                <Text style={styles.balanceAmount}>
                  {formatCurrency(balanceState.outstandingAmount)}
                </Text>
                <Text style={styles.balanceDescription}>
                  {balanceState.outstandingInvoiceCount} outstanding{' '}
                  {balanceState.outstandingInvoiceCount === 1 ? 'invoice' : 'invoices'}
                </Text>
                {balanceState.outstandingInvoiceCount > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="View outstanding invoices"
                    onPress={() => router.push(`/sales/outstanding/${customer.id}`)}
                    style={({ pressed }) => [
                      styles.outstandingButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.outstandingButtonText}>
                      View outstanding invoices
                    </Text>
                  </Pressable>
                )}
              </>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Customer information
            </Text>

            <View style={styles.divider} />

            <DetailField
              label="Phone number"
              value={customer.phone}
            />

            <View style={styles.divider} />

            <DetailField
              label="Email"
              value={customer.email}
            />

            <View style={styles.divider} />

            <DetailField
              label="GSTIN"
              value={customer.gstin}
            />

            <View style={styles.divider} />

            <DetailField
              label="Address"
              value={customer.address}
            />

            <View style={styles.divider} />

            <DetailField
              label="Notes"
              value={customer.notes}
            />
          </View>

          {statusError && (
            <Text accessibilityLiveRegion="polite" style={styles.statusError}>
              {statusError}
            </Text>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isActive ? 'Archive customer' : 'Restore customer'}
            accessibilityState={{ disabled: updatingStatus, busy: updatingStatus }}
            disabled={updatingStatus}
            onPress={confirmArchive}
            style={({ pressed }) => [
              styles.statusButton,
              isActive && styles.archiveButton,
              (pressed || updatingStatus) && styles.pressed,
            ]}
          >
            {updatingStatus && <ActivityIndicator size="small" color={isActive ? colors.surface : colors.primary} />}
            <Text style={[styles.statusButtonText, isActive && styles.archiveButtonText]}>
              {updatingStatus
                ? isActive ? 'Archiving...' : 'Restoring...'
                : isActive ? 'Archive Customer' : 'Restore Customer'}
            </Text>
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  editText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  content: {
    padding: 16,
    paddingBottom: 32,
    gap: 20,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
  },
  profileIcon: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileInfo: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  balanceCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  balanceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  balanceAmount: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.warning,
    fontVariant: ['tabular-nums'],
  },
  balanceDescription: {
    fontSize: 13,
    color: colors.secondary,
  },
  outstandingButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: colors.primaryLight,
  },
  outstandingButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  customerName: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  activeBadge: {
    backgroundColor: colors.surface,
    borderColor: colors.success,
  },
  archivedBadge: {
    backgroundColor: colors.background,
    borderColor: colors.border,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '600',
  },
  activeText: {
    color: colors.success,
  },
  archivedText: {
    color: colors.secondary,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  field: {
    gap: 5,
  },
  label: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.secondary,
  },
  value: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  muted: {
    fontSize: 13,
    color: colors.secondary,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'center',
  },
  stateMessage: {
    fontSize: 14,
    color: colors.secondary,
    textAlign: 'center',
  },
  secondaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  statusError: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  statusButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    backgroundColor: colors.surface,
  },
  archiveButton: {
    borderColor: colors.danger,
    backgroundColor: colors.danger,
  },
  statusButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  archiveButtonText: {
    color: colors.surface,
  },
  pressed: {
    opacity: 0.65,
  },
});
