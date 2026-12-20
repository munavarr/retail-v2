import type { Product } from '../products/products.types';

export interface SaleCartItem {
  productId: number;
  productName: string;
  unit: string;
  sellingUnitId: number;
  conversionRate: number;
  quantity: number;
  primaryQuantity: number;
  trackInventory: boolean;
  sellingPricePaise: number;
  lineTotalPaise: number;
  availableQuantity: number;
}

export interface SaleCartState {
  customerName: string;
  items: SaleCartItem[];
}

export type SaleProduct = Product;
