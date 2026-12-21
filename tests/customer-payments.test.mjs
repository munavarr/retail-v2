import assert from 'node:assert/strict';
import test from 'node:test';

import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const { SCHEMA_V1 } = await import('../src/database/schema.ts');
const { createCustomer, archiveCustomer } = await import('../src/features/customers/customers.repository.ts');
const { createProduct } = await import('../src/features/products/products.repository.ts');
const { createSale, getSaleReceipt, getSalesHistory } = await import('../src/features/sales/sales.repository.ts');
const payments = await import('../src/features/sales/customer-payments.repository.ts');

const item = (productId) => ({
  productId,
  productName: 'stale',
  unit: 'Piece',
  sellingUnitId: 1,
  conversionRate: 1,
  quantity: 1,
  primaryQuantity: 0,
  trackInventory: false,
  sellingPricePaise: 1000,
  lineTotalPaise: 1000,
  availableQuantity: 0,
});

async function setup(t) {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const productId = await createProduct(db, {
    name: 'Service', unitId: 1, purchasePrice: 0, sellingPrice: 1000, trackInventory: false,
  });
  return { db, productId };
}

async function creditSale(db, productId, customerId, requestId, amount = 0) {
  return createSale(db, {
    saleRequestId: requestId,
    customerId,
    items: [item(productId)],
    paymentAmount: amount,
    paymentMethod: amount > 0 ? 'cash' : undefined,
  });
}

test('customer balances support summary, search, multiple invoices, pagination and archived customers', async (t) => {
  const { db, productId } = await setup(t);
  const acme = await createCustomer(db, { name: 'Acme Retail', phone: '111' });
  const beta = await createCustomer(db, { name: 'Beta Retail', phone: '222' });
  await creditSale(db, productId, acme, 'acme-1');
  await creditSale(db, productId, acme, 'acme-2', 250);
  await creditSale(db, productId, beta, 'beta-1');
  await archiveCustomer(db, beta);

  const summary = await payments.getOutstandingCustomerSummary(db);
  assert.deepEqual(summary, { outstandingAmount: 2750, outstandingCustomerCount: 2, outstandingInvoiceCount: 3 });
  assert.deepEqual(await payments.getOutstandingCustomerBalance(db, beta), { outstandingAmount: 1000, outstandingInvoiceCount: 1 });
  assert.deepEqual((await payments.getOutstandingCustomerBalances(db, '111')).customers.map((row) => [row.customerName, row.outstandingAmount, row.outstandingInvoiceCount]), [['Acme Retail', 1750, 2]]);
  assert.deepEqual((await payments.getOutstandingCustomerBalances(db, '', 0, 1)).customers.map((row) => row.customerName), ['Acme Retail']);
  assert.equal((await payments.getOutstandingCustomerBalances(db, '', 1, 1)).hasMore, false);
  assert.deepEqual((await payments.getOutstandingSalesByCustomer(db, acme)).map((row) => row.outstandingAmount), [1000, 750]);
  assert.equal((await payments.getOutstandingSalesByCustomer(db, beta)).length, 1);
});

test('full and partial collections are idempotent and protect against overpayment and conflicting retries', async (t) => {
  const { db, productId } = await setup(t);
  const customerId = await createCustomer(db, { name: 'Paying Customer' });
  const sale = await creditSale(db, productId, customerId, 'invoice-1');
  const first = await payments.recordSalePayment(db, { paymentRequestId: 'payment-1', saleId: sale.id, amount: 400, paymentMethod: 'upi', referenceNumber: 'r1' });
  assert.equal(first.outstandingAmount, 600);
  const retry = await payments.recordSalePayment(db, { paymentRequestId: 'payment-1', saleId: sale.id, amount: 400, paymentMethod: 'upi', referenceNumber: 'r1' });
  assert.deepEqual(retry, first);
  const final = await payments.recordSalePayment(db, { paymentRequestId: 'payment-2', saleId: sale.id, amount: 600, paymentMethod: 'cash' });
  assert.equal(final.outstandingAmount, 0);
  await assert.rejects(payments.recordSalePayment(db, { paymentRequestId: 'payment-3', saleId: sale.id, amount: 1, paymentMethod: 'cash' }), /outstanding balance/);
  await assert.rejects(payments.recordSalePayment(db, { paymentRequestId: 'payment-1', saleId: sale.id, amount: 401, paymentMethod: 'upi', referenceNumber: 'r1' }), /different payment/);
  assert.equal((await db.getFirstAsync('SELECT COUNT(*) AS count FROM sale_payments WHERE sale_id = ?', [sale.id])).count, 2);
});

