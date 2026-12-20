import type { Product } from '../products/products.types';

export interface SaleCartItem {
  productId: number;
  productName: string;
  unit: string;
  quantity: number;
  sellingPricePaise: number;
  lineTotalPaise: number;
  availableQuantity: number;
}

export interface SaleCartState {
  customerName: string;
  items: SaleCartItem[];
}

export type SaleProduct = Product;
