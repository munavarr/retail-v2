import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const { createProduct } = await import('../src/features/products/products.repository.ts');
const {
  createPurchase,
  getOutstandingPurchasesBySupplier,
  getOutstandingSummary,
  getOutstandingSupplierBalances,
  getPurchasePaymentHistory,
  getPurchasesHistory,
  recordPurchasePayment,
} = await import('../src/features/purchases/purchases.repository.ts');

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

test('outstanding balances track partial payments and full settlement', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const purchase = await createPurchase(db, {
    purchaseRequestId: 'outstanding-1',
    supplierId: 1,
    items: [{ productId, unitId: 1, quantity: 3, unitCost: 100 }],
  });
  const partial = await recordPurchasePayment(db, {
    paymentRequestId: 'payment-1',
    purchaseId: purchase.id,
    amount: 125,
    paymentMethod: 'bank_transfer',
  });
  assert.equal(partial.outstandingAmount, 175);
  assert.deepEqual(await getOutstandingSummary(db), {
    outstandingAmount: 175,
    outstandingSupplierCount: 1,
    outstandingInvoiceCount: 1,
  });
  assert.equal(
    (await getOutstandingSupplierBalances(db, 'acm')).suppliers[0]
      .outstandingAmount,
    175,
  );
  assert.equal(
    (await getOutstandingPurchasesBySupplier(db, 1))[0].paymentStatus,
    'partially_paid',
  );
  const settled = await recordPurchasePayment(db, {
    paymentRequestId: 'payment-2',
    purchaseId: purchase.id,
    amount: 175,
    paymentMethod: 'cash',
  });
  assert.equal(settled.outstandingAmount, 0);
  assert.equal((await getOutstandingSummary(db)).outstandingInvoiceCount, 0);
  assert.equal((await getPurchasePaymentHistory(db, purchase.id)).length, 2);
});

test('payment requests reject invalid and excessive amounts and are idempotent', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const purchase = await createPurchase(db, {
    purchaseRequestId: 'outstanding-2',
    supplierId: 1,
    items: [{ productId, unitId: 1, quantity: 1, unitCost: 100 }],
  });
  for (const amount of [0, -1, 101]) {
    await assert.rejects(
      recordPurchasePayment(db, {
        paymentRequestId: `invalid-${amount}`,
        purchaseId: purchase.id,
        amount,
        paymentMethod: 'cash',
      }),
      /positive integer|outstanding balance/,
    );
  }
  const input = {
    paymentRequestId: 'same-payment',
    purchaseId: purchase.id,
    amount: 40,
    paymentMethod: 'upi',
  };
  const first = await recordPurchasePayment(db, input);
  assert.deepEqual(await recordPurchasePayment(db, input), first);
  await assert.rejects(
    recordPurchasePayment(db, { ...input, amount: 41 }),
    /different payment/,
  );
  assert.equal((await getPurchasePaymentHistory(db, purchase.id)).length, 1);
});

test('concurrent payments serialize against the latest outstanding balance', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const purchase = await createPurchase(db, {
    purchaseRequestId: 'outstanding-3',
    supplierId: 1,
    items: [{ productId, unitId: 1, quantity: 1, unitCost: 100 }],
  });
  let transactionTail = Promise.resolve();
  const serializedDb = {
    ...db,
    withExclusiveTransactionAsync(callback) {
      const run = transactionTail.then(() =>
        db.withExclusiveTransactionAsync(callback),
      );
      transactionTail = run.catch(() => undefined);
      return run;
    },
  };
  const results = await Promise.allSettled([
    recordPurchasePayment(serializedDb, {
      paymentRequestId: 'race-1',
      purchaseId: purchase.id,
      amount: 75,
      paymentMethod: 'cash',
    }),
    recordPurchasePayment(serializedDb, {
      paymentRequestId: 'race-2',
      purchaseId: purchase.id,
      amount: 75,
      paymentMethod: 'cash',
    }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [
    'fulfilled',
    'rejected',
  ]);
  assert.equal((await getPurchasePaymentHistory(db, purchase.id)).length, 1);
  assert.equal((await getOutstandingSummary(db)).outstandingAmount, 25);
});

test('failed payment insert rolls back and leaves history intact', async (t) => {
  const { db, productId } = await setup(t);
  await db.runAsync("INSERT INTO suppliers (name) VALUES ('Acme')");
  const purchase = await createPurchase(db, {
    purchaseRequestId: 'outstanding-4',
    supplierId: 1,
    items: [{ productId, unitId: 1, quantity: 1, unitCost: 100 }],
  });
  await db.execAsync(`CREATE TRIGGER fail_payment BEFORE INSERT ON purchase_payments
    WHEN NEW.payment_request_id='fail-payment'
    BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`);
  await assert.rejects(
    recordPurchasePayment(db, {
      paymentRequestId: 'fail-payment',
      purchaseId: purchase.id,
      amount: 50,
      paymentMethod: 'cash',
    }),
    /simulated failure/,
  );
  assert.deepEqual(await getPurchasePaymentHistory(db, purchase.id), []);
  assert.equal((await getOutstandingSummary(db)).outstandingAmount, 100);
});
