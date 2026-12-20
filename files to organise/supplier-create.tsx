
// import { useRouter } from 'expo-router';
// import { useSQLiteContext } from 'expo-sqlite';
// import { ArrowLeft } from 'lucide-react-native';
// import { useRef, useState } from 'react';
// import {
//   ActivityIndicator,
//   Keyboard,
//   KeyboardAvoidingView,
//   Platform,
//   Pressable,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   View,
// } from 'react-native';
// import type { TextInputProps } from 'react-native';
// import { SafeAreaView } from 'react-native-safe-area-context';

// import { colors } from '../../src/features/dashboard/dashboard.styles';
// import { createSupplier } from '../../src/features/suppliers/suppliers.repository';

// interface SupplierForm {
//   name: string;
//   phone: string;
//   email: string;
//   gstin: string;
//   address: string;
//   notes: string;
// }

// type FormErrors = Partial<Record<keyof SupplierForm, string>>;

// const INITIAL_FORM: SupplierForm = {
//   name: '',
//   phone: '',
//   email: '',
//   gstin: '',
//   address: '',
//   notes: '',
// };

// interface FieldProps extends TextInputProps {
//   label: string;
//   required?: boolean;
//   error?: string | undefined;
// }

// function Field({
//   label,
//   required,
//   error,
//   multiline,
//   ...props
// }: FieldProps) {
//   return (
//     <View style={styles.field}>
//       <Text style={styles.label}>
//         {label}
//         {required && (
//           <Text style={styles.required}> *</Text>
//         )}
//       </Text>

//       <TextInput
//         {...props}
//         accessibilityLabel={label}
//         multiline={multiline}
//         placeholderTextColor={colors.secondary}
//         style={[
//           styles.input,
//           multiline && styles.multiline,
//           error && styles.invalidInput,
//         ]}
//       />

//       {error && (
//         <Text
//           accessibilityLiveRegion="polite"
//           style={styles.fieldError}
//         >
//           {error}
//         </Text>
//       )}
//     </View>
//   );
// }

// function validate(form: SupplierForm): FormErrors {
//   const errors: FormErrors = {};

//   if (!form.name.trim()) {
//     errors.name = 'Supplier name is required.';
//   }

//   const email = form.email.trim();

//   if (
//     email &&
//     !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
//   ) {
//     errors.email = 'Enter a valid email address.';
//   }

//   return errors;
// }

// export default function CreateSupplierScreen() {
//   const db = useSQLiteContext();
//   const router = useRouter();

//   const [form, setForm] = useState<SupplierForm>(INITIAL_FORM);
//   const [errors, setErrors] = useState<FormErrors>({});
//   const [saving, setSaving] = useState(false);
//   const [saveError, setSaveError] = useState<string | null>(null);

//   const submitting = useRef(false);

//   const updateField = (
//     field: keyof SupplierForm,
//     value: string,
//   ) => {
//     setForm((current) => ({
//       ...current,
//       [field]: value,
//     }));

//     setErrors((current) => {
//       if (!current[field]) return current;

//       const next = { ...current };
//       delete next[field];

//       return next;
//     });

//     setSaveError(null);
//   };

//   const goBack = () => {
//     if (submitting.current) return;

//     if (router.canGoBack()) {
//       router.back();
//     } else {
//       router.replace('/suppliers');
//     }
//   };

//   const save = async () => {
//     if (submitting.current) return;

//     const validationErrors = validate(form);

//     setErrors(validationErrors);
//     setSaveError(null);

//     if (Object.keys(validationErrors).length > 0) {
//       return;
//     }

//     submitting.current = true;
//     setSaving(true);
//     Keyboard.dismiss();

//     try {
//       await createSupplier(db, {
//         name: form.name.trim(),
//         phone: form.phone.trim() || null,
//         email: form.email.trim().toLowerCase() || null,
//         gstin: form.gstin.trim().toUpperCase() || null,
//         address: form.address.trim() || null,
//         notes: form.notes.trim() || null,
//       });
//     } catch {
//       setSaveError('Unable to save supplier. Please try again.');
//       submitting.current = false;
//       setSaving(false);
//       return;
//     }

//     if (router.canGoBack()) {
//       router.back();
//     } else {
//       router.replace('/suppliers');
//     }
//   };

//   return (
//     <SafeAreaView style={styles.page}>
//       <KeyboardAvoidingView
//         style={styles.container}
//         behavior={Platform.OS === 'ios' ? 'padding' : undefined}
//       >
//         <View style={styles.header}>
//           <Pressable
//             accessibilityRole="button"
//             accessibilityLabel="Go back"
//             accessibilityState={{ disabled: saving }}
//             disabled={saving}
//             onPress={goBack}
//             style={styles.backButton}
//           >
//             <ArrowLeft size={22} color={colors.text} />
//           </Pressable>

//           <Text
//             accessibilityRole="header"
//             style={styles.title}
//           >
//             Add Supplier
//           </Text>
//         </View>

//         <ScrollView
//           contentContainerStyle={styles.content}
//           keyboardShouldPersistTaps="handled"
//           keyboardDismissMode="on-drag"
//           showsVerticalScrollIndicator={false}
//         >
//           <Text style={styles.sectionTitle}>
//             Supplier information
//           </Text>

