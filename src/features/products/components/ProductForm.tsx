import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Barcode,
  Boxes,
  CircleCheck,
  ImagePlus,
  IndianRupee,
  Package,
  Ruler,
  ScanBarcode,
  X,
} from 'lucide-react-native';

import { FormField } from './FormField';
import { FormSection } from './FormSection';
import { FormSelect } from './FormSelect';

import type {
  ProductFormErrors,
  ProductFormProps,
  ProductFormValues,
} from '../product-form.types';

import {
  calculateMarkup,
  calculateProfit,
  calculateSellingPrice,
  createProductFormValues,
  formatCalculatedValue,
  validateProductForm,
} from '../product-form.utils';

type SectionKey =
  'basic' | 'identification' | 'units' | 'pricing' | 'stock' | 'status';

export function ProductForm({
  mode,
  initialValues,
  categories,
  brands,
  units,
  currentStock,
  hasTransactions = false,
  onSubmit,
  onCancel,
  onSelectImage,
  onScanBarcode,
  onCreateCategory,
  onCreateBrand,
  onCreateUnit,
}: ProductFormProps) {
  const dark = useColorScheme() === 'dark';

  const colors = {
    background: dark ? '#09090B' : '#FFFFFF',
    text: dark ? '#F4F4F5' : '#18181B',
    secondary: dark ? '#A1A1AA' : '#71717A',
    border: dark ? '#3F3F46' : '#E4E4E7',
    surface: dark ? '#18181B' : '#F4F4F5',
    primary: dark ? '#F4F4F5' : '#18181B',
    primaryText: dark ? '#18181B' : '#FFFFFF',
    success: dark ? '#86EFAC' : '#15803D',
    error: dark ? '#FCA5A5' : '#B91C1C',
  };

  const isEdit = mode === 'edit';
  const unitsLocked = isEdit && hasTransactions;

  const [values, setValues] = useState<ProductFormValues>(
    () =>
      initialValues ??
      createProductFormValues(
        units.find((unit) => unit.value === 'pcs')?.value ?? '',
      ),
  );
  const lastPricingInputRef = useRef<'sellingPrice' | 'markup'>('sellingPrice');
  const [originalValues, setOriginalValues] = useState(() =>
    JSON.stringify(values),
  );

  const [errors, setErrors] = useState<ProductFormErrors>({});

  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);

  const [actionPending, setActionPending] = useState(false);
  const actionPendingRef = useRef(false);
  const scrollOffsetRef = useRef(0);
  const viewportHeightRef = useRef(0);
  const requiredFieldRef = useRef({ y: 0, height: 0, ready: false });
  const [showSaveButton, setShowSaveButton] = useState(false);

  const lastRequiredField = mode === 'add' && values.trackInventory
    ? 'openingStock'
    : 'sellingPrice';

  function updateSaveVisibility() {
    const field = requiredFieldRef.current;
    const visible = field.ready && viewportHeightRef.current > 0 &&
      scrollOffsetRef.current + viewportHeightRef.current >= field.y + field.height;
    setShowSaveButton((current) => (current === visible ? current : visible));
  }

  function onRequiredFieldLayout(event: LayoutChangeEvent) {
    const { y, height } = event.nativeEvent.layout;
    requiredFieldRef.current = { y, height, ready: true };
    updateSaveVisibility();
  }

  function onScroll(event: { nativeEvent: { contentOffset: { y: number } } }) {
    scrollOffsetRef.current = event.nativeEvent.contentOffset.y;
    updateSaveVisibility();
  }

  useEffect(() => {
    requiredFieldRef.current = { y: 0, height: 0, ready: false };
    setShowSaveButton(false);
  }, [lastRequiredField]);

  const [expanded, setExpanded] = useState<Record<SectionKey, boolean>>({
    basic: true,
    identification: false,
    units: true,
    pricing: true,
    stock: mode === 'add' && values.trackInventory,
    status: false,
  });

  useEffect(() => {
    setExpanded((previous) => {
      const shouldExpandUnits = Boolean(values.secondaryUnitId);
      const shouldExpandStock = mode === 'add' && values.trackInventory;
      if ((!shouldExpandUnits || previous.units) && (!shouldExpandStock || previous.stock)) {
        return previous;
      }
      return {
        ...previous,
        units: previous.units || shouldExpandUnits,
        stock: previous.stock || shouldExpandStock,
      };
    });
  }, [mode, values.secondaryUnitId, values.trackInventory]);

  const markup = calculateMarkup(
    values.purchasePrice,
    values.sellingPrice,
  );
  const profit = calculateProfit(values.purchasePrice, values.sellingPrice);

  const isDirty = JSON.stringify(values) !== originalValues;

  function updateField<K extends keyof ProductFormValues>(
    field: K,
    value: ProductFormValues[K],
  ) {
    setValues((previous) => ({
      ...previous,
      [field]: value,
    }));

    setErrors((previous) => ({
      ...previous,
      [field]: undefined,
    }));
  }

  function updatePricingField(
    field: 'purchasePrice' | 'sellingPrice' | 'markup',
    value: string,
  ) {
    if (field !== 'purchasePrice') {
      lastPricingInputRef.current = field;
    }

    setValues((previous) => {
      if (field === 'sellingPrice') {
        return {
          ...previous,
          sellingPrice: value,
          markup: formatCalculatedValue(
            calculateMarkup(previous.purchasePrice, value),
          ),
        };
      }

      if (field === 'markup') {
        return {
          ...previous,
          markup: value,
          sellingPrice: formatCalculatedValue(
            calculateSellingPrice(previous.purchasePrice, value),
          ),
        };
      }

      const nextValues = { ...previous, purchasePrice: value };

      if (lastPricingInputRef.current === 'markup') {
        nextValues.sellingPrice = formatCalculatedValue(
          calculateSellingPrice(value, previous.markup),
        );
      } else {
        nextValues.markup = formatCalculatedValue(
          calculateMarkup(value, previous.sellingPrice),
        );
      }

      return nextValues;
    });

    setErrors((previous) => ({
      ...previous,
      purchasePrice: undefined,
      sellingPrice: undefined,
      markup: undefined,
    }));
  }

  function toggleSection(section: SectionKey) {
    const containsLastRequired =
      (section === 'pricing' && lastRequiredField === 'sellingPrice') ||
      (section === 'stock' && lastRequiredField === 'openingStock');
    if (containsLastRequired && expanded[section]) {
      requiredFieldRef.current = { y: 0, height: 0, ready: false };
      setShowSaveButton(false);
    }
    setExpanded((previous) => ({
      ...previous,
      [section]: !previous[section],
    }));
  }

  function sectionHasError(fields: (keyof ProductFormValues)[]) {
    return fields.some((field) => Boolean(errors[field]));
  }

  function handleCancel() {
    if (submittingRef.current || actionPendingRef.current) {
      return;
    }

    if (!isDirty) {
      onCancel();
      return;
    }

    Alert.alert('Discard changes?', 'Your unsaved changes will be lost.', [
      {
        text: 'Keep editing',
        style: 'cancel',
      },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: onCancel,
      },
    ]);
  }

  async function runFieldAction(
    field: keyof Pick<
      ProductFormValues,
      | 'imageUri'
      | 'barcode'
      | 'categoryId'
      | 'brandId'
      | 'primaryUnitId'
      | 'secondaryUnitId'
    >,
    action?: () => Promise<string | null>,
  ) {
    if (!action || actionPendingRef.current || submittingRef.current) {
      return;
    }

    actionPendingRef.current = true;
    setActionPending(true);

    try {
      const result = await action();

      if (result !== null) {
        updateField(field, result);
      }
    } catch {
      Alert.alert('Unable to complete action', 'Try again.');
    } finally {
      actionPendingRef.current = false;
      setActionPending(false);
    }
  }

  async function handleSubmit() {
    if (submittingRef.current || actionPendingRef.current) {
      return;
    }

    const normalizedValues: ProductFormValues = {
      ...values,
      name: values.name.trim(),
      description: values.description.trim(),
      sku: values.sku.trim(),
      barcode: values.barcode.trim(),
      hsnCode: values.hsnCode.trim(),

      conversionRate: values.secondaryUnitId
        ? values.conversionRate.trim()
        : '',

      purchasePrice: values.purchasePrice.trim(),
      sellingPrice: values.sellingPrice.trim(),
      markup: values.markup.trim(),

      openingStock: values.trackInventory ? values.openingStock.trim() : '0',

      minimumStock: values.trackInventory ? values.minimumStock.trim() : '',

      maximumStock: values.trackInventory ? values.maximumStock.trim() : '',
    };

    const validationErrors = validateProductForm(normalizedValues, mode);

    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setExpanded((previous) => ({
        ...previous,

        basic: previous.basic || Boolean(validationErrors.name),

        identification:
          previous.identification ||
          Boolean(
            validationErrors.sku ||
            validationErrors.barcode ||
            validationErrors.hsnCode,
          ),

        units:
          previous.units ||
          Boolean(
            validationErrors.primaryUnitId ||
            validationErrors.secondaryUnitId ||
            validationErrors.conversionRate,
          ),

        pricing:
          previous.pricing ||
          Boolean(
            validationErrors.purchasePrice ||
            validationErrors.sellingPrice ||
            validationErrors.markup,
          ),

        stock:
          previous.stock ||
          Boolean(
            validationErrors.openingStock ||
            validationErrors.minimumStock ||
            validationErrors.maximumStock,
          ),
      }));

      Alert.alert(
        'Check product details',
        'Correct the highlighted fields.',
      );

      return;
    }

    submittingRef.current = true;
    setSaving(true);

    try {
      await onSubmit(normalizedValues);

      setOriginalValues(JSON.stringify(normalizedValues));

      setValues(normalizedValues);
    } catch {
      Alert.alert('Unable to save product', 'Try again.');
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  const busy = saving || actionPending;

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      {/* Header */}

      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={handleCancel}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.68 }]}
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>

        <Text style={[styles.screenTitle, { color: colors.text }]}>
          {isEdit ? 'Edit product' : 'Add product'}
        </Text>

        <Pressable
          onPress={handleCancel}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cancelButton, pressed && { opacity: 0.68 }]}
        >
          <Text style={[styles.cancelText, { color: colors.secondary }]}>
            Cancel
          </Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onLayout={(event) => {
            viewportHeightRef.current = event.nativeEvent.layout.height;
            updateSaveVisibility();
          }}
        >
          {/* Basic information */}

          <FormSection
            title="Basic information"
            description="Name, image, category and brand"
            icon={<Package size={20} color={colors.secondary} />}
            expanded={expanded.basic}
            onToggle={() => toggleSection('basic')}
            hasError={sectionHasError(['name'])}
          >
            <View style={styles.imageRow}>
              <View>
                <Pressable
                  disabled={!onSelectImage || busy}
                  onPress={() => runFieldAction('imageUri', onSelectImage)}
                  accessibilityRole="button"
                  accessibilityLabel="Select product image"
                  accessibilityState={{
                    disabled: !onSelectImage || busy,
                  }}
                  style={({ pressed }) => [[
                    styles.imagePicker,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ], pressed && { opacity: 0.68 }]}
                >
                  {values.imageUri ? (
                    <Image
                      source={{ uri: values.imageUri }}
                      style={styles.productImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <ImagePlus size={26} color={colors.secondary} />
                  )}
                </Pressable>

                {values.imageUri && (
                  <Pressable
                    disabled={busy}
                    onPress={() => updateField('imageUri', null)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove product image"
                    style={({ pressed }) => [[
                      styles.removeImage,
                      {
                        backgroundColor: colors.primary,
                      },
                    ], pressed && { opacity: 0.68 }]}
                  >
                    <X size={14} color={colors.primaryText} />
                  </Pressable>
                )}
              </View>

              <View style={styles.flex}>
                <Text style={[styles.fieldTitle, { color: colors.text }]}>
                  Product image
                </Text>

                <Text style={[styles.helperText, { color: colors.secondary }]}>
                  Optional
                </Text>
              </View>
            </View>

            <FormField
              label="Product name"
              required
              value={values.name}
              onChangeText={(value) => updateField('name', value)}
              autoCapitalize="sentences"
              error={errors.name}
              editable={!busy}
            />

            <View style={styles.row}>
              <FormSelect
                label="Category"
                value={values.categoryId}
                options={categories}
                onChange={(value) => updateField('categoryId', value)}
                disabled={busy}
                onCreate={
                  onCreateCategory
                    ? () => runFieldAction('categoryId', onCreateCategory)
                    : undefined
                }
              />

              <FormSelect
                label="Brand"
                value={values.brandId}
                options={brands}
                onChange={(value) => updateField('brandId', value)}
                disabled={busy}
                onCreate={
                  onCreateBrand
                    ? () => runFieldAction('brandId', onCreateBrand)
                    : undefined
                }
              />
            </View>

            <FormField
              label="Description"
              value={values.description}
              onChangeText={(value) => updateField('description', value)}
              multiline
              editable={!busy}
            />
          </FormSection>

          {/* Identification */}

          <FormSection
            title="Identification"
            description="SKU, barcode, HSN code"
            icon={<Barcode size={20} color={colors.secondary} />}
            expanded={expanded.identification}
            onToggle={() => toggleSection('identification')}
          >
            <FormField
              label="SKU"
              value={values.sku}
              onChangeText={(value) => updateField('sku', value)}
              placeholder="Auto-generated if empty"
              autoCapitalize="characters"
              autoCorrect={false}
              error={errors.sku}
              editable={!busy}
            />

            <FormField
              label="Barcode"
              value={values.barcode}
              onChangeText={(value) => updateField('barcode', value)}
              autoCapitalize="none"
              autoCorrect={false}
              error={errors.barcode}
              editable={!busy}
              trailing={
                <Pressable
                  disabled={!onScanBarcode || busy}
                  onPress={() => runFieldAction('barcode', onScanBarcode)}
                  accessibilityRole="button"
                  accessibilityLabel="Scan barcode"
                  accessibilityState={{
                    disabled: !onScanBarcode || busy,
                  }}
                  style={({ pressed }) => [[
                    styles.iconButton,
                    {
                      opacity: onScanBarcode ? 1 : 0.4,
                    },
                  ], pressed && { opacity: 0.68 }]}
                >
                  <ScanBarcode size={22} color={colors.secondary} />
                </Pressable>
              }
            />

            <FormField
              label="HSN code"
              value={values.hsnCode}
              onChangeText={(value) => updateField('hsnCode', value)}
              keyboardType="number-pad"
              editable={!busy}
            />
          </FormSection>

          {/* Units */}

          <FormSection
            title="Units"
            description="Primary and secondary units"
            icon={<Ruler size={20} color={colors.secondary} />}
            expanded={expanded.units}
            onToggle={() => toggleSection('units')}
            hasError={sectionHasError([
              'primaryUnitId',
              'secondaryUnitId',
              'conversionRate',
            ])}
          >
            <FormSelect
              label="Primary unit"
              required
              value={values.primaryUnitId}
              options={units}
              onChange={(value) => updateField('primaryUnitId', value)}
              error={errors.primaryUnitId}
              disabled={unitsLocked || busy}
              onCreate={
                onCreateUnit
                  ? () => runFieldAction('primaryUnitId', onCreateUnit)
                  : undefined
              }
            />

            <FormSelect
              label="Secondary unit"
              value={values.secondaryUnitId}
              options={units.filter(
                (unit) => unit.value !== values.primaryUnitId,
              )}
              onChange={(value) => {
                updateField('secondaryUnitId', value);

                if (!value) {
                  updateField('conversionRate', '');
                }
              }}
              placeholder="None"
              emptyOptionLabel="None"
              error={errors.secondaryUnitId}
              disabled={unitsLocked || busy}
              onCreate={
                onCreateUnit
                  ? () => runFieldAction('secondaryUnitId', onCreateUnit)
                  : undefined
              }
            />

            {values.secondaryUnitId !== '' && (
              <>
                <FormField
                  label="Conversion rate"
                  required
                  value={values.conversionRate}
                  onChangeText={(value) => updateField('conversionRate', value)}
                  placeholder="e.g. 100"
                  keyboardType="decimal-pad"
                  error={errors.conversionRate}
                  editable={!unitsLocked && !busy}
                />

                <Text style={[styles.helperText, { color: colors.secondary }]}>
                  1{' '}
                  {units.find((unit) => unit.value === values.secondaryUnitId)
                    ?.label ?? 'secondary unit'}
                  {' = '}
                  {values.conversionRate || '…'}{' '}
                  {units.find((unit) => unit.value === values.primaryUnitId)
                    ?.label ?? 'primary units'}
                </Text>
              </>
            )}

            {unitsLocked && (
              <Text style={[styles.helperText, { color: colors.secondary }]}>
                Units cannot be changed after inventory transactions have been
                recorded.
              </Text>
            )}
          </FormSection>

          {/* Pricing */}

          <FormSection
            title="Pricing"
            description="Purchase and selling prices"
            icon={<IndianRupee size={20} color={colors.secondary} />}
            expanded={expanded.pricing}
            onToggle={() => toggleSection('pricing')}
            hasError={sectionHasError([
              'purchasePrice',
              'sellingPrice',
              'markup',
            ])}
          >
            <View style={styles.row}>
              <FormField
                label="Purchase price (₹)"
                value={values.purchasePrice}
                onChangeText={(value) => updatePricingField('purchasePrice', value)}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={errors.purchasePrice}
                editable={!busy}
                containerOnLayout={lastRequiredField === 'sellingPrice' ? onRequiredFieldLayout : undefined}
              />

              <FormField
                label="Selling price (₹)"
                required
                value={values.sellingPrice}
                onChangeText={(value) => updatePricingField('sellingPrice', value)}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={errors.sellingPrice}
                editable={!busy}
                containerOnLayout={lastRequiredField === 'sellingPrice' ? onRequiredFieldLayout : undefined}
              />
            </View>

            <View style={styles.row}>
              <FormField
                label="Markup (%)"
                value={values.markup}
                onChangeText={(value) => updatePricingField('markup', value)}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={errors.markup}
                editable={!busy}
              />

              <FormField
                label="Profit (₹)"
                value={formatCalculatedValue(profit)}
                editable={false}
              />
            </View>

            <Text style={[styles.helperText, { color: colors.secondary }]}>
              All prices are per primary unit.
            </Text>

            {markup !== null && (
              <View
                style={[styles.marginRow, { backgroundColor: colors.surface }]}
              >
                <Text style={[styles.helperText, { color: colors.secondary }]}>
                  Calculated markup
                </Text>

                <Text
                  style={[
                    styles.marginValue,
                    {
                      color: markup >= 0 ? colors.success : colors.error,
                    },
                  ]}
                >
                  {markup.toFixed(2)}%
                </Text>
              </View>
            )}
          </FormSection>

          {/* Tax — deferred */}

          {/* Stock */}

          <FormSection
            title="Stock"
            description="Inventory and stock thresholds"
            icon={<Boxes size={20} color={colors.secondary} />}
            expanded={expanded.stock}
            onToggle={() => toggleSection('stock')}
            hasError={sectionHasError([
              'openingStock',
              'minimumStock',
              'maximumStock',
            ])}
          >
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={[styles.fieldTitle, { color: colors.text }]}>
                  Track inventory
                </Text>

              </View>

              <Switch
                value={values.trackInventory}
                disabled={unitsLocked || busy}
                onValueChange={(value) => updateField('trackInventory', value)}
                accessibilityLabel="Track inventory"
                trackColor={{
                  false: colors.border,
                  true: '#22C55E',
                }}
              />
            </View>

            {values.trackInventory && (
              <>
                <FormField
                  label="Opening stock"
                  value={values.openingStock}
                  onChangeText={(value) => updateField('openingStock', value)}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  editable={!isEdit && !busy}
                  error={errors.openingStock}
                  containerOnLayout={lastRequiredField === 'openingStock' ? onRequiredFieldLayout : undefined}
                />

                {isEdit && currentStock !== undefined && (
                  <FormField
                    label="Current stock"
                    value={currentStock}
                    editable={false}
                  />
                )}

                <View style={styles.row}>
                  <FormField
                    label="Minimum stock"
                    value={values.minimumStock}
                    onChangeText={(value) => updateField('minimumStock', value)}
                    placeholder="Optional"
                    keyboardType="decimal-pad"
                    error={errors.minimumStock}
                    editable={!busy}
                  />

                  <FormField
                    label="Maximum stock"
                    value={values.maximumStock}
                    onChangeText={(value) => updateField('maximumStock', value)}
                    placeholder="Optional"
                    keyboardType="decimal-pad"
                    error={errors.maximumStock}
                    editable={!busy}
                  />
                </View>
              </>
            )}
          </FormSection>

          {/* Location — deferred */}

          {/* Additional details — deferred */}

          {/* Status */}

          <FormSection
            title="Status"
            description={values.status === 'active' ? 'Active' : 'Inactive'}
            icon={<CircleCheck size={20} color={colors.secondary} />}
            expanded={expanded.status}
            onToggle={() => toggleSection('status')}
          >
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text style={[styles.fieldTitle, { color: colors.text }]}>
                  Active product
                </Text>

              </View>

              <Switch
                value={values.status === 'active'}
                disabled={busy}
                onValueChange={(value) =>
                  updateField('status', value ? 'active' : 'inactive')
                }
                accessibilityLabel="Active product"
                trackColor={{
                  false: colors.border,
                  true: '#22C55E',
                }}
              />
            </View>
          </FormSection>
        </ScrollView>

        {/* Persistent footer */}

        <View
          style={[
            styles.footer,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
            },
          ]}
        >
          <Pressable
            pointerEvents={showSaveButton ? 'auto' : 'none'}
            accessibilityElementsHidden={!showSaveButton}
            importantForAccessibility={showSaveButton ? 'auto' : 'no-hide-descendants'}
            disabled={busy}
            onPress={handleSubmit}
            accessibilityRole="button"
            accessibilityState={{
              disabled: busy,
              busy: saving,
            }}
            style={({ pressed }) => [
              styles.saveButton,
              {
                backgroundColor: colors.primary,
                opacity: showSaveButton ? (busy ? 0.6 : pressed ? 0.85 : 1) : 0,
              },
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <Text style={[styles.saveText, { color: colors.primaryText }]}>
                {isEdit ? 'Save changes' : 'Save product'}
              </Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  screenTitle: {
    flex: 1,
    fontSize: 19,
    fontWeight: '600',
  },
  cancelButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '500',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  imageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  imagePicker: {
    width: 84,
    height: 84,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  productImage: {
    width: '100%',
    height: '100%',
  },
  removeImage: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldTitle: {
    fontSize: 14,
    fontWeight: '500',
  },
  helperText: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  marginRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  marginValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 48,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  saveButton: {
    minHeight: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
