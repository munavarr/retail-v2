import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateSaleRequestFingerprint(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(sales)');
  if (!columns.some((column) => column.name === 'sale_request_fingerprint')) {
    await db.execAsync('ALTER TABLE sales ADD COLUMN sale_request_fingerprint TEXT');
  }
}
