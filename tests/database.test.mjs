import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createDatabase, snapshot } from './helpers/database.mjs';

const { migrateDatabase, migrateProductsInventory } =
  await import('../src/database/migrations/index.ts');
const { DATABASE_VERSION, SCHEMA_V1 } =
  await import('../src/database/schema.ts');
const { getDatabaseRevision } = await import('../src/database/revision.ts');

test('fresh database migrates completely and subsequent launches do no schema work', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  assert.equal(
    (await db.getFirstAsync('PRAGMA user_version')).user_version,
    DATABASE_VERSION,
  );
  assert.equal((await db.getFirstAsync('PRAGMA foreign_keys')).foreign_keys, 1);
  assert.equal(
    (await db.getFirstAsync('SELECT COUNT(*) AS count FROM units')).count,
    14,
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
  const productColumns = await db.getAllAsync('PRAGMA table_info(products)');
  assert.deepEqual(productColumns.filter((column) => ['secondary_unit_id', 'conversion_rate', 'secondary_selling_price', 'track_inventory'].includes(column.name)).map((column) => [column.name, column.notnull, column.dflt_value]), [
    ['secondary_unit_id', 0, null], ['conversion_rate', 0, null], ['secondary_selling_price', 0, null], ['track_inventory', 1, '1'],
  ]);
  const before = await snapshot(db);
  db.statements.length = 0;
  let transactions = 0;
  const transaction = db.withExclusiveTransactionAsync;
  db.withExclusiveTransactionAsync = async (callback) => {
    transactions += 1;
    return transaction(callback);
  };
  await migrateDatabase(db);
  assert.deepEqual(await snapshot(db), before);
  assert.equal(db.statements.length, 1); // Connection PRAGMAs only.
  assert.equal(transactions, 0);
});

test('freshness checks detect local writes and committed writes on other connections', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'retail-revision-'));
  const path = join(directory, 'test.db');
  const reader = new DatabaseSync(path);
  const writer = new DatabaseSync(path);
  t.after(() => { writer.close(); reader.close(); rmSync(directory, { recursive: true }); });
  reader.exec('PRAGMA journal_mode = WAL; CREATE TABLE items (id INTEGER PRIMARY KEY, quantity INTEGER);');
  const db = { getFirstAsync: async (sql) => reader.prepare(sql).get() };
  const initial = await getDatabaseRevision(db);
  assert.equal(await getDatabaseRevision(db), initial);
  reader.exec('INSERT INTO items VALUES (1, 10)');
  const local = await getDatabaseRevision(db);
  assert.notEqual(local, initial);
  writer.exec('BEGIN; UPDATE items SET quantity = 9 WHERE id = 1;');
  assert.equal(await getDatabaseRevision(db), local);
  writer.exec('COMMIT');
  const committed = await getDatabaseRevision(db);
  assert.notEqual(committed, local);
  writer.exec('BEGIN; UPDATE items SET quantity = 8 WHERE id = 1; ROLLBACK;');
  assert.equal(await getDatabaseRevision(db), committed);
});

for (const version of [1, 2, 3]) {
  test(`version ${version} upgrades without changing existing business records`, async (t) => {
    const db = createDatabase(t);
    await db.execAsync(SCHEMA_V1);
    await db.execAsync(`
      PRAGMA user_version = ${version};
      INSERT INTO products (id, name, sku, unit_id, purchase_price, selling_price, reorder_level)
      VALUES (7, 'Existing product', 'SKU-7', 1, 100, 150, 3);
      INSERT INTO stock_movements (id, product_id, type, quantity, unit_cost)
      VALUES (9, 7, 'opening', 8, 100);
      UPDATE settings SET value = 'Existing shop' WHERE key = 'shop_name';
      UPDATE units SET symbol = 'custom' WHERE name = 'Piece';
      INSERT INTO customers (name, phone) VALUES ('Existing customer', '123');
    `);
    if (version === 3) await migrateProductsInventory(db);
    const before = (await db.getFirstAsync('SELECT name, sku, unit_id, purchase_price, selling_price, reorder_level FROM products WHERE id = 7'));
    await migrateDatabase(db);
    assert.deepEqual((await db.getFirstAsync('SELECT name, sku, unit_id, purchase_price, selling_price, reorder_level FROM products WHERE id = 7')), before);
    assert.equal(
      (await db.getFirstAsync('PRAGMA user_version')).user_version,
      DATABASE_VERSION,
    );
    const product = await db.getFirstAsync('SELECT secondary_unit_id, conversion_rate, secondary_selling_price, track_inventory FROM products WHERE id = 7');
    assert.deepEqual({ ...product }, { secondary_unit_id: null, conversion_rate: null, secondary_selling_price: null, track_inventory: 1 });
    assert.equal(
      (
        await db.getFirstAsync(
          'SELECT quantity FROM product_stock WHERE product_id = 7',
        )
      ).quantity,
      8,
    );
    assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
    await assert.rejects(
      db.execAsync('UPDATE stock_movements SET quantity = 1 WHERE id = 9'),
      /cannot be modified/,
    );
    await assert.rejects(
      db.execAsync('DELETE FROM stock_movements WHERE id = 9'),
      /cannot be deleted/,
    );
    await assert.rejects(
      db.execAsync(
        "INSERT INTO stock_movements (product_id, type, quantity) VALUES (7, 'sale', -9)",
      ),
      /Insufficient stock/,
    );
  });
}

