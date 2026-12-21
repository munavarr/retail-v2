import { useDeferredValue, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, ChevronDown, Plus, X } from 'lucide-react-native';
import { useReducedMotion } from '../../../hooks/useReducedMotion';

import type { SelectOption } from '../product-form.types';

interface FormSelectProps {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  onCreate?: () => void;
}

export function FormSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Select',
  emptyOptionLabel = 'Clear selection',
  required = false,
  disabled = false,
  error,
  onCreate,
}: FormSelectProps) {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');

  const dark = useColorScheme() === 'dark';

  const colors = {
    background: dark ? '#18181B' : '#FFFFFF',
    text: dark ? '#F4F4F5' : '#18181B',
    secondary: dark ? '#A1A1AA' : '#71717A',
    border: dark ? '#3F3F46' : '#E4E4E7',
    surface: dark ? '#27272A' : '#F4F4F5',
    error: dark ? '#FCA5A5' : '#B91C1C',
  };

  const selected = options.find((option) => option.value === value);

  const deferredSearch = useDeferredValue(search.trim().toLowerCase());
  const filteredOptions = useMemo(() => options.filter((option) =>
    option.label.toLowerCase().includes(deferredSearch),
  ), [deferredSearch, options]);

  function close() {
    setVisible(false);
  }

  function select(nextValue: string) {
    onChange(nextValue);
    close();
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: colors.text }]}>
        {label}
        {required && <Text style={{ color: colors.error }}> *</Text>}
      </Text>

      <Pressable
        disabled={disabled}
        onPress={() => { setSearch(''); setVisible(true); }}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${selected?.label ?? placeholder}`}
        accessibilityState={{ disabled }}
        style={({pressed}) => [
          styles.trigger,
          pressed && { opacity: 0.68 },
          {
            borderColor: error ? colors.error : colors.border,
            backgroundColor: disabled ? colors.surface : colors.background,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.value,
            {
              color: selected ? colors.text : colors.secondary,
            },
          ]}
        >
          {selected?.label ?? placeholder}
        </Text>

        <ChevronDown size={16} color={colors.secondary} />
      </Pressable>

      {error && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.error, { color: colors.error }]}
        >
          {error}
        </Text>
      )}

      <Modal
        visible={visible}
        animationType={reducedMotion ? 'none' : 'slide'}
        onRequestClose={close}
        presentationStyle="pageSheet"
      >
        <SafeAreaView
          style={[styles.modal, { backgroundColor: colors.background }]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>
              Select {label.toLowerCase()}
            </Text>

            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel="Close selector"
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <X size={22} color={colors.text} />
            </Pressable>
          </View>

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            accessibilityLabel={`Search ${label.toLowerCase()}`}
            placeholderTextColor={colors.secondary}
            autoCorrect={false}
            style={[
              styles.search,
              {
                color: colors.text,
                borderColor: colors.border,
              },
            ]}
          />

          {!required && value !== '' && (
            <Pressable
              onPress={() => select('')}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <Text style={{ color: colors.secondary }}>{emptyOptionLabel}</Text>
            </Pressable>
          )}

          {onCreate && (
            <Pressable
              onPress={() => {
                close();
                onCreate();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <Plus size={18} color={colors.text} />

              <Text style={[styles.optionText, { color: colors.text }]}>
                Create new {label.toLowerCase()}
              </Text>
            </Pressable>
          )}

          <FlatList
            data={filteredOptions}
            keyExtractor={(item) => item.value}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                onPress={() => select(item.value)}
                accessibilityRole="button"
                accessibilityState={{
                  selected: item.value === value,
                }}
                style={({ pressed }) => [
                  styles.option,
                  pressed && styles.pressed,
                  {
                    borderBottomColor: colors.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.optionText, { color: colors.text }]}>
                  {item.label}
                </Text>

                {item.value === value && (
                  <Check size={18} color={colors.text} />
                )}
              </Pressable>
            )}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: colors.secondary }]}>
                No options available
              </Text>
            }
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.68 },
  container: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  trigger: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  value: {
    flex: 1,
    fontSize: 14,
  },
  error: {
    fontSize: 12,
    lineHeight: 17,
  },
  modal: {
    flex: 1,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
  },
  iconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 48,
    paddingHorizontal: 12,
    marginBottom: 12,
    fontSize: 15,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingVertical: 12,
  },
  optionText: {
    flex: 1,
    fontSize: 15,
  },
  empty: {
    textAlign: 'center',
    paddingVertical: 32,
    fontSize: 14,
  },
});
