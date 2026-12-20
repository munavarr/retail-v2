import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateSalesSnapshots(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    ALTER TABLE sales ADD COLUMN customer_name_snapshot TEXT;
    ALTER TABLE sale_items ADD COLUMN selling_unit_id INTEGER;
    ALTER TABLE sale_items ADD COLUMN conversion_rate REAL NOT NULL DEFAULT 1;
    ALTER TABLE sale_items ADD COLUMN primary_quantity REAL NOT NULL DEFAULT 0;
  `);
  await db.execAsync(`UPDATE sale_items SET primary_quantity = quantity WHERE primary_quantity = 0`);
}
