import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';

interface FormSectionProps {
  title: string;
  description?: string;
  icon: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
  hasError?: boolean;
}

export function FormSection({
  title,
  description,
  icon,
  expanded,
  onToggle,
  children,
  hasError,
}: FormSectionProps) {
  const dark = useColorScheme() === 'dark';

  const colors = {
    text: dark ? '#F4F4F5' : '#18181B',
    secondary: dark ? '#A1A1AA' : '#71717A',
    border: dark ? '#3F3F46' : '#E4E4E7',
    error: dark ? '#FCA5A5' : '#B91C1C',
  };

  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <View style={[styles.container, { borderBottomColor: colors.border }]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={title}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        {icon}

        <View style={styles.heading}>
          <Text
            style={[
              styles.title,
              {
                color: hasError ? colors.error : colors.text,
              },
            ]}
          >
            {title}
          </Text>

          {description && !expanded && (
            <Text style={[styles.description, { color: colors.secondary }]}>
              {description}
            </Text>
          )}
        </View>

        <Chevron size={18} color={colors.secondary} />
      </Pressable>

      {expanded && <View style={styles.content}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.68 },
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 64,
    paddingVertical: 16,
  },
  heading: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
  },
  description: {
    fontSize: 12,
  },
  content: {
    gap: 16,
    paddingBottom: 20,
  },
});
