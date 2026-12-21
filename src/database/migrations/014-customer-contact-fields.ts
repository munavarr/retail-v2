import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateCustomerContactFields(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(customers)');
  if (!columns.some((column) => column.name === 'email')) {
    await db.execAsync('ALTER TABLE customers ADD COLUMN email TEXT');
  }
  if (!columns.some((column) => column.name === 'gstin')) {
    await db.execAsync('ALTER TABLE customers ADD COLUMN gstin TEXT');
  }
  await db.execAsync(
    'CREATE INDEX IF NOT EXISTS idx_customers_active_name ON customers(is_active, name COLLATE NOCASE, id)',
  );
}
