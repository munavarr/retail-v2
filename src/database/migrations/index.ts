import type { SQLiteDatabase } from 'expo-sqlite';

import { DATABASE_VERSION, SCHEMA_V1 } from '../schema';
import { seedUnits } from '../seeds/units';
import { migrateProductsInventory } from './004-products-inventory';
import { migrateProductUnitsInventory } from './005-product-units-inventory';
import { migrateSalesSnapshots } from './006-sales-snapshots';
import { migrateSalesHistoryIndex } from './007-sales-history-index';
import { migrateStockAdjustmentIdempotency } from './008-stock-adjustment-idempotency';
import { migrateStockAdjustmentUnit } from './009-stock-adjustment-unit';
import { migrateSupplierEmail } from './010-supplier-email';
import { migratePurchaseSnapshots } from './011-purchase-snapshots';
import { migratePurchaseIdempotency } from './012-purchase-idempotency';
import { migratePurchasePaymentIdempotency } from './013-purchase-payment-idempotency';
import { migrateCustomerContactFields } from './014-customer-contact-fields';
import { migrateSaleRequestFingerprint } from './015-sale-request-fingerprint';
import { migrateCustomerPayments } from './016-customer-payments';

export { migrateProductsInventory } from './004-products-inventory';

const migrations = [
  {
    version: 1,
    up: (db: SQLiteDatabase) => db.execAsync(SCHEMA_V1),
  },
  {
    // Versions 2 and 3 used an unversioned compatibility migration.
    // Apply it once to every legacy database without renumbering that history.
    version: 4,
    up: async (db: SQLiteDatabase) => {
      await migrateProductsInventory(db);
      await seedUnits(db);
    },
  },
  {
    version: 5,
    up: (db: SQLiteDatabase) => migrateProductUnitsInventory(db),
  },
  { version: 6, up: (db: SQLiteDatabase) => migrateSalesSnapshots(db) },
  { version: 7, up: (db: SQLiteDatabase) => migrateSalesHistoryIndex(db) },
  { version: 8, up: (db: SQLiteDatabase) => migrateStockAdjustmentIdempotency(db) },
  { version: 9, up: (db: SQLiteDatabase) => migrateStockAdjustmentUnit(db) },
  { version: 10, up: (db: SQLiteDatabase) => migrateSupplierEmail(db) },
  { version: 11, up: (db: SQLiteDatabase) => migratePurchaseSnapshots(db) },
  { version: 12, up: (db: SQLiteDatabase) => migratePurchaseIdempotency(db) },
  {
    version: 13,
    up: (db: SQLiteDatabase) => migratePurchasePaymentIdempotency(db),
  },
  { version: 14, up: (db: SQLiteDatabase) => migrateCustomerContactFields(db) },
  { version: 15, up: (db: SQLiteDatabase) => migrateSaleRequestFingerprint(db) },
  { version: 16, up: (db: SQLiteDatabase) => migrateCustomerPayments(db) },
];

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);

  // Normal launches need no writer connection or migration transaction.
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if ((version?.user_version ?? 0) > DATABASE_VERSION) {
    throw new Error('Database version is newer than supported.');
  }
  if (version?.user_version === DATABASE_VERSION) return;

  await db.withExclusiveTransactionAsync(async (txn) => {
    const result = await txn.getFirstAsync<{ user_version: number }>(
      'PRAGMA user_version',
    );
    const currentVersion = result?.user_version ?? 0;

    if (currentVersion > DATABASE_VERSION) {
      throw new Error('Database version is newer than supported.');
    }

    for (const migration of migrations) {
      if (migration.version > currentVersion) {
        await migration.up(txn);
        await txn.execAsync(`PRAGMA user_version = ${migration.version}`);
      }
    }
  });
}
