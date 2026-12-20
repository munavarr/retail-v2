import type { PaymentMethod } from '../sales/sales.types';

export interface PurchaseItemInput {
  productId: number; productName?: string; unitId: number; quantity: number;
  unitCost: number; updatePurchasePrice?: boolean;
}
export interface CreatePurchaseInput {
  purchaseRequestId: string; supplierId?: number | null; supplierInvoiceNumber?: string | null;
  items: PurchaseItemInput[]; payments?: { amount: number; paymentMethod: PaymentMethod; referenceNumber?: string | null; notes?: string | null }[];
  notes?: string | null; purchaseDate?: string;
}
export interface PurchaseHistory { id: number; purchaseNumber: string; supplierName: string | null; purchaseDate: string; totalAmount: number; paidAmount: number; outstandingAmount: number; }
export interface PurchaseHistoryFilters { search?: string; fromDate?: string; toDate?: string; supplierId?: number; }