test('legacy stock migration preserves references, balances, timestamps, and reorder levels', async (t) => {
  const db = createDatabase(t);
  await db.execAsync(SCHEMA_V1);
  await db.execAsync(`
    PRAGMA user_version = 2;
    ALTER TABLE products RENAME COLUMN reorder_level TO low_stock_threshold;
    INSERT INTO products (id, name, unit_id, selling_price, low_stock_threshold)
    VALUES (7, 'Legacy product', 1, 200, 4);
    INSERT INTO sales (id, invoice_number, subtotal, total) VALUES (1, 'INV-1', 200, 200);
    INSERT INTO sale_items (id, sale_id, product_id, product_name, unit_name, quantity, unit_price, unit_cost, total)
    VALUES (1, 1, 7, 'Legacy product', 'Piece', 1, 200, 100, 200);
    DROP VIEW product_stock;
    DROP TABLE stock_movements;
    CREATE TABLE stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id),
      sale_item_id INTEGER REFERENCES sale_items(id),
      purchase_item_id INTEGER REFERENCES purchase_items(id),
      type TEXT NOT NULL,
      quantity REAL NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO stock_movements (id, product_id, sale_item_id, type, quantity, notes, created_at)
    VALUES (1, 7, NULL, 'opening', 10, NULL, '2025-01-01 00:00:00'),
           (2, 7, 1, 'sale', 2, NULL, '2025-01-02 00:00:00'),
           (3, 7, 1, 'sale_reversal', 1, NULL, '2025-01-03 00:00:00'),
           (4, 7, NULL, 'adjustment', -1, 'Stock count correction', '2025-01-04 00:00:00');
  `);
  await migrateDatabase(db);
  const movements = await db.getAllAsync(
    'SELECT * FROM stock_movements ORDER BY id',
  );
  assert.deepEqual(
    movements.map(({ id, type, quantity }) => [id, type, quantity]),
    [
      [1, 'opening', 10],
      [2, 'sale', -2],
      [3, 'sale_return', 1],
      [4, 'adjustment', -1],
    ],
  );
  assert.equal(movements[1].sale_item_id, 1);
  assert.equal(movements[2].created_at, '2025-01-03 00:00:00');
  assert.equal(movements[3].notes, 'Stock count correction');
  assert.equal(movements[3].reason, 'Stock count correction');
  assert.equal(
    (
      await db.getFirstAsync(
        'SELECT quantity FROM product_stock WHERE product_id = 7',
      )
    ).quantity,
    8,
  );
  assert.equal(
    (await db.getFirstAsync('SELECT reorder_level FROM products WHERE id = 7'))
      .reorder_level,
    4,
  );
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('failed migration rolls back schema, records, and version so it can be retried', async (t) => {
  const db = createDatabase(t);
  await db.execAsync(SCHEMA_V1);
  await db.execAsync('PRAGMA user_version = 3');
  const before = await snapshot(db);
  const execAsync = db.execAsync;
  db.execAsync = async (sql) => {
    if (/PRAGMA user_version = 4/.test(sql))
      throw new Error('Simulated write failure');
    return execAsync(sql);
  };
  await assert.rejects(migrateDatabase(db), /Simulated write failure/);
  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 3);
  assert.deepEqual(await snapshot(db), before);
  db.execAsync = execAsync;
  await migrateDatabase(db);
  assert.equal(
    (await db.getFirstAsync('PRAGMA user_version')).user_version,
    DATABASE_VERSION,
  );
});

test('newer databases are rejected without changing schema, records, or version', async (t) => {
  const db = createDatabase(t);
  await db.execAsync(SCHEMA_V1);
  await db.execAsync(`PRAGMA user_version = ${DATABASE_VERSION + 1}`);
  const before = await snapshot(db);
  await assert.rejects(migrateDatabase(db), /newer than supported/);
  assert.deepEqual(await snapshot(db), before);
  assert.equal(
    (await db.getFirstAsync('PRAGMA user_version')).user_version,
    DATABASE_VERSION + 1,
  );
});
