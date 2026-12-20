export type StockMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'adjustment';

export type StockAdjustmentType = 'in' | 'out';

export type StockAdjustmentReason =
  | 'stock correction'
  | 'found stock'
  | 'damaged stock'
  | 'lost stock'
  | 'expired stock'
  | 'other';

export interface StockMovement {
  id: number;
  product_id: number;
  type: StockMovementType;
  quantity: number;
  unit_cost: number | null;
  reason: string | null;
  notes: string | null;
  reference_id: string | null;
  created_at: string;
}

export interface StockAdjustmentInput {
  requestId: string;
  productId: number;
  type: StockAdjustmentType;
  unitId: number;
  quantity: number;
  reason: StockAdjustmentReason;
  notes?: string | null;
}
