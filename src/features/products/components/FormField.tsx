import type { ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  type TextInputProps,
  type ViewProps,
} from 'react-native';

interface FormFieldProps extends TextInputProps {
  label: string;
  required?: boolean;
  error?: string;
  trailing?: ReactNode;
  containerOnLayout?: ViewProps['onLayout'];
}

export function FormField({
  label,
  required,
  error,
  trailing,
  containerOnLayout,
  style,
  editable = true,
  ...props
}: FormFieldProps) {
  const dark = useColorScheme() === 'dark';

  const colors = {
    text: dark ? '#F4F4F5' : '#18181B',
    border: dark ? '#3F3F46' : '#E4E4E7',
    placeholder: dark ? '#A1A1AA' : '#71717A',
    background: dark ? '#18181B' : '#FFFFFF',
    disabled: dark ? '#27272A' : '#F4F4F5',
    error: dark ? '#FCA5A5' : '#B91C1C',
  };

  return (
    <View style={styles.container} onLayout={containerOnLayout}>
      <Text style={[styles.label, { color: colors.text }]}>
        {label}
        {required && <Text style={{ color: colors.error }}> *</Text>}
      </Text>

      <View
        style={[
          styles.inputContainer,
          {
            borderColor: error ? colors.error : colors.border,
            backgroundColor: editable ? colors.background : colors.disabled,
          },
        ]}
      >
        <TextInput
          {...props}
          editable={editable}
          accessibilityLabel={label}
          placeholderTextColor={colors.placeholder}
          style={[
            styles.input,
            { color: colors.text },
            props.multiline && styles.multiline,
            style,
          ]}
        />

        {trailing}
      </View>

      {error && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.error }]}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontSize: 15,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  error: {
    fontSize: 12,
    lineHeight: 17,
  },
});
