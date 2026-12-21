import { useRouter } from 'expo-router';
import { Building2, ChevronRight, ShoppingCart, UserRound } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../src/features/dashboard/dashboard.styles';

export default function MoreScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          More
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionTitle}>Business management</Text>

        <View style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Purchases"
            accessibilityHint="View purchase history"
            onPress={() => router.push('/purchases')}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <ShoppingCart size={22} color={colors.primary} />
            </View>
            <View style={styles.details}>
              <Text style={styles.name}>Purchases</Text>
              <Text style={styles.description}>View purchase history</Text>
            </View>
            <ChevronRight size={20} color={colors.secondary} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Customers"
            accessibilityHint="Manage customer information"
            onPress={() => router.push('/customers')}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <UserRound size={22} color={colors.primary} />
            </View>

            <View style={styles.details}>
              <Text style={styles.name}>Customers</Text>

              <Text style={styles.description}>
                Manage customer information
              </Text>
            </View>

            <ChevronRight size={20} color={colors.secondary} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Suppliers"
            accessibilityHint="Manage supplier information"
            onPress={() => router.push('/suppliers')}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          >
            <View style={styles.icon}>
              <Building2 size={22} color={colors.primary} />
            </View>

            <View style={styles.details}>
              <Text style={styles.name}>Suppliers</Text>

              <Text style={styles.description}>
                Manage supplier information
              </Text>
            </View>

            <ChevronRight size={20} color={colors.secondary} />
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  content: {
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.secondary,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 76,
    padding: 12,
    gap: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  description: {
    fontSize: 13,
    color: colors.secondary,
  },
  pressed: {
    backgroundColor: colors.background,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
});
