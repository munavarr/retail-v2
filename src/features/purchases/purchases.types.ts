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
export interface PurchaseDetails { purchase: PurchaseRow; items: PurchaseItemRow[]; payments: PurchasePaymentRow[]; }
export interface PurchaseRow { id: number; purchase_number: string; purchase_request_id: string; total: number; purchase_date: string; [key: string]: unknown; }
export interface PurchaseItemRow { id: number; purchase_id: number; product_id: number; product_name: string; unit_name: string; quantity: number; unit_cost: number; total: number; [key: string]: unknown; }
export interface PurchasePaymentRow { id: number; purchase_id: number; amount: number; payment_method: PaymentMethod; reference_number: string | null; notes: string | null; [key: string]: unknown; }

export interface OutstandingSupplierBalance {
  supplierId: number;
  supplierName: string;
  outstandingAmount: number;
  outstandingInvoiceCount: number;
}
export interface OutstandingSummary {
  outstandingAmount: number;
  outstandingSupplierCount: number;
  outstandingInvoiceCount: number;
}
export interface OutstandingPurchase {
  id: number;
  purchaseNumber: string;
  supplierInvoiceNumber: string | null;
  purchaseDate: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  paymentStatus: 'unpaid' | 'partially_paid';
}
export interface RecordPurchasePaymentInput {
  paymentRequestId: string;
  purchaseId: number;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string | null;
  notes?: string | null;
}
export interface RecordedPurchasePayment {
  id: number;
  purchaseId: number;
  amount: number;
  outstandingAmount: number;
}
export interface PurchasePaymentHistory {
  id: number;
  paymentRequestId: string | null;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  notes: string | null;
  paymentDate: string;
}
