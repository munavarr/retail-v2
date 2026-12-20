import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const { createProduct } = await import('../src/features/products/products.repository.ts');
const { createPurchase, getPurchasesHistory } = await import('../src/features/purchases/purchases.repository.ts');

async function setup(t) {
  const db = createDatabase(t); await migrateDatabase(db);
  const productId = await createProduct(db, { name: 'Oil', unitId: 1, purchasePrice: 100, sellingPrice: 200, openingStock: 0 });
  return { db, productId };
}

test('purchase requires supplier for unpaid balance and rolls back', async (t) => {
  const { db, productId } = await setup(t);
  await assert.rejects(createPurchase(db, { purchaseRequestId: 'p-1', items: [{ productId, unitId: 1, quantity: 2, unitCost: 100 }] }), /Supplier/);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) count FROM purchases')).count, 0);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const purchase = await createPurchase(db, { purchaseRequestId: 'p-1', supplierId: 1, items: [{ productId, unitId: 1, quantity: 2, unitCost: 100 }], payments: [{ amount: 100, paymentMethod: 'cash' }] });
  assert.equal(purchase.outstanding, 100);
  assert.equal((await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id=?', [productId])).quantity, 2);
});

test('purchase request is idempotent and secondary unit normalizes inventory cost', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("UPDATE products SET secondary_unit_id=2, conversion_rate=5 WHERE id=?", [productId]);
  const input = { purchaseRequestId: 'p-2', items: [{ productId, unitId: 2, quantity: 2, unitCost: 500, updatePurchasePrice: true }], payments: [{ amount: 1000, paymentMethod: 'upi' }] };
  const first = await createPurchase(db, input); assert.deepEqual(await createPurchase(db, input), first);
  assert.equal((await db.getFirstAsync('SELECT purchase_price FROM products WHERE id=?', [productId])).purchase_price, 100);
  assert.equal((await db.getFirstAsync('SELECT quantity,unit_cost FROM stock_movements WHERE purchase_item_id IS NOT NULL')).quantity, 10);
});

test('rejects conflicting request payloads and zero fractional conversions', async (t) => {
  const { db, productId } = await setup(t);
  const input = { purchaseRequestId: 'conflict', items: [{ productId, unitId: 1, quantity: 1, unitCost: 100 }], payments: [{ amount: 100, paymentMethod: 'cash' }] };
  await createPurchase(db, input);
  await assert.rejects(createPurchase(db, { ...input, items: [{ ...input.items[0], quantity: 2 }] }), /different purchase/);
  await db.runAsync('UPDATE products SET secondary_unit_id=2, conversion_rate=0.0000001 WHERE id=?', [productId]);
  await assert.rejects(createPurchase(db, { purchaseRequestId: 'zero-conversion', items: [{ productId, unitId: 2, quantity: 1, unitCost: 100 }], payments: [{ amount: 100, paymentMethod: 'cash' }] }), /converted quantity/);
});

test('history uses camelCase fields and date filters', async (t) => {
  const { db, productId } = await setup(t);
  await createPurchase(db, { purchaseRequestId: 'dated', purchaseDate: '2024-01-15', items: [{ productId, unitId: 1, quantity: 1, unitCost: 100 }], payments: [{ amount: 100, paymentMethod: 'cash' }] });
  const result = await getPurchasesHistory(db, { fromDate: '2024-01-01', toDate: '2024-01-31' });
  assert.equal(result.purchases.length, 1);
  assert.equal(result.purchases[0].purchaseNumber.startsWith('PUR-'), true);
  assert.equal('purchase_number' in result.purchases[0], false);
});

test('idempotency fingerprint covers purchase metadata, payments, and price opt-in', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const base = { purchaseRequestId: 'fingerprint', supplierId: 1, supplierInvoiceNumber: 'INV-1', purchaseDate: '2024-02-01', notes: 'note', items: [{ productId, unitId: 1, quantity: 1, unitCost: 100, updatePurchasePrice: false }], payments: [{ amount: 100, paymentMethod: 'cash', referenceNumber: 'ref', notes: 'paid' }] };
  await createPurchase(db, base);
  for (const change of [
    { supplierId: null },
    { supplierInvoiceNumber: 'INV-2' }, { purchaseDate: '2024-02-02' }, { notes: 'changed' },
    { payments: [{ amount: 100, paymentMethod: 'upi' }] },
    { items: [{ ...base.items[0], updatePurchasePrice: true }] },
  ]) await assert.rejects(createPurchase(db, { ...base, ...change }), /different purchase/);
});
