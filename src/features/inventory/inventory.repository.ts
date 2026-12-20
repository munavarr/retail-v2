import type { SQLiteDatabase } from 'expo-sqlite';

import type { StockMovement, StockAdjustmentInput } from './inventory.types';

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

  return result?.quantity ?? 0;
}

export async function adjustStock(
  db: SQLiteDatabase,
  input: StockAdjustmentInput,
): Promise<void> {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }

  if (input.direction !== 'increase' && input.direction !== 'decrease') {
    throw new Error('Invalid adjustment direction.');
  }

  const reasons = ['Stock count correction', 'Damage', 'Loss', 'Other'];

  if (!reasons.includes(input.reason)) {
    throw new Error('A valid adjustment reason is required.');
  }

  if (input.reason === 'Other' && !input.notes?.trim()) {
    throw new Error('Please specify the adjustment reason.');
  }

  const quantity =
    input.direction === 'increase' ? input.quantity : -input.quantity;

  await db.withExclusiveTransactionAsync(async (tx) => {
    const product = await tx.getFirstAsync<{
      id: number;
      purchase_price: number;
    }>(
      `
        SELECT id, purchase_price
        FROM products
        WHERE id = ? AND is_active = 1
      `,
      [input.productId],
    );

    if (!product) {
      throw new Error('Product not found.');
    }

    const currentStock = await getStockQuantity(tx, input.productId);

    if (currentStock + quantity < 0) {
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
          notes
        )
        VALUES (?, 'adjustment', ?, ?, ?, ?)
      `,
      [
        input.productId,
        quantity,
        product.purchase_price,
        input.reason,
        input.notes?.trim() || null,
      ],
    );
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
