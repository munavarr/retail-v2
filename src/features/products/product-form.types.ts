export type ProductStatus = 'active' | 'inactive';

export type ProductFormMode = 'add' | 'edit';

export type TaxPreference = 'none' | 'taxable' | 'exempt';

export interface SelectOption {
  label: string;
  value: string;
}

export interface ProductFormValues {
  // General information
  name: string;
  imageUri: string | null;
  description: string;
  categoryId: string;
  brandId: string;

  // Identification
  sku: string;
  barcode: string;
  hsnCode: string;

  // Units
  primaryUnitId: string;
  secondaryUnitId: string;
  conversionRate: string;

  // Pricing
  purchasePrice: string;
  sellingPrice: string;
  secondarySellingPrice: string;
  mrp: string;
  wholesalePrice: string;
  discount: string;

  // Inventory
  trackInventory: boolean;
  openingStock: string;
  minimumStock: string;
  maximumStock: string;
  stockLocation: string;

  // Tax
  taxPreference: TaxPreference;
  taxRate: string;
  taxInclusive: boolean;

  // Supplier
  supplierId: string;
  supplierProductCode: string;

  // Tracking
  trackBatch: boolean;
  trackExpiry: boolean;
  trackSerial: boolean;

  // Variants
  variantsEnabled: boolean;
  variantAttribute: string;
  variantValues: string;

  // Settings
  status: ProductStatus;
  availableForSale: boolean;
  availableForPurchase: boolean;
  allowDiscount: boolean;
  allowPriceOverride: boolean;
}

export type ProductFormErrors = Partial<
  Record<keyof ProductFormValues, string>
>;

export interface SectionProps {
  values: ProductFormValues;
  update: <K extends keyof ProductFormValues>(
    key: K,
    value: ProductFormValues[K],
  ) => void;
}

export interface ProductFormProps {
  mode: ProductFormMode;
  initialValues?: ProductFormValues;

  categories: SelectOption[];
  brands: SelectOption[];
  units: SelectOption[];
  suppliers: SelectOption[];

  lastCategoryId?: string;
  currentStock?: string;
  hasTransactions?: boolean;

  onSubmit: (
    values: ProductFormValues,
  ) => Promise<void> | void;

  onCancel: () => void;

  onSelectImage?: () => Promise<string | null>;
  onScanBarcode?: () => Promise<string | null>;

  onCreateCategory?: () => Promise<string | null>;
  onCreateBrand?: () => Promise<string | null>;
  onCreateUnit?: () => Promise<string | null>;
}
