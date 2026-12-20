import type { SQLiteDatabase } from 'expo-sqlite';

import type { StockMovement, StockAdjustmentInput } from './inventory.types';

const STOCK_PRECISION = 6;
const roundStock = (value: number): number => Number(value.toFixed(STOCK_PRECISION));

export async function getStockQuantity(
  db: SQLiteDatabase,
  productId: number,
): Promise<number> {
  const result = await db.getFirstAsync<{
    quantity: number;
  }>(
    `
      SELECT COALESCE(SUM(quantity), 0) AS quantity
      FROM stock_movements
      WHERE product_id = ?
    `,
    [productId],
  );

  return roundStock(result?.quantity ?? 0);
}

export async function createStockAdjustment(
  db: SQLiteDatabase,
  input: StockAdjustmentInput,
): Promise<void> {
  if (!input.requestId.trim()) throw new Error('A request ID is required.');
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }
  if (input.type !== 'in' && input.type !== 'out') throw new Error('Invalid adjustment type.');
  const inReasons = ['stock correction', 'found stock', 'other'];
  const outReasons = ['stock correction', 'damaged stock', 'lost stock', 'expired stock', 'other'];
  if (!(input.type === 'in' ? inReasons : outReasons).includes(input.reason)) throw new Error('A valid adjustment reason is required.');
  if (input.reason === 'other' && !input.notes?.trim()) throw new Error('Please specify the adjustment reason.');
  if (!Number.isSafeInteger(input.productId) || !Number.isSafeInteger(input.unitId)) throw new Error('Invalid product or unit.');

  await db.withExclusiveTransactionAsync(async (tx) => {
    const existing = await tx.getFirstAsync<{ product_id: number; quantity: number; reason: string; notes: string | null; adjustment_unit_id: number | null }>('SELECT product_id, quantity, reason, notes, adjustment_unit_id FROM stock_movements WHERE type = \'adjustment\' AND reference_id = ?', [input.requestId]);
    const product = await tx.getFirstAsync<{
      id: number;
      purchase_price: number;
      unit_id: number;
      secondary_unit_id: number | null;
      conversion_rate: number | null;
      track_inventory: number;
    }>(
      `
        SELECT id, purchase_price, unit_id, secondary_unit_id, conversion_rate, track_inventory
        FROM products
        WHERE id = ? AND is_active = 1 AND track_inventory = 1
      `,
      [input.productId],
    );

    if (!product) {
      throw new Error('Product not found or inventory tracking is disabled.');
    }
    const isPrimary = input.unitId === product.unit_id;
    const isSecondary = input.unitId === product.secondary_unit_id;
    if (!isPrimary && !isSecondary) throw new Error('Unit is not configured for this product.');
    const conversionRate = product.conversion_rate;
    if (isSecondary && (conversionRate == null || !Number.isFinite(conversionRate) || conversionRate <= 0)) throw new Error('Invalid product conversion rate.');
    const primaryQuantity = Number((input.quantity * (isPrimary ? 1 : conversionRate!)).toFixed(6));
    if (!Number.isFinite(primaryQuantity) || primaryQuantity <= 0) throw new Error('Invalid converted quantity.');
    const quantity = input.type === 'in' ? primaryQuantity : -primaryQuantity;
    if (existing) {
      const expectedNotes = input.notes?.trim() || null;
      if (existing.product_id !== input.productId || roundStock(existing.quantity) !== quantity || existing.reason !== input.reason || existing.notes !== expectedNotes || (existing.adjustment_unit_id != null && existing.adjustment_unit_id !== input.unitId)) {
        throw new Error('Request ID was already used for a different adjustment.');
      }
      return;
    }
    const currentStock = await getStockQuantity(tx, input.productId);

    if (roundStock(currentStock + quantity) < 0) {
      throw new Error('Insufficient stock.');
    }

    await tx.runAsync(
      `
        INSERT INTO stock_movements (
          product_id,
          type,
          quantity,
          unit_cost,
          reason,
          notes,
          reference_id,
          adjustment_unit_id
        )
        VALUES (?, 'adjustment', ?, ?, ?, ?, ?, ?)
      `,
      [
        input.productId,
        quantity,
        product.purchase_price,
        input.reason,
        input.notes?.trim() || null,
        input.requestId,
        input.unitId,
      ],
    );
  });
}

/** @deprecated Use createStockAdjustment. */
export async function adjustStock(
  db: SQLiteDatabase,
  input: { productId: number; direction: 'increase' | 'decrease'; quantity: number; reason: string; notes?: string },
): Promise<void> {
  const product = await db.getFirstAsync<{ unit_id: number }>('SELECT unit_id FROM products WHERE id = ?', [input.productId]);
  const reasonMap: Record<string, StockAdjustmentInput['reason']> = {
    'Stock count correction': 'stock correction', Damage: 'damaged stock', Loss: 'lost stock', Other: 'other',
  };
  await createStockAdjustment(db, {
    requestId: `legacy-${Date.now()}-${Math.random()}`,
    productId: input.productId,
    type: input.direction === 'increase' ? 'in' : 'out',
    unitId: product?.unit_id ?? 0,
    quantity: input.quantity,
    reason: reasonMap[input.reason] ?? 'other',
    notes: input.notes,
  });
}

export async function getStockMovements(
  db: SQLiteDatabase,
  productId: number,
  limit = 50,
  offset = 0,
): Promise<StockMovement[]> {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new Error('Invalid pagination parameters.');
  }

  return db.getAllAsync<StockMovement>(
    `
      SELECT *
      FROM stock_movements
      WHERE product_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET ?
    `,
    [productId, limit, offset],
  );
}
