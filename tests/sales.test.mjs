import assert from 'node:assert/strict';
import test from 'node:test';
import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const { createProduct, updateProduct } = await import('../src/features/products/products.repository.ts');
const { createCustomer, archiveCustomer, updateCustomer } = await import('../src/features/customers/customers.repository.ts');
const { EMPTY_SALE_CART, setCustomer, clearCustomer } = await import('../src/features/sales/sales.cart.ts');
const { createSale, getSaleReceipt, getSalesHistory } = await import('../src/features/sales/sales.repository.ts');
const { recordSalePayment } = await import('../src/features/sales/customer-payments.repository.ts');
const base = { name: 'Oil', sku: 'OIL-1', unitId: 1, purchasePrice: 100, sellingPrice: 200, secondaryUnitId: 2, conversionRate: 5, secondarySellingPrice: 900, openingStock: 10 };
const item = (productId, sellingUnitId, quantity, price, conversionRate) => ({ productId, productName: 'stale name', unit: 'stale unit', sellingUnitId, conversionRate, quantity, primaryQuantity: 0, trackInventory: true, sellingPricePaise: price, lineTotalPaise: 0, availableQuantity: 0 });

async function setup(t) { const db = createDatabase(t); await migrateDatabase(db); const id = await createProduct(db, base); return { db, id }; }

test('sale request IDs are idempotent and receipts preserve snapshots', async (t) => {
  const { db, id } = await setup(t);
  const input = { saleRequestId: 'req-1', items: [item(id, 1, 2, 200, 1)], paymentMethod: 'cash' };
  const first = await createSale(db, input); const retry = await createSale(db, input);
  assert.deepEqual(retry, first);
  const before = await getSaleReceipt(db, first.id);
  await updateProduct(db, id, { ...base, name: 'Updated Oil', sellingPrice: 300, secondarySellingPrice: 1000, openingStock: 0 });
  const after = await getSaleReceipt(db, first.id);
  assert.equal(after.items[0].product_name, before.items[0].product_name);
  assert.equal(after.items[0].unit_price, before.items[0].unit_price);
});

test('sales associate active customers and preserve the database name snapshot', async (t) => {
  const { db, id } = await setup(t);
  const customerId = await createCustomer(db, { name: '  Acme Retail  ', phone: '123' });
  const sale = await createSale(db, {
    saleRequestId: 'customer-sale', customerId, customerName: 'stale client name',
    items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash',
  });
  const row = await db.getFirstAsync('SELECT customer_id, customer_name_snapshot FROM sales WHERE id = ?', [sale.id]);
  assert.deepEqual({ ...row }, { customer_id: customerId, customer_name_snapshot: 'Acme Retail' });
  await updateCustomer(db, customerId, { name: 'Renamed Acme' });
  const retry = await createSale(db, {
    saleRequestId: 'customer-sale', customerId, customerName: 'different input name',
    items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash',
  });
  assert.deepEqual(retry, sale);
  await assert.rejects(createSale(db, {
    saleRequestId: 'customer-sale', customerId: null,
    items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash',
  }), /different customer/);
});

test('sale cart stores selected customer identity and supports walk-in clearing', () => {
  const selected = setCustomer(EMPTY_SALE_CART, 4, 'Acme Retail');
  assert.deepEqual(selected, { customerId: 4, customerName: 'Acme Retail', items: [] });
  assert.deepEqual(clearCustomer(selected), EMPTY_SALE_CART);
});

