export interface Category {
  id: number;
  name: string;
  created_at: string;
}

export interface Unit {
  id: number;
  name: string;
  symbol: string;
  created_at: string;
}

export interface Product {
  id: number;
  name: string;
  sku: string | null;
  barcode: string | null;

  category_id: number | null;
  category_name: string | null;

  unit_id: number;
  secondary_unit_id: number | null;
  secondary_unit_name: string | null;
  secondary_unit_symbol: string | null;
  conversion_rate: number | null;
  secondary_selling_price: number | null;
  track_inventory: 0 | 1;
  unit_name: string;
  unit_symbol: string;

  purchase_price: number;
  selling_price: number;

  reorder_level: number;
  stock_quantity: number;

  is_active: 0 | 1;

  created_at: string;
  updated_at: string;
}

export interface ProductInput {
  name: string;
  sku?: string | null;
  barcode?: string | null;

  categoryId?: number | null;
  unitId: number;

  purchasePrice: number;
  sellingPrice: number;
  secondaryUnitId?: number | null;
  conversionRate?: number | null;
  secondarySellingPrice?: number | null;
  trackInventory?: boolean;

  reorderLevel?: number;
}

export interface CreateProductInput extends ProductInput {
  openingStock?: number;
}

export type UpdateProductInput = ProductInput;

export type ProductStockFilter =
  'all' | 'in-stock' | 'low-stock' | 'out-of-stock';

export interface ProductFilters {
  search?: string;
  categoryId?: number;
  stock?: ProductStockFilter;
  limit?: number;
  offset?: number;
}

export interface ProductSummary {
  total_products: number;
  low_stock: number;
  out_of_stock: number;
}
