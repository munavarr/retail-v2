import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../dashboard.styles';

interface DashboardSectionProps {
  title: string;
  children: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export function DashboardSection({
  title,
  children,
  actionLabel,
  onAction,
}: DashboardSectionProps) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>

        {actionLabel && onAction && (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            style={styles.iconButton}
          >
            <Text style={styles.link}>{actionLabel}</Text>
          </Pressable>
        )}
      </View>

      {children}
    </View>
  );
}
