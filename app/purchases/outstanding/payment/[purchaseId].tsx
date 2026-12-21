import { colors as appColors } from '../../../../src/features/dashboard/dashboard.styles';

import {
  Stack,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  Landmark,
  Smartphone,
  Wallet,
} from 'lucide-react-native';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../../../../src/features/dashboard/dashboard.styles';
import {
  getPurchaseDetails,
  recordPurchasePayment,
} from '../../../../src/features/purchases/purchases.repository';
import type { RecordPurchasePaymentInput } from '../../../../src/features/purchases/purchases.types';
import type { PaymentMethod } from '../../../../src/features/sales/sales.types';
import { formatCurrency } from '../../../../src/utils/currency';

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash', Icon: Banknote },
  { value: 'upi', label: 'UPI', Icon: Smartphone },
  { value: 'card', label: 'Card', Icon: CreditCard },
  {
    value: 'bank_transfer',
    label: 'Bank transfer',
    Icon: Landmark,
  },
  { value: 'other', label: 'Other', Icon: Wallet },
] as const;

interface PurchaseSummary {
  id: number;
  purchaseNumber: string;
  supplierName: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
}

interface PaymentAttempt {
  key: string;
  requestId: string;
}

function createPaymentRequestId(): string {
  return `purchase-payment-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

function parseAmount(value: string): number | null {
  const normalized = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const [whole, fraction = ''] = normalized.split('.');

  const amount =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, '0'));

  return Number.isSafeInteger(amount) ? amount : null;
}

function toAmountInput(amount: number): string {
  const whole = Math.floor(amount / 100);
  const fraction = String(amount % 100).padStart(2, '0');

  return `${whole}.${fraction}`;
}

function AmountRow({
  label,
  amount,
  highlight = false,
}: {
  label: string;
  amount: number;
  highlight?: boolean;
}) {
  return (
    <View style={styles.amountRow}>
      <Text
        style={[
          styles.amountLabel,
          highlight && styles.highlightLabel,
        ]}
      >
        {label}
      </Text>

      <Text
        style={[
          styles.amountValue,
          highlight && styles.highlightAmount,
        ]}
      >
        {formatCurrency(amount)}
      </Text>
    </View>
  );
}

export default function RecordSupplierPaymentScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const params = useLocalSearchParams<{
    purchaseId?: string | string[];
  }>();

  const rawId = params.purchaseId;

  const purchaseId =
    typeof rawId === 'string' && /^\d+$/.test(rawId)
      ? Number(rawId)
      : NaN;

  const validPurchaseId =
    Number.isSafeInteger(purchaseId) && purchaseId > 0;

  const [purchase, setPurchase] =
    useState<PurchaseSummary | null>(null);

  const [amount, setAmount] = useState('');
  const [method, setMethod] =
    useState<PaymentMethod>('cash');

  const [referenceNumber, setReferenceNumber] =
    useState('');

  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);

  const [loadError, setLoadError] =
    useState<string | null>(null);

  const [submitError, setSubmitError] =
    useState<string | null>(null);

  const mountedRef = useRef(false);
  const savingRef = useRef(false);
  const generationRef = useRef(0);

  const attemptRef = useRef<PaymentAttempt | null>(null);

  const disableNavigationProtection = usePreventRemove(saving, () => {
    // Prevent leaving while payment persistence is in progress.
  });

  const loadPurchase = useCallback(async () => {
    const generation = ++generationRef.current;

    const isCurrent = () =>
      mountedRef.current &&
      generationRef.current === generation;

    setLoading(true);
    setLoadError(null);
    setSubmitError(null);

    if (!validPurchaseId) {
      setPurchase(null);
      setLoadError('Invalid purchase.');
      setLoading(false);
      return;
    }

    try {
      const details = await getPurchaseDetails(
        db,
        purchaseId,
      );

      if (!isCurrent()) return;

      if (!details) {
        setPurchase(null);
        setLoadError('Purchase not found.');
        return;
      }

      const totalAmount = details.purchase.total;

      const paidAmount = details.payments.reduce(
        (total, payment) => total + payment.amount,
        0,
      );

      if (
        !Number.isSafeInteger(totalAmount) ||
        !Number.isSafeInteger(paidAmount) ||
        totalAmount < 0 ||
        paidAmount < 0 ||
        paidAmount > totalAmount
      ) {
        throw new Error('Invalid purchase balance.');
      }

      const purchaseNumber =
        details.purchase.purchase_number;

      const supplierName =
        details.purchase.supplier_name_snapshot;

      setPurchase({
        id: purchaseId,
        purchaseNumber,
        supplierName:
          typeof supplierName === 'string' &&
          supplierName.trim()
            ? supplierName
            : 'Supplier',
        totalAmount,
        paidAmount,
        outstandingAmount: totalAmount - paidAmount,
      });
    } catch {
      if (!isCurrent()) return;

      setPurchase(null);
      setLoadError('Unable to load purchase details.');
    } finally {
      if (isCurrent()) {
        setLoading(false);
      }
    }
  }, [db, purchaseId, validPurchaseId]);

  useEffect(() => {
    mountedRef.current = true;

    const timer = setTimeout(() => {
      void loadPurchase();
    }, 0);

    return () => {
      clearTimeout(timer);
      mountedRef.current = false;
      generationRef.current += 1;
    };
  }, [loadPurchase]);

  useEffect(() => {
    if (completed && !saving) {
      disableNavigationProtection();
      router.back();
    }
  }, [completed, disableNavigationProtection, router, saving]);

  const currentPurchase =
    purchase?.id === purchaseId ? purchase : null;

  const outstanding =
    currentPurchase?.outstandingAmount ?? 0;

  const paymentAmount = parseAmount(amount);

  const validAmount =
    paymentAmount !== null &&
    paymentAmount > 0 &&
    paymentAmount <= outstanding;

  const remainingBalance =
    validAmount && paymentAmount !== null
      ? outstanding - paymentAmount
      : null;

  const canSubmit =
    currentPurchase !== null &&
    !loading &&
    !saving &&
    !completed &&
    validAmount;

  const amountError =
    amount.length === 0
      ? null
      : paymentAmount === null
        ? 'Enter a valid amount with up to two decimal places.'
        : paymentAmount <= 0
          ? 'Payment amount must be greater than zero.'
          : paymentAmount > outstanding
            ? 'Payment cannot exceed the outstanding balance.'
            : null;

  const handleAmountChange = useCallback(
    (value: string) => {
      if (savingRef.current) return;

      setAmount(value);
      setSubmitError(null);
    },
    [],
  );

  const handlePayFull = useCallback(() => {
    if (savingRef.current || outstanding <= 0) return;

    setAmount(toAmountInput(outstanding));
    setSubmitError(null);
  }, [outstanding]);

  const handleMethodChange = useCallback(
    (value: PaymentMethod) => {
      if (savingRef.current) return;

      setMethod(value);
      setSubmitError(null);
    },
    [],
  );

  const handleSubmit = async () => {
    if (
      savingRef.current ||
      !canSubmit ||
      !currentPurchase ||
      paymentAmount === null
    ) {
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSubmitError(null);

    const payload: Omit<
      RecordPurchasePaymentInput,
      'paymentRequestId'
    > = {
      purchaseId: currentPurchase.id,
      amount: paymentAmount,
      paymentMethod: method,
      referenceNumber: referenceNumber.trim() || null,
      notes: notes.trim() || null,
    };

    const key = JSON.stringify(payload);

    if (attemptRef.current?.key !== key) {
      attemptRef.current = {
        key,
        requestId: createPaymentRequestId(),
      };
    }

    try {
      await recordPurchasePayment(db, {
        ...payload,
        paymentRequestId: attemptRef.current.requestId,
      });

      if (!mountedRef.current) return;

      setCompleted(true);
    } catch (error) {
      if (!mountedRef.current) return;

      const message = error instanceof Error ? error.message : '';
      setSubmitError(
        /Payment cannot exceed the outstanding balance|Purchase not found/i.test(message)
          ? message
          : 'Unable to record payment. Review the details and try again.',
      );
    } finally {
      savingRef.current = false;

      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const handleBack = useCallback(() => {
    if (!savingRef.current) {
      router.back();
    }
  }, [router]);

  const settled =
    currentPurchase !== null &&
    currentPurchase.outstandingAmount === 0;

  return (
    <SafeAreaView
      style={styles.screen}
      edges={['top', 'bottom']}
    >
      <Stack.Screen
        options={{
          headerShown: false,
          gestureEnabled: !saving,
          headerBackVisible: !saving,
        }}
      />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          disabled={saving}
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
            saving && styles.disabled,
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
          Record payment
        </Text>
      </View>

      {loading ? (
        <View style={styles.stateContainer}>
          <ActivityIndicator
            size="small"
            color={colors.primary}
          />
        </View>
      ) : !currentPurchase ? (
        <View style={styles.stateContainer}>
          <Text
            accessibilityRole="alert"
            style={styles.errorText}
          >
            {loadError ?? 'Purchase not found.'}
          </Text>

          {validPurchaseId && (
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadPurchase()}
              style={({ pressed }) => [styles.retryButton, pressed && { opacity: 0.68 }]}
            >
              <Text style={styles.retryText}>
                Try again
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={
            Platform.OS === 'ios' ? 'padding' : undefined
          }
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.summaryCard}>
              <Text style={styles.supplierName}>
                {currentPurchase.supplierName}
              </Text>

              <Text style={styles.purchaseNumber}>
                {currentPurchase.purchaseNumber}
              </Text>

              <View style={styles.divider} />

              <AmountRow
                label="Purchase total"
                amount={currentPurchase.totalAmount}
              />

              <AmountRow
                label="Previously paid"
                amount={currentPurchase.paidAmount}
              />

              <AmountRow
                label="Outstanding"
                amount={outstanding}
                highlight
              />
            </View>

            {settled ? (
              <View style={styles.settledContainer}>
                <CheckCircle2
                  size={36}
                  color={colors.success}
                  strokeWidth={1.8}
                />

                <Text style={styles.settledTitle}>
                  Fully paid
                </Text>

              </View>
            ) : (
              <>
                <View style={styles.section}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.label}>
                      Payment amount
                    </Text>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Pay full outstanding amount"
                      disabled={saving}
                      onPress={handlePayFull}
                      style={({ pressed }) => [styles.fullAmountButton, pressed && { opacity: 0.68 }]}
                    >
                      <Text style={styles.fullAmountText}>
                        Pay full amount
                      </Text>
                    </Pressable>
                  </View>

                  <View
                    style={[
                      styles.amountInputContainer,
                      amountError && styles.invalidInput,
                    ]}
                  >
                    <Text style={styles.currencySymbol}>
                      ₹
                    </Text>

                    <TextInput
                      accessibilityLabel="Payment amount in rupees"
                      value={amount}
                      onChangeText={handleAmountChange}
                      editable={!saving}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      placeholderTextColor={colors.secondary}
                      maxLength={20}
                      style={styles.amountInput}
                    />
                  </View>

                  {amountError && (
                    <Text
                      accessibilityRole="alert"
                      style={styles.fieldError}
                    >
                      {amountError}
                    </Text>
                  )}
                </View>

                <View style={styles.section}>
                  <Text style={styles.label}>
                    Payment method
                  </Text>

                  <View style={styles.methodGrid}>
                    {PAYMENT_METHODS.map(
                      ({ value, label, Icon }) => {
                        const selected = method === value;

                        return (
                          <Pressable
                            key={value}
                            accessibilityRole="radio"
                            accessibilityLabel={label}
                            accessibilityState={{
                              checked: selected,
                              disabled: saving,
                            }}
                            disabled={saving}
                            onPress={() =>
                              handleMethodChange(value)
                            }
                            style={({ pressed }) => [
                              styles.methodOption,
                              selected &&
                                styles.selectedMethod,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Icon
                              size={21}
                              color={
                                selected
                                  ? colors.primary
                                  : colors.secondary
                              }
                              strokeWidth={1.8}
                            />

                            <Text
                              style={[
                                styles.methodLabel,
                                selected &&
                                  styles.selectedMethodLabel,
                              ]}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        );
                      },
                    )}
                  </View>
                </View>

                <View style={styles.section}>
                  <Text style={styles.label}>
                    Reference number
                    <Text style={styles.optional}>
                      {' '}(optional)
                    </Text>
                  </Text>

                  <TextInput
                    accessibilityLabel="Payment reference number"
                    value={referenceNumber}
                    onChangeText={(value) => {
                      if (savingRef.current) return;

                      setReferenceNumber(value);
                      setSubmitError(null);
                    }}
                    editable={!saving}
                    placeholder="Enter reference number"
                    placeholderTextColor={colors.secondary}
                    autoCorrect={false}
                    maxLength={100}
                    style={styles.input}
                  />
                </View>

                <View style={styles.section}>
                  <Text style={styles.label}>
                    Notes
                    <Text style={styles.optional}>
                      {' '}(optional)
                    </Text>
                  </Text>

                  <TextInput
                    accessibilityLabel="Payment notes"
                    value={notes}
                    onChangeText={(value) => {
                      if (savingRef.current) return;

                      setNotes(value);
                      setSubmitError(null);
                    }}
                    editable={!saving}
                    placeholder="Add payment notes"
                    placeholderTextColor={colors.secondary}
                    multiline
                    maxLength={500}
                    style={[styles.input, styles.notesInput]}
                  />
                </View>

                {submitError && (
                  <View style={styles.errorContainer}>
                    <Text
                      accessibilityRole="alert"
                      style={styles.fieldError}
                    >
                      {submitError}
                    </Text>

                    <Pressable
                      accessibilityRole="button"
                      disabled={saving}
                      onPress={() => void loadPurchase()}
                      style={({ pressed }) => [styles.refreshBalanceButton, pressed && { opacity: 0.68 }]}
                    >
                      <Text style={styles.retryText}>
                        Refresh balance
                      </Text>
                    </Pressable>
                  </View>
                )}
              </>
            )}
          </ScrollView>

          {!settled && (
            <View style={styles.footer}>
              <View style={styles.remainingRow}>
                <Text style={styles.amountLabel}>
                  Remaining balance
                </Text>

                <Text
                  style={[
                    styles.remainingAmount,
                    remainingBalance === 0 &&
                      styles.settledAmount,
                  ]}
                >
                  {remainingBalance !== null
                    ? formatCurrency(remainingBalance)
                    : '—'}
                </Text>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  validAmount && paymentAmount !== null
                    ? `Record payment of ${formatCurrency(
                        paymentAmount,
                      )}`
                    : 'Record payment'
                }
                accessibilityState={{
                  disabled: !canSubmit,
                  busy: saving,
                }}
                disabled={!canSubmit}
                onPress={() => void handleSubmit()}
                style={({ pressed }) => [
                  styles.submitButton,
                  !canSubmit && styles.disabledButton,
                  pressed && styles.pressed,
                ]}
              >
                {saving ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.surface}
                  />
                ) : (
                  <Wallet
                    size={18}
                    color={colors.surface}
                    strokeWidth={2}
                  />
                )}

                <Text style={styles.submitButtonText}>
                  {saving
                    ? 'Recording payment…'
                    : completed
                      ? 'Payment recorded'
                      : validAmount && paymentAmount !== null
                        ? `Record payment · ${formatCurrency(
                            paymentAmount,
                          )}`
                        : 'Record payment'}
                </Text>
              </Pressable>
            </View>
          )}
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: appColors.background,
  },

  keyboardContainer: {
    flex: 1,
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
    borderRadius: 16,
  },

  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },

  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 20,
  },

  summaryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },

  supplierName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },

  purchaseNumber: {
    fontSize: 12,
    color: colors.secondary,
    marginTop: -7,
  },

  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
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

  highlightLabel: {
    color: colors.text,
    fontWeight: '600',
  },

  highlightAmount: {
    color: colors.warning,
    fontSize: 19,
    fontWeight: '700',
  },

  section: {
    gap: 9,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },

  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },

  optional: {
    fontSize: 12,
    fontWeight: '400',
    color: colors.secondary,
  },

  fullAmountButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },

  fullAmountText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },

  amountInputContainer: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 15,
    gap: 10,
  },

  currencySymbol: {
    fontSize: 24,
    fontWeight: '500',
    color: colors.secondary,
  },

  amountInput: {
    flex: 1,
    minHeight: 62,
    fontSize: 27,
    fontWeight: '600',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    paddingVertical: 10,
  },

  invalidInput: {
    borderColor: colors.danger,
  },

  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },

  methodOption: {
    flexBasis: '30%',
    flexGrow: 1,
    minHeight: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    gap: 8,
  },

  selectedMethod: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },

  methodLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.secondary,
    textAlign: 'center',
  },

  selectedMethodLabel: {
    color: colors.primary,
    fontWeight: '600',
  },

  input: {
    minHeight: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.text,
  },

  notesInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },

  fieldError: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.danger,
  },

  errorContainer: {
    gap: 8,
    padding: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
  },

  refreshBalanceButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },

  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },

  remainingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },

  remainingAmount: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },

  settledAmount: {
    color: colors.success,
  },

  submitButton: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 14,
    gap: 9,
  },

  submitButtonText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.surface,
    textAlign: 'center',
  },

  disabledButton: {
    opacity: 0.5,
  },

  disabled: {
    opacity: 0.4,
  },

  pressed: {
    opacity: 0.7,
  },

  stateContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },

  errorText: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.danger,
    textAlign: 'center',
  },

  retryButton: {
    minHeight: 44,
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.primaryLight,
    borderRadius: 16,
    justifyContent: 'center',
  },

  retryText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },

  settledContainer: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    gap: 12,
  },

  settledTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text,
  },

  settledDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.secondary,
    textAlign: 'center',
  },
});
