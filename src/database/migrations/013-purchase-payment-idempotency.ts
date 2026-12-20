import type { SQLiteDatabase } from 'expo-sqlite';

export async function migratePurchasePaymentIdempotency(
  db: SQLiteDatabase,
): Promise<void> {
  await db.execAsync(`
    ALTER TABLE purchase_payments ADD COLUMN payment_request_id TEXT;
    CREATE UNIQUE INDEX idx_purchase_payments_request_id
      ON purchase_payments(payment_request_id)
      WHERE payment_request_id IS NOT NULL;
  `);
}