//           <Field
//             label="Supplier name"
//             required
//             placeholder="Enter supplier name"
//             value={form.name}
//             onChangeText={(value) => updateField('name', value)}
//             error={errors.name}
//             autoCapitalize="words"
//             editable={!saving}
//           />

//           <Field
//             label="Phone number"
//             placeholder="Enter phone number"
//             value={form.phone}
//             onChangeText={(value) => updateField('phone', value)}
//             keyboardType="phone-pad"
//             editable={!saving}
//           />

//           <Field
//             label="Email"
//             placeholder="Enter email address"
//             value={form.email}
//             onChangeText={(value) => updateField('email', value)}
//             error={errors.email}
//             keyboardType="email-address"
//             autoCapitalize="none"
//             autoCorrect={false}
//             editable={!saving}
//           />

//           <Field
//             label="GSTIN"
//             placeholder="Enter GSTIN"
//             value={form.gstin}
//             onChangeText={(value) =>
//               updateField('gstin', value.toUpperCase())
//             }
//             autoCapitalize="characters"
//             autoCorrect={false}
//             editable={!saving}
//           />

//           <Field
//             label="Address"
//             placeholder="Enter address"
//             value={form.address}
//             onChangeText={(value) => updateField('address', value)}
//             multiline
//             autoCapitalize="sentences"
//             editable={!saving}
//           />

//           <Field
//             label="Notes"
//             placeholder="Additional notes"
//             value={form.notes}
//             onChangeText={(value) => updateField('notes', value)}
//             multiline
//             editable={!saving}
//           />
//         </ScrollView>

//         <View style={styles.footer}>
//           {saveError && (
//             <Text
//               accessibilityLiveRegion="polite"
//               style={styles.saveError}
//             >
//               {saveError}
//             </Text>
//           )}

//           <Pressable
//             accessibilityRole="button"
//             accessibilityState={{
//               disabled: saving,
//               busy: saving,
//             }}
//             disabled={saving}
//             onPress={() => void save()}
//             style={({ pressed }) => [
//               styles.saveButton,
//               (pressed || saving) && styles.disabled,
//             ]}
//           >
//             {saving && (
//               <ActivityIndicator
//                 size="small"
//                 color={colors.surface}
//               />
//             )}

//             <Text style={styles.saveButtonText}>
//               {saving ? 'Saving...' : 'Save Supplier'}
//             </Text>
//           </Pressable>
//         </View>
//       </KeyboardAvoidingView>
//     </SafeAreaView>
//   );
// }

// const styles = StyleSheet.create({
//   page: {
//     flex: 1,
//     backgroundColor: colors.surface,
//   },
//   container: {
//     flex: 1,
//   },
//   header: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     gap: 8,
//     paddingHorizontal: 12,
//     paddingVertical: 8,
//     borderBottomWidth: StyleSheet.hairlineWidth,
//     borderBottomColor: colors.border,
//   },
//   backButton: {
//     width: 44,
//     height: 44,
//     alignItems: 'center',
//     justifyContent: 'center',
//   },
//   title: {
//     flex: 1,
//     fontSize: 20,
//     fontWeight: '700',
//     color: colors.text,
//   },
//   content: {
//     padding: 16,
//     paddingBottom: 24,
//     gap: 16,
//   },
//   sectionTitle: {
//     fontSize: 15,
//     fontWeight: '600',
//     color: colors.text,
//   },
//   field: {
//     gap: 6,
//   },
//   label: {
//     fontSize: 13,
//     fontWeight: '500',
//     color: colors.text,
//   },
//   required: {
//     color: colors.danger,
//   },
//   input: {
//     minHeight: 46,
//     borderWidth: 1,
//     borderColor: colors.border,
//     borderRadius: 8,
//     backgroundColor: colors.surface,
//     paddingHorizontal: 12,
//     paddingVertical: 10,
//     fontSize: 14,
//     color: colors.text,
//   },
//   multiline: {
//     minHeight: 80,
//     textAlignVertical: 'top',
//   },
//   invalidInput: {
//     borderColor: colors.danger,
//   },
//   fieldError: {
//     fontSize: 12,
//     color: colors.danger,
//   },
//   footer: {
//     padding: 16,
//     gap: 10,
//     borderTopWidth: StyleSheet.hairlineWidth,
//     borderTopColor: colors.border,
//     backgroundColor: colors.surface,
//   },
//   saveError: {
//     color: colors.danger,
//     fontSize: 13,
//     textAlign: 'center',
//   },
//   saveButton: {
//     flexDirection: 'row',
//     alignItems: 'center',
//     justifyContent: 'center',
//     gap: 8,
//     minHeight: 48,
//     paddingHorizontal: 16,
//     borderRadius: 8,
//     backgroundColor: colors.primary,
//   },
//   saveButtonText: {
//     color: colors.surface,
//     fontSize: 14,
//     fontWeight: '600',
//   },
//   disabled: {
//     opacity: 0.65,
//   },
// });