test('sales support full, partial, unpaid and zero-total payment states', async (t) => {
  const { db, id } = await setup(t);
  const customerId = await createCustomer(db, { name: 'Credit Customer' });
  const full = await createSale(db, { saleRequestId: 'full-paid', items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash' });
  assert.deepEqual({ paid: full.paid, outstanding: full.outstanding, status: full.paymentStatus }, { paid: 200, outstanding: 0, status: 'paid' });
  const partial = await createSale(db, { saleRequestId: 'partial-paid', customerId, items: [item(id, 1, 2, 200, 1)], paymentAmount: 150, paymentMethod: 'upi' });
  assert.deepEqual({ paid: partial.paid, outstanding: partial.outstanding, status: partial.paymentStatus }, { paid: 150, outstanding: 250, status: 'partially_paid' });
  const unpaid = await createSale(db, { saleRequestId: 'unpaid', customerId, items: [item(id, 1, 1, 200, 1)], paymentAmount: 0 });
  assert.deepEqual({ paid: unpaid.paid, outstanding: unpaid.outstanding, status: unpaid.paymentStatus }, { paid: 0, outstanding: 200, status: 'unpaid' });
  const freeId = await createProduct(db, { name: 'Free sample', unitId: 1, purchasePrice: 0, sellingPrice: 0, trackInventory: false, openingStock: 0 });
  const zero = await createSale(db, { saleRequestId: 'zero-total', items: [item(freeId, 1, 1, 0, 1)] });
  assert.deepEqual({ paid: zero.paid, outstanding: zero.outstanding, status: zero.paymentStatus }, { paid: 0, outstanding: 0, status: 'paid' });
  assert.equal(await db.getFirstAsync('SELECT COUNT(*) AS count FROM sale_payments WHERE sale_id = ?', [zero.id]).then((row) => row.count), 0);
});

test('sales validate payments and roll back without mutating input items', async (t) => {
  const { db, id } = await setup(t);
  const inputItem = item(id, 1, 1, 200, 99);
  const original = { ...inputItem };
  await assert.rejects(createSale(db, { saleRequestId: 'overpaid', items: [inputItem], paymentAmount: 201, paymentMethod: 'cash' }), /exceed/);
  await assert.rejects(createSale(db, { saleRequestId: 'invalid-payment', items: [inputItem], paymentAmount: 1.5, paymentMethod: 'cash' }), /payment amount/);
  await assert.rejects(createSale(db, { saleRequestId: 'missing-method', items: [inputItem], paymentAmount: 1 }), /method/);
  assert.deepEqual(inputItem, original);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM sales')).count, 0);
});

test('sale receipts and history aggregate persisted payments', async (t) => {
  const { db, id } = await setup(t);
  const customerId = await createCustomer(db, { name: 'Receipt Customer' });
  const sale = await createSale(db, { saleRequestId: 'receipt-credit', customerId, items: [item(id, 1, 2, 200, 1)], paymentAmount: 125, paymentMethod: 'card' });
  const receipt = await getSaleReceipt(db, sale.id);
  assert.equal(receipt.payments.length, 1);
  assert.deepEqual({ paid: receipt.sale.paid_amount, outstanding: receipt.sale.outstanding_amount, status: receipt.sale.payment_status }, { paid: 125, outstanding: 275, status: 'partially_paid' });
  const history = await getSalesHistory(db, { search: 'Receipt Customer' });
  assert.deepEqual({ paid: history.sales[0].paidAmount, outstanding: history.sales[0].outstandingAmount, status: history.sales[0].paymentStatus }, { paid: 125, outstanding: 275, status: 'partially_paid' });
  await recordSalePayment(db, { paymentRequestId: 'receipt-settlement', saleId: sale.id, amount: 275, paymentMethod: 'upi', referenceNumber: 'UPI-42', notes: 'Settled later' });
  const settledReceipt = await getSaleReceipt(db, sale.id);
  assert.equal(settledReceipt.sale.status, 'completed');
  assert.deepEqual([settledReceipt.sale.paid_amount, settledReceipt.sale.outstanding_amount, settledReceipt.sale.payment_status], [400, 0, 'paid']);
  assert.deepEqual({ reference: settledReceipt.payments[1].reference_number, notes: settledReceipt.payments[1].notes }, { reference: 'UPI-42', notes: 'Settled later' });
});

test('sales reject missing and archived customers without changing the cart transaction', async (t) => {
  const { db, id } = await setup(t);
  await assert.rejects(createSale(db, {
    saleRequestId: 'missing-customer', customerId: 999,
    items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash',
  }), /Customer is no longer active/);
  const customerId = await createCustomer(db, { name: 'Archived Customer' });
  await archiveCustomer(db, customerId);
  await assert.rejects(createSale(db, {
    saleRequestId: 'archived-customer', customerId,
    items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash',
  }), /Customer is no longer active/);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM sales')).count, 0);
  assert.equal((await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id = ?', [id])).quantity, 10);
});

test('mixed units deduct primary stock and use primary-unit cost', async (t) => {
  const { db, id } = await setup(t);
  const result = await createSale(db, { saleRequestId: 'req-mixed', items: [item(id, 1, 2, 200, 1), item(id, 2, 1, 900, 5)], paymentMethod: 'upi' });
  assert.ok(result.id);
  const stock = await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id = ?', [id]);
  assert.equal(stock.quantity, 3);
  const movements = await db.getAllAsync('SELECT quantity, unit_cost FROM stock_movements WHERE product_id = ? AND type = \'sale\' ORDER BY id', [id]);
  assert.deepEqual(movements.map(m => m.quantity), [-2, -5]);
  assert.deepEqual(movements.map(m => m.unit_cost), [100, 100]);
});

test('sale failures roll back, reject stale prices and insufficient combined stock', async (t) => {
  const { db, id } = await setup(t);
  await assert.rejects(createSale(db, { saleRequestId: 'req-stale', items: [item(id, 1, 1, 999, 1)], paymentMethod: 'cash' }), /pricing/);
  await assert.rejects(createSale(db, { saleRequestId: 'req-stock', items: [item(id, 1, 6, 200, 1), item(id, 2, 1, 900, 5)], paymentMethod: 'cash' }), /stock/);
  assert.equal(await db.getFirstAsync('SELECT COUNT(*) AS count FROM sales').then(r => r.count), 0);
  assert.equal((await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id = ?', [id])).quantity, 10);
  await assert.rejects(createSale(db, { saleRequestId: 'req-invalid', items: [item(id, 99, 1, 200, 1)], paymentMethod: 'cash' }), /unit/);
});

test('sales history searches, filters, orders and paginates in the database', async (t) => {
  const { db, id } = await setup(t);
  const saleA = await createSale(db, { saleRequestId: 'history-a', customerName: 'Zed Stores', items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash' });
  const saleB = await createSale(db, { saleRequestId: 'history-b', customerName: 'Alpha Stores', items: [item(id, 1, 1, 200, 1)], paymentMethod: 'upi' });
  const saleC = await createSale(db, { saleRequestId: 'history-c', customerName: 'Beta Stores', items: [item(id, 1, 1, 200, 1)], paymentMethod: 'cash' });
  await db.runAsync("UPDATE sales SET sale_date = CASE id WHEN ? THEN '2026-01-01 10:00:00' WHEN ? THEN '2026-01-02 10:00:00' ELSE '2026-01-02 10:00:00' END", [saleA.id, saleB.id]);

  const ordered = await getSalesHistory(db, {}, 0, 2);
  assert.deepEqual(ordered.sales.map((sale) => sale.id), [saleC.id, saleB.id]);
  assert.equal(ordered.hasMore, true);
  assert.deepEqual((await getSalesHistory(db, {}, 1, 2)).sales.map((sale) => sale.id), [saleA.id]);
  assert.equal((await getSalesHistory(db, { search: 'alpha' })).sales[0].id, saleB.id);
  assert.deepEqual((await getSalesHistory(db, { paymentMethod: 'cash' })).sales.map((sale) => sale.id), [saleC.id, saleA.id]);
  assert.deepEqual((await getSalesHistory(db, { fromDate: '2026-01-02', toDate: '2026-01-02' })).sales.map((sale) => sale.id), [saleC.id, saleB.id]);
});
