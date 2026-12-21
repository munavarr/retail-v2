import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateCustomerPayments(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sale_payments)');
  if (!columns.some((column) => column.name === 'payment_request_id')) {
    await db.execAsync('ALTER TABLE sale_payments ADD COLUMN payment_request_id TEXT');
  }

  await db.execAsync(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_sale_payments_request_id
      ON sale_payments(payment_request_id)
      WHERE payment_request_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_sales_customer
      ON sales(customer_id);
    CREATE INDEX IF NOT EXISTS idx_sale_payments_sale
      ON sale_payments(sale_id);
  `);
}
