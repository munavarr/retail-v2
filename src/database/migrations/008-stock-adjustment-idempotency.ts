import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateStockAdjustmentIdempotency(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_adjustment_request
      ON stock_movements(reference_id)
      WHERE type = 'adjustment' AND reference_id IS NOT NULL;
  `);
}
