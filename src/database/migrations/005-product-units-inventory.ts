import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateProductUnitsInventory(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(products)');
  const names = new Set(columns.map((column) => column.name));
  const additions = [
    !names.has('secondary_unit_id') && `ALTER TABLE products ADD COLUMN secondary_unit_id INTEGER REFERENCES units(id)`,
    !names.has('conversion_rate') && `ALTER TABLE products ADD COLUMN conversion_rate REAL`,
    !names.has('secondary_selling_price') && `ALTER TABLE products ADD COLUMN secondary_selling_price INTEGER`,
    !names.has('track_inventory') && `ALTER TABLE products ADD COLUMN track_inventory INTEGER NOT NULL DEFAULT 1 CHECK (track_inventory IN (0, 1))`,
  ].filter((sql): sql is string => Boolean(sql));
  for (const sql of additions) await db.execAsync(sql);
}
