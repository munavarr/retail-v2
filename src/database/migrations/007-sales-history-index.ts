import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateSalesHistoryIndex(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('CREATE INDEX IF NOT EXISTS idx_sale_payments_method_sale ON sale_payments(payment_method, sale_id)');
}
