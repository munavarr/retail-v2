import type {
  ProductFormErrors,
  ProductFormMode,
  ProductFormValues,
} from './product-form.types';

export function createProductFormValues(primaryUnitId = ''): ProductFormValues {
  return {
    name: '',
    imageUri: null,
    description: '',
    categoryId: '',
    brandId: '',

    sku: '',
    barcode: '',
    hsnCode: '',

    primaryUnitId,
    secondaryUnitId: '',
    conversionRate: '',

    purchasePrice: '',
    sellingPrice: '',
    secondarySellingPrice: '',
    mrp: '',
    wholesalePrice: '',
    discount: '',
    trackInventory: true,
    openingStock: '0',
    minimumStock: '',
    maximumStock: '',
    stockLocation: '',

    taxPreference: 'none',
    taxRate: '',
    taxInclusive: false,
    supplierId: '',
    supplierProductCode: '',
    trackBatch: false,
    trackExpiry: false,
    trackSerial: false,
    variantsEnabled: false,
    variantAttribute: '',
    variantValues: '',
    availableForSale: true,
    availableForPurchase: true,
    allowDiscount: true,
    allowPriceOverride: false,

    status: 'active',
  };
}

export function validateProductForm(
  values: ProductFormValues,
  mode: ProductFormMode,
): ProductFormErrors {
  const errors: ProductFormErrors = {};

  if (!values.name.trim()) {
    errors.name = 'Product name is required.';
  }

  if (!values.primaryUnitId) {
    errors.primaryUnitId = 'Select a primary unit.';
  }

  function validateNumber(
    field: keyof ProductFormValues,
    label: string,
    required = false,
    decimalPlaces?: number,
  ) {
    const value = String(values[field] ?? '').trim();

    if (!value) {
      if (required) {
        errors[field] = `${label} is required.`;
      }

      return;
    }

    if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
      errors[field] = `Enter a valid ${label.toLowerCase()}.`;
      return;
    }

    if (
      decimalPlaces !== undefined &&
      (value.split('.')[1]?.length ?? 0) > decimalPlaces
    ) {
      errors[field] = `Use at most ${decimalPlaces} decimal places.`;
    }
  }

  validateNumber('purchasePrice', 'Purchase price', false, 2);
  validateNumber('sellingPrice', 'Selling price', true, 2);
  validateNumber('secondarySellingPrice', 'Secondary selling price', false, 2);
  validateNumber('mrp', 'MRP', false, 2);
  validateNumber('wholesalePrice', 'Wholesale price', false, 2);

  if (values.secondaryUnitId) {
    if (values.secondaryUnitId === values.primaryUnitId) {
      errors.secondaryUnitId = 'Secondary unit must differ from primary unit.';
    }

    validateNumber('conversionRate', 'Conversion rate', true);

    if (!errors.conversionRate && Number(values.conversionRate) <= 0) {
      errors.conversionRate = 'Conversion rate must be greater than zero.';
    }
  }

  if (values.trackInventory) {
    if (mode === 'add') {
      validateNumber('openingStock', 'Opening stock', true);
    }

    validateNumber('minimumStock', 'Minimum stock');
    validateNumber('maximumStock', 'Maximum stock');

    if (
      values.minimumStock !== '' &&
      values.maximumStock !== '' &&
      !errors.minimumStock &&
      !errors.maximumStock &&
      Number(values.minimumStock) > Number(values.maximumStock)
    ) {
      errors.maximumStock = 'Maximum stock cannot be below minimum stock.';
    }
  }

  return errors;
}

export function calculateGrossMargin(
  purchasePrice: string,
  sellingPrice: string,
): number | null {
  if (!purchasePrice.trim() || !sellingPrice.trim()) {
    return null;
  }

  const cost = Number(purchasePrice);
  const price = Number(sellingPrice);

  if (
    !Number.isFinite(cost) ||
    !Number.isFinite(price) ||
    cost < 0 ||
    price <= 0
  ) {
    return null;
  }

  return ((price - cost) / price) * 100;
}
