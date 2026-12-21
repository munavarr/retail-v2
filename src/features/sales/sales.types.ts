import type { Product } from '../products/products.types';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'bank_transfer' | 'other';

export interface SaleHistory {
  id: number;
  invoiceNumber: string;
  customerName: string | null;
  saleDate: string;
  totalAmount: number;
  paymentMethod: PaymentMethod | null;
}

export interface SaleHistoryFilters {
  search?: string;
  fromDate?: string;
  toDate?: string;
  paymentMethod?: PaymentMethod;
}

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
  customerId: number | null;
  customerName: string;
  items: SaleCartItem[];
}

export type SaleProduct = Product;
export interface CreateSaleInput { saleRequestId: string; customerId?: number | null; customerName?: string; items: SaleCartItem[]; paymentMethod: PaymentMethod; }
