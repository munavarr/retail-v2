import type { SQLiteDatabase } from 'expo-sqlite';

export async function migratePurchaseSnapshots(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    ALTER TABLE purchases ADD COLUMN purchase_request_id TEXT;
    ALTER TABLE purchases ADD COLUMN supplier_name_snapshot TEXT;
    ALTER TABLE purchase_items ADD COLUMN purchase_unit_id INTEGER REFERENCES units(id);
    ALTER TABLE purchase_items ADD COLUMN conversion_rate REAL NOT NULL DEFAULT 1;
    ALTER TABLE purchase_items ADD COLUMN primary_quantity REAL NOT NULL DEFAULT 0;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_purchases_request_id
      ON purchases(purchase_request_id) WHERE purchase_request_id IS NOT NULL;
  `);
  await db.execAsync('UPDATE purchase_items SET primary_quantity = quantity WHERE primary_quantity = 0');
}
