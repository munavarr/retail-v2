import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { Tabs } from 'expo-router';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ColorValue } from 'react-native';
import { House, ReceiptText, Package, ChartNoAxesColumn, Ellipsis } from 'lucide-react-native';

const tabIcons = {
  home: House,
  sales: ReceiptText,
  products: Package,
  reports: ChartNoAxesColumn,
  more: Ellipsis,
} as const;

function TabIcon({ name, color, size }: {
  name: keyof typeof tabIcons;
  color: ColorValue;
  size: number;
}) {
  const Icon = tabIcons[name];
  return <Icon color={color} size={size} strokeWidth={1.7} accessible={false} />;
}

export default function TabsLayout() {
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: reducedMotion ? 'none' : 'fade',
        transitionSpec: { animation: 'timing', config: { duration: reducedMotion ? 0 : 120 } },
        tabBarActiveTintColor: '#15803D',
        tabBarInactiveTintColor: '#000000',
        tabBarStyle: {
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
          backgroundColor: appColors.background,
          height: 78 + insets.bottom,
          paddingTop: 8,
          paddingBottom: insets.bottom + 16,
        },
        tabBarItemStyle: {
          borderRadius: 16,
          marginHorizontal: 4,
          marginBottom: 4,
        },
        tabBarActiveBackgroundColor: 'transparent',
        tabBarLabelStyle: {
          color: '#000000',
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          href: null,
        }}
      />

      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <TabIcon name="home" color={color} size={size + 9} />,
        }}
      />

      <Tabs.Screen
        name="sales"
        options={{
          title: 'Sales',
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="sales" color={color} size={size + 9} />
          ),
        }}
      />

      <Tabs.Screen
        name="products"
        options={{
          title: 'Products',
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="products" color={color} size={size + 9} />
          ),
        }}
      />

      <Tabs.Screen
        name="reports"
        options={{
          title: 'Reports',
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="reports" color={color} size={size + 9} />
          ),
        }}
      />

      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <TabIcon name="more" color={color} size={size + 9} />,
        }}
      />
    </Tabs>
  );
}
