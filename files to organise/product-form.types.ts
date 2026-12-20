export interface ProductForm {
  name: string;
  categoryId: string;
  brand: string;
  description: string;
  imageUri: string;

  primaryUnit: string;
  secondaryUnit: string;
  conversionFactor: string;

  purchasePrice: string;
  sellingPrice: string;
  discount: string;

  trackInventory: boolean;
  openingStock: string;
  lowStockThreshold: string;
  stockLocation: string;

  sku: string;
  barcode: string;
  hsnCode: string;

  taxPreference: 'none' | 'taxable' | 'exempt';
  taxRate: string;
  taxInclusive: boolean;

  supplierId: string;
  supplierProductCode: string;

  trackBatch: boolean;
  trackExpiry: boolean;
  trackSerial: boolean;

  variantsEnabled: boolean;
  variantAttribute: string;
  variantValues: string;

  isActive: boolean;
  availableForSale: boolean;
  availableForPurchase: boolean;
  allowDiscount: boolean;
  allowPriceOverride: boolean;
}

export interface Option {
  label: string;
  value: string;
}

export interface SectionProps {
  values: ProductForm;
  update: <K extends keyof ProductForm>(
    key: K,
    value: ProductForm[K],
  ) => void;
}