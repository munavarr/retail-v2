
import {
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ArrowLeft,
  Building2,
  Pencil,
} from 'lucide-react-native';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../src/features/dashboard/dashboard.styles';
import { getSupplierById } from '../../src/features/suppliers/suppliers.repository';
import type { Supplier } from '../../src/features/suppliers/suppliers.types';

type ScreenState =
  | { status: 'loading' }
  | { status: 'ready'; supplier: Supplier }
  | { status: 'not-found' }
  | { status: 'error' };

interface DetailFieldProps {
  label: string;
  value: string | null;
}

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

function parseSupplierId(value: unknown): number | null {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value)
  ) {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) ? id : null;
}

export default function SupplierDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();

  const supplierId = parseSupplierId(params.id);

  const [state, setState] = useState<ScreenState>({
    status: 'loading',
  });

  const [retryCount, setRetryCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void retryCount;

      if (supplierId === null) {
        setState({ status: 'not-found' });
        return;
      }

      setState(previous => previous.status === 'ready' ? previous : { status: 'loading' });

      const load = async () => {
        try {
          const supplier = await getSupplierById(
            db,
            supplierId,
          );

          if (cancelled) return;

          setState(
            supplier
              ? { status: 'ready', supplier }
              : { status: 'not-found' },
          );
        } catch {
          if (!cancelled) {
            setState({ status: 'error' });
          }
        }
      };

      void load();

      return () => {
        cancelled = true;
      };
    }, [db, supplierId, retryCount]),
  );

  const supplier =
    state.status === 'ready' ? state.supplier : null;

  const isActive = supplier?.is_active === 1;

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/suppliers');
    }
  };

  const editSupplier = () => {
    if (!supplier) return;

    router.push({
      pathname: '/suppliers/edit',
      params: {
        id: String(supplier.id),
      },
    });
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
          Supplier Details
        </Text>

        {supplier && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit supplier"
            onPress={editSupplier}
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
            Loading supplier...
          </Text>
        </View>
      )}

      {state.status === 'not-found' && (
        <View style={styles.center}>
          <Building2 size={32} color={colors.secondary} />

          <Text style={styles.stateTitle}>
            Supplier not found
          </Text>

          <Text style={styles.stateMessage}>
            This supplier could not be found.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={goBack}
            style={styles.secondaryButton}
          >
            <Text style={styles.editText}>
              Back to Suppliers
            </Text>
          </Pressable>
        </View>
      )}

      {state.status === 'error' && (
        <View style={styles.center}>
          <Text style={styles.stateTitle}>
            Unable to load supplier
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

      {supplier && (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.profile}>
            <View style={styles.profileIcon}>
              <Building2 size={28} color={colors.primary} />
            </View>

            <View style={styles.profileInfo}>
              <Text
                accessibilityRole="header"
                style={styles.supplierName}
              >
                {supplier.name}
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

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Supplier information
            </Text>

            <View style={styles.divider} />

            <DetailField
              label="Phone number"
              value={supplier.phone}
            />

            <View style={styles.divider} />

            <DetailField
              label="Email"
              value={supplier.email}
            />

            <View style={styles.divider} />

            <DetailField
              label="GSTIN"
              value={supplier.gstin}
            />

            <View style={styles.divider} />

            <DetailField
              label="Address"
              value={supplier.address}
            />

            <View style={styles.divider} />

            <DetailField
              label="Notes"
              value={supplier.notes}
            />
          </View>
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
  supplierName: {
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
  pressed: {
    opacity: 0.65,
  },
});
