import { Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { colors, styles } from '../dashboard.styles';

interface DashboardCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  color?: string;
}

export function DashboardCard({
  label,
  value,
  icon: Icon,
  color = colors.primary,
}: DashboardCardProps) {
  return (
    <View style={styles.card}>
      <Icon size={20} color={color} strokeWidth={1.8} />

      <Text style={styles.metricLabel}>{label}</Text>

      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}
