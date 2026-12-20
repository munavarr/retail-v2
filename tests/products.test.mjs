import assert from 'node:assert/strict';
import test from 'node:test';

import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const {
  createProduct,
  getProductById,
  getProducts,
  updateProduct,
  archiveProduct,
} = await import('../src/features/products/products.repository.ts');
const { adjustStock, getStockQuantity } =
  await import('../src/features/inventory/inventory.repository.ts');

const product = {
  name: 'Test product',
  sku: 'TEST-1',
  unitId: 1,
  purchasePrice: 125,
  sellingPrice: 250,
  reorderLevel: 2,
};

test('product and inventory repositories retain their behavior on the migrated database', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const id = await createProduct(db, { ...product, openingStock: 5 });
  assert.equal((await getProductById(db, id)).stock_quantity, 5);
  assert.equal((await getProducts(db, { search: 'TEST-1' })).length, 1);
  await assert.rejects(
    createProduct(db, { ...product, openingStock: 3 }),
    /UNIQUE constraint/,
  );
  assert.equal((await getProducts(db)).length, 1);
  assert.equal(await getStockQuantity(db, id), 5);
  await assert.rejects(
    updateProduct(db, id, { ...product, unitId: 2 }),
    /unit cannot be changed/,
  );
  await assert.rejects(archiveProduct(db, id), /zero stock/);
  await adjustStock(db, {
    productId: id,
    quantity: 4,
    direction: 'decrease',
    reason: 'Stock count correction',
  });
  assert.equal((await getProducts(db, { stock: 'low-stock' })).length, 1);
  await assert.rejects(
    adjustStock(db, {
      productId: id,
      quantity: 2,
      direction: 'decrease',
      reason: 'Loss',
    }),
    /Insufficient stock/,
  );
  assert.equal(await getStockQuantity(db, id), 1);
  await adjustStock(db, {
    productId: id,
    quantity: 1,
    direction: 'decrease',
    reason: 'Loss',
  });
  await archiveProduct(db, id);
  assert.equal((await getProducts(db)).length, 0);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('product creation rolls back if opening stock cannot be recorded', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  await db.execAsync(`
    CREATE TRIGGER simulate_stock_failure BEFORE INSERT ON stock_movements
    BEGIN SELECT RAISE(ABORT, 'Simulated stock failure'); END;
  `);
  await assert.rejects(
    createProduct(db, { ...product, openingStock: 5 }),
    /Simulated stock failure/,
  );
  assert.equal((await getProducts(db)).length, 0);
});

test('unit conversion changes are locked after stock movements and sales', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const id = await createProduct(db, { ...product, secondaryUnitId: 2, conversionRate: 10, openingStock: 1 });
  await assert.rejects(updateProduct(db, id, { ...product, secondaryUnitId: 3, conversionRate: 20 }), /cannot be changed/);
  const noStockId = await createProduct(db, { ...product, sku: 'TEST-2', secondaryUnitId: 2, conversionRate: 10 });
  await db.runAsync("INSERT INTO sales (invoice_number, subtotal, total) VALUES ('INV-TEST', 250, 250)");
  const sale = await db.getFirstAsync('SELECT id FROM sales WHERE invoice_number = \'INV-TEST\'');
  await db.runAsync('INSERT INTO sale_items (sale_id, product_id, product_name, unit_name, quantity, unit_price, unit_cost, total) VALUES (?, ?, ?, ?, 1, 250, 125, 250)', [sale.id, noStockId, product.name, 'Piece']);
  await assert.rejects(updateProduct(db, noStockId, { ...product, sku: 'TEST-2', secondaryUnitId: 3, conversionRate: 20 }), /sales exist/);
});

test('paged stock lookups preserve search, ordering, zero stock and stock filters', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const inputs = [
    { name: 'alpha', openingStock: 5 },
    { name: 'Beta', openingStock: 1 },
    { name: 'gamma', openingStock: 0 },
    { name: 'Service', trackInventory: false },
  ];
  const ids = [];
  for (const [index, input] of inputs.entries()) {
    ids.push(await createProduct(db, { ...product, sku: `PAGE-${index}`, ...input }));
  }
  const all = await getProducts(db);
  assert.deepEqual(all.map(row => row.id), ids);
  assert.deepEqual(all.map(row => row.stock_quantity), [5, 1, 0, 0]);
  assert.deepEqual((await getProducts(db, { limit: 2, offset: 2 })).map(row => row.id), ids.slice(2));
  assert.deepEqual((await getProducts(db, { search: 'PAGE-1' })).map(row => row.id), [ids[1]]);
  assert.deepEqual((await getProducts(db, { stock: 'in-stock' })).map(row => row.id), ids.slice(0, 2));
  assert.deepEqual((await getProducts(db, { stock: 'low-stock' })).map(row => row.id), [ids[1]]);
  assert.deepEqual((await getProducts(db, { stock: 'out-of-stock' })).map(row => row.id), [ids[2]]);
  await adjustStock(db, { productId: ids[0], quantity: 4, direction: 'decrease', reason: 'Stock count correction' });
  assert.equal((await getProductById(db, ids[0])).stock_quantity, 1);
  assert.deepEqual((await getProducts(db, { stock: 'low-stock' })).map(row => row.id), ids.slice(0, 2));
});
