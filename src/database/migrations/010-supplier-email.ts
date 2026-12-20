import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateSupplierEmail(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(suppliers)');
  if (!columns.some((column) => column.name === 'email')) {
    await db.execAsync('ALTER TABLE suppliers ADD COLUMN email TEXT');
  }
  if (!columns.some((column) => column.name === 'gstin')) {
    await db.execAsync('ALTER TABLE suppliers ADD COLUMN gstin TEXT');
  }
}
