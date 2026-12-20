import type { SQLiteDatabase } from 'expo-sqlite';

export async function migratePurchaseIdempotency(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('ALTER TABLE purchases ADD COLUMN purchase_request_fingerprint TEXT');
}
