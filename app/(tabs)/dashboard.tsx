import { Fragment } from 'react';
import { useRouter } from 'expo-router';

import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

import {
  Bell,
  ChevronRight,
  Package,
  PackagePlus,
  PackageX,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react-native';

import { DashboardCard } from '../../src/features/dashboard/components/DashboardCard';
import { DashboardSection } from '../../src/features/dashboard/components/DashboardSection';
import { useDashboard } from '../../src/features/dashboard/useDashboard';

import {
  formatCurrency,
  formatDate,
  formatTransactionDate,
} from '../../src/features/dashboard/dashboard.utils';

import { colors, styles } from '../../src/features/dashboard/dashboard.styles';

import type { DashboardPeriod } from '../../src/features/dashboard/dashboard.types';

const periods: {
  label: string;
  value: DashboardPeriod;
}[] = [
  { label: 'Today', value: 'today' },
  { label: 'Yesterday', value: 'yesterday' },
  { label: 'This week', value: 'week' },
  { label: 'This month', value: 'month' },
];

const quickActions = [
  {
    label: 'New sale',
    icon: ShoppingCart,
  },
  {
    label: 'New purchase',
    icon: PackagePlus,
  },
  {
    label: 'New expense',
    icon: Receipt,
  },
  {
    label: 'New product',
    icon: Plus,
  },
] as const;

function openFeature(feature: string) {
  Alert.alert(feature, 'Coming soon.');
}

function openQuickAction(
  action: string,
  router: ReturnType<typeof useRouter>,
) {
  const routes = {
    'New sale': '/sales/create',
    'New purchase': '/purchases/create',
    'New expense': '/expenses/create',
    'New product': '/products/create',
  } as const;

  const route = routes[action as keyof typeof routes];
  if (route) router.push(route);
}

export default function DashboardScreen() {
  const router = useRouter();
  const {
    data,
    period,
    setPeriod,
    isLoading,
    isRefreshing,
    error,
    refresh,
    retry,
  } = useDashboard();

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Header */}

        <View style={styles.header}>
          <View>
            <Text style={styles.storeName}>My store</Text>

            <Text style={styles.date}>{formatDate(new Date())}</Text>
          </View>

          <Pressable
            style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.68 }]}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            onPress={() => openFeature('Notifications')}
          >
            <Bell size={22} color={colors.text} />
          </Pressable>
        </View>

        {/* Date filter */}

        <View style={styles.filterContainer}>
          {periods.map((item) => {
            const selected = period === item.value;

            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setPeriod(item.value)}
                style={({ pressed }) => [
                  styles.filter,
                  selected && styles.filterActive,
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    selected && styles.filterTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Loading state */}

        {isLoading && (
          <View style={styles.center}>
            <ActivityIndicator
              size="large"
              color={colors.primary}
              accessibilityLabel="Loading dashboard"
            />
          </View>
        )}

        {/* Error state */}

        {!isLoading && error && (
          <View style={styles.center}>
            <Text style={styles.errorText} accessibilityRole="alert">
              {error}
            </Text>

            <Pressable
              style={({ pressed }) => [styles.button, pressed && { opacity: 0.68 }]}
              accessibilityRole="button"
              onPress={retry}
            >
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        )}

        {!isLoading && !error && data && (
          <>
            {/* Business overview */}

            <DashboardSection title="Business overview">
              <View style={styles.grid}>
                <View style={styles.gridItem}>
                  <DashboardCard
                    label="Total sales"
                    value={formatCurrency(data.overview.totalSales)}
                    icon={TrendingUp}
                    color={colors.success}
                  />
                </View>

                <View style={styles.gridItem}>
                  <DashboardCard
                    label="Gross profit"
                    value={formatCurrency(data.overview.grossProfit)}
                    icon={Wallet}
                    color={
                      data.overview.grossProfit < 0
                        ? colors.danger
                        : colors.success
                    }
                  />
                </View>

                <View style={styles.gridItem}>
                  <DashboardCard
                    label="Expenses"
                    value={formatCurrency(data.overview.expenses)}
                    icon={Receipt}
                    color={colors.danger}
                  />
                </View>

                <View style={styles.gridItem}>
                  <DashboardCard
                    label="Transactions"
                    value={String(data.overview.transactionCount)}
                    icon={ShoppingBag}
                  />
                </View>
              </View>
            </DashboardSection>

            {/* Quick actions */}

            <DashboardSection title="Quick actions">
              <View style={styles.actionContainer}>
                {quickActions.map((action) => {
                  const Icon = action.icon;

                  return (
                    <Pressable
                      key={action.label}
                      accessibilityRole="button"
                      accessibilityLabel={action.label}
                      onPress={() => openQuickAction(action.label, router)}
                      style={({ pressed }) => [
                        styles.action,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.actionIcon}>
                        <Icon
                          size={23}
                          color={colors.primary}
                          strokeWidth={1.8}
                        />
                      </View>

                      <Text style={styles.actionLabel}>{action.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </DashboardSection>

            {/* Outstanding balances */}

            <DashboardSection title="Outstanding balances">
              <View style={styles.panel}>
                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}
                  accessibilityRole="button"
                  onPress={() => openFeature('Receivables')}
                >
                  <Text style={styles.rowLabel}>Receivables</Text>

                  <Text style={[styles.rowValue, { color: colors.success }]}>
                    {formatCurrency(data.balances.receivable)}
                  </Text>

                  <ChevronRight size={16} color={colors.secondary} />
                </Pressable>

                <View style={styles.divider} />

                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}
                  accessibilityRole="button"
                  onPress={() => openFeature('Payables')}
                >
                  <Text style={styles.rowLabel}>Payables</Text>

                  <Text style={[styles.rowValue, { color: colors.danger }]}>
                    {formatCurrency(data.balances.payable)}
                  </Text>

                  <ChevronRight size={16} color={colors.secondary} />
                </Pressable>
              </View>
            </DashboardSection>

            {/* Inventory alerts */}

            <DashboardSection title="Needs attention">
              <View style={styles.panel}>
                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}
                  accessibilityRole="button"
                  onPress={() => openFeature('Low-stock products')}
                >
                  <Package size={20} color={colors.warning} />

                  <Text style={styles.rowLabel}>Low-stock products</Text>

                  <Text style={styles.rowValue}>
                    {data.inventory.lowStockCount}
                  </Text>

                  <ChevronRight size={16} color={colors.secondary} />
                </Pressable>

                <View style={styles.divider} />

                <Pressable
                  style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}
                  accessibilityRole="button"
                  onPress={() => openFeature('Out-of-stock products')}
                >
                  <PackageX size={20} color={colors.danger} />

                  <Text style={styles.rowLabel}>Out-of-stock products</Text>

                  <Text style={styles.rowValue}>
                    {data.inventory.outOfStockCount}
                  </Text>

                  <ChevronRight size={16} color={colors.secondary} />
                </Pressable>
              </View>
            </DashboardSection>

            {/* Recent transactions */}

            <DashboardSection
              title="Recent transactions"
              actionLabel="View all"
              onAction={() => openFeature('Transactions')}
            >
              <View style={styles.panel}>
                {data.recentTransactions.length === 0 ? (
                  <View style={styles.empty}>
                    <Receipt
                      size={28}
                      color={colors.secondary}
                      strokeWidth={1.5}
                    />

                    <Text style={styles.emptyText}>No transactions yet</Text>
                  </View>
                ) : (
                  data.recentTransactions.map((transaction, index) => (
                    <Fragment key={transaction.id}>
                      {index > 0 && <View style={styles.divider} />}

                      <Pressable
                        style={({ pressed }) => [styles.row, pressed && { opacity: 0.68 }]}
                        accessibilityRole="button"
                        onPress={() => openFeature(transaction.reference)}
                      >
                        <Receipt size={20} color={colors.secondary} />

                        <View style={styles.transactionInfo}>
                          <Text style={styles.transactionTitle}>
                            {transaction.reference}
                          </Text>

                          <Text style={styles.transactionDate}>
                            {formatTransactionDate(transaction.createdAt)}
                          </Text>
                        </View>

                        <Text style={styles.rowValue}>
                          {formatCurrency(transaction.amount)}
                        </Text>
                      </Pressable>
                    </Fragment>
                  ))
                )}
              </View>
            </DashboardSection>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
