import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateStockAdjustmentUnit(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(stock_movements)');
  if (!columns.some((column) => column.name === 'adjustment_unit_id')) {
    await db.execAsync('ALTER TABLE stock_movements ADD COLUMN adjustment_unit_id INTEGER REFERENCES units(id)');
  }
}
