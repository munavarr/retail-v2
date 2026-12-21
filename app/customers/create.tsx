import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';

import { useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useSQLiteContext } from 'expo-sqlite';
import { ArrowLeft } from 'lucide-react-native';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '../../src/features/dashboard/dashboard.styles';
import { createCustomer } from '../../src/features/customers/customers.repository';

interface CustomerForm {
  name: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  notes: string;
}

type FormErrors = Partial<Record<keyof CustomerForm, string>>;

const INITIAL_FORM: CustomerForm = {
  name: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  notes: '',
};

interface FieldProps extends TextInputProps {
  label: string;
  required?: boolean;
  error?: string | undefined;
}

function Field({
  label,
  required,
  error,
  multiline,
  ...props
}: FieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required && (
          <Text style={styles.required}> *</Text>
        )}
      </Text>

      <TextInput
        {...props}
        accessibilityLabel={label}
        multiline={multiline}
        placeholderTextColor={colors.secondary}
        style={[
          styles.input,
          multiline && styles.multiline,
          error && styles.invalidInput,
        ]}
      />

      {error && (
        <Text
          accessibilityLiveRegion="polite"
          style={styles.fieldError}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

function validate(form: CustomerForm): FormErrors {
  const errors: FormErrors = {};

  if (!form.name.trim()) {
    errors.name = 'Customer name is required.';
  }

  const email = form.email.trim();

  if (
    email &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    errors.email = 'Enter a valid email address.';
  }

  return errors;
}

export default function CreateCustomerScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  const [form, setForm] = useState<CustomerForm>(INITIAL_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const submitting = useRef(false);
  const disableNavigationProtection = usePreventRemove(saving, () => {
    // Prevent leaving while customer persistence is in progress.
  });

  const updateField = (
    field: keyof CustomerForm,
    value: string,
  ) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));

    setErrors((current) => {
      if (!current[field]) return current;

      const next = { ...current };
      delete next[field];

      return next;
    });

    setSaveError(null);
  };

  const goBack = () => {
    if (submitting.current) return;

    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/customers');
    }
  };

  const save = async () => {
    if (submitting.current) return;

    const validationErrors = validate(form);

    setErrors(validationErrors);
    setSaveError(null);

    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    submitting.current = true;
    setSaving(true);
    Keyboard.dismiss();

    try {
      await createCustomer(db, {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        email: form.email.trim().toLowerCase() || null,
        gstin: form.gstin.trim().toUpperCase() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      });
    } catch {
      setSaveError('Unable to save customer. Try again.');
      submitting.current = false;
      setSaving(false);
      return;
    }

    disableNavigationProtection();
    submitting.current = false;
    setSaving(false);

    router.replace('/customers');
  };

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            accessibilityState={{ disabled: saving }}
            disabled={saving}
            onPress={goBack}
            style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.68 }]}
          >
            <ArrowLeft size={22} color={colors.text} />
          </Pressable>

          <Text
            accessibilityRole="header"
            style={styles.title}
          >
            Add customer
          </Text>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.sectionTitle}>
            Customer information
          </Text>

          <Field
            label="Customer name"
            required
            value={form.name}
            onChangeText={(value) => updateField('name', value)}
            error={errors.name}
            autoCapitalize="words"
            editable={!saving}
          />

          <Field
            label="Phone number"
            placeholder="e.g. 98765 43210"
            value={form.phone}
            onChangeText={(value) => updateField('phone', value)}
            keyboardType="phone-pad"
            editable={!saving}
          />

          <Field
            label="Email"
            placeholder="e.g. name@example.com"
            value={form.email}
            onChangeText={(value) => updateField('email', value)}
            error={errors.email}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!saving}
          />

          <Field
            label="GSTIN"
            placeholder="e.g. 22AAAAA0000A1Z5"
            value={form.gstin}
            onChangeText={(value) =>
              updateField('gstin', value.toUpperCase())
            }
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!saving}
          />

          <Field
            label="Address"
            value={form.address}
            onChangeText={(value) => updateField('address', value)}
            multiline
            autoCapitalize="sentences"
            editable={!saving}
          />

          <Field
            label="Notes"
            value={form.notes}
            onChangeText={(value) => updateField('notes', value)}
            multiline
            editable={!saving}
          />
        </ScrollView>

        <View style={styles.footer}>
          {saveError && (
            <Text
              accessibilityLiveRegion="polite"
              style={styles.saveError}
            >
              {saveError}
            </Text>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              disabled: saving,
              busy: saving,
            }}
            disabled={saving}
            onPress={() => void save()}
            style={({ pressed }) => [
              styles.saveButton,
              (pressed || saving) && styles.disabled,
            ]}
          >
            {saving && (
              <ActivityIndicator
                size="small"
                color={colors.surface}
              />
            )}

            <Text style={styles.saveButtonText}>
              {saving ? 'Saving…' : 'Save customer'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: appColors.background,
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
  content: {
    padding: 16,
    paddingBottom: 24,
    gap: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
  },
  required: {
    color: colors.danger,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  invalidInput: {
    borderColor: colors.danger,
  },
  fieldError: {
    fontSize: 12,
    color: colors.danger,
  },
  footer: {
    padding: 16,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  saveError: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  saveButtonText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.65,
  },
});
