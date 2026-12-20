export type StockMovementType =
  | 'opening'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'adjustment';

export type StockAdjustmentDirection = 'increase' | 'decrease';

export type StockAdjustmentReason =
  'Stock count correction' | 'Damage' | 'Loss' | 'Other';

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
  productId: number;
  direction: StockAdjustmentDirection;
  quantity: number;
  reason: StockAdjustmentReason;
  notes?: string;
}