test('payment validation, receipt, sales history, rollback and inventory consistency are enforced', async (t) => {
  const { db, productId } = await setup(t);
  const customerId = await createCustomer(db, { name: 'History Customer' });
  const sale = await creditSale(db, productId, customerId, 'history-invoice');
  for (const input of [
    { paymentRequestId: '', saleId: sale.id, amount: 1, paymentMethod: 'cash' },
    { paymentRequestId: 'bad-id', saleId: 0, amount: 1, paymentMethod: 'cash' },
    { paymentRequestId: 'bad-amount', saleId: sale.id, amount: 1.5, paymentMethod: 'cash' },
    { paymentRequestId: 'bad-method', saleId: sale.id, amount: 1, paymentMethod: 'cheque' },
  ]) await assert.rejects(payments.recordSalePayment(db, input), /required|Invalid|positive/);
  const beforeStock = await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id = ?', [productId]);
  await payments.recordSalePayment(db, { paymentRequestId: 'history-payment', saleId: sale.id, amount: 1000, paymentMethod: 'card', notes: 'settled' });
  const receipt = await getSaleReceipt(db, sale.id);
  const history = await getSalesHistory(db, { search: 'History Customer' });
  assert.equal(receipt.payments.length, 1);
  assert.deepEqual([receipt.sale.paid_amount, receipt.sale.outstanding_amount, receipt.sale.payment_status], [1000, 0, 'paid']);
  assert.deepEqual([history.sales[0].paidAmount, history.sales[0].outstandingAmount, history.sales[0].paymentStatus], [1000, 0, 'paid']);
  assert.equal((await payments.getSalePaymentHistory(db, sale.id))[0].notes, 'settled');
  assert.deepEqual(await db.getFirstAsync('SELECT quantity FROM product_stock WHERE product_id = ?', [productId]), beforeStock);
  await assert.rejects(payments.getSalePaymentHistory(db, -1), /Invalid sale ID/);
});

test('cancelled sales are excluded from customer balances and cannot receive payments', async (t) => {
  const { db, productId } = await setup(t);
  const customerId = await createCustomer(db, { name: 'Cancelled Customer' });
  const sale = await creditSale(db, productId, customerId, 'cancelled-invoice');
  await db.runAsync("UPDATE sales SET status = 'cancelled' WHERE id = ?", [sale.id]);
  assert.equal((await payments.getOutstandingCustomerSummary(db)).outstandingInvoiceCount, 0);
  assert.deepEqual(await payments.getOutstandingCustomerBalance(db, customerId), { outstandingAmount: 0, outstandingInvoiceCount: 0 });
  assert.deepEqual(await payments.getOutstandingSalesByCustomer(db, customerId), []);
  await assert.rejects(payments.recordSalePayment(db, { paymentRequestId: 'cancelled-payment', saleId: sale.id, amount: 1, paymentMethod: 'cash' }), /not payable/);
});

test('migration 016 adds payment idempotency support to a legacy version 15 database', async (t) => {
  const db = createDatabase(t);
  await db.execAsync(SCHEMA_V1);
  await db.execAsync(`PRAGMA user_version = 15; INSERT INTO customers (id, name) VALUES (7, 'Legacy customer'); INSERT INTO sales (id, invoice_number, customer_id, subtotal, total) VALUES (9, 'INV-9', 7, 100, 100); INSERT INTO sale_payments (sale_id, amount, payment_method) VALUES (9, 100, 'cash');`);
  await migrateDatabase(db);
  assert.ok((await db.getAllAsync('PRAGMA table_info(sale_payments)')).some((column) => column.name === 'payment_request_id'));
  assert.ok((await db.getAllAsync("PRAGMA index_list('sale_payments')")).some((index) => index.name === 'idx_sale_payments_request_id'));
  await db.runAsync('UPDATE sale_payments SET payment_request_id = ? WHERE sale_id = ?', ['legacy-request', 9]);
  await assert.rejects(db.runAsync('INSERT INTO sale_payments (sale_id, amount, payment_method, payment_request_id) VALUES (?, ?, ?, ?)', [9, 1, 'cash', 'legacy-request']), /UNIQUE/);
});
