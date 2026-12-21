import assert from 'node:assert/strict';
import test from 'node:test';

import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const { migrateCustomerContactFields } =
  await import('../src/database/migrations/014-customer-contact-fields.ts');
const {
  archiveCustomer,
  createCustomer,
  getCustomerById,
  getCustomers,
  restoreCustomer,
  updateCustomer,
} = await import('../src/features/customers/customers.repository.ts');

test('customer repository supports CRUD, search, pagination, archiving, and restoration', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const acmeId = await createCustomer(db, {
    name: '  Acme Retail ',
    phone: ' 9876 ',
    email: 'SALES@ACME.COM',
    address: '  Main Street ',
    gstin: 'abc123',
    notes: '  Preferred ',
  });
  await createCustomer(db, { name: 'Beta Stores', phone: '5555' });
  await createCustomer(db, { name: 'Gamma Mart', email: 'contact@gamma.test' });

  const customer = await getCustomerById(db, acmeId);
  assert.equal(customer.name, 'Acme Retail');
  assert.equal(customer.phone, '9876');
  assert.equal(customer.email, 'sales@acme.com');
  assert.equal(customer.address, 'Main Street');
  assert.equal(customer.gstin, 'ABC123');
  assert.equal(customer.notes, 'Preferred');
  assert.equal((await getCustomers(db, { search: 'acme' }))[0].id, acmeId);
  assert.equal((await getCustomers(db, { search: '9876' }))[0].id, acmeId);
  assert.equal((await getCustomers(db, { search: 'SALES@ACME.COM' }))[0].id, acmeId);
  assert.equal((await getCustomers(db, { search: 'abc123' }))[0].id, acmeId);
  assert.deepEqual(
    (await getCustomers(db, { limit: 2, offset: 1 })).map((item) => item.name),
    ['Beta Stores', 'Gamma Mart'],
  );

  await updateCustomer(db, acmeId, { name: 'Acme Wholesale', notes: 'Updated' });
  assert.equal((await getCustomerById(db, acmeId)).notes, 'Updated');
  assert.equal((await getCustomerById(db, acmeId)).phone, null);
  await archiveCustomer(db, acmeId);
  assert.equal((await getCustomerById(db, acmeId)).is_active, 0);
  assert.equal((await getCustomers(db, { search: 'acme' })).length, 0);
  assert.equal((await getCustomers(db, { isActive: false })).length, 1);
  await restoreCustomer(db, acmeId);
  assert.equal((await getCustomers(db, { isActive: true })).length, 3);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('customer repository validates input, IDs, and pagination', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);

  await assert.rejects(createCustomer(db, { name: '   ' }), /name is required/);
  await assert.rejects(createCustomer(db, { name: 'Acme', email: 'invalid' }), /Invalid customer email/);
  await assert.rejects(getCustomerById(db, 0), /Invalid customer ID/);
  await assert.rejects(updateCustomer(db, 1.5, { name: 'Acme' }), /Invalid customer ID/);
  await assert.rejects(archiveCustomer(db, -1), /Invalid customer ID/);
  await assert.rejects(getCustomers(db, { limit: 0 }), /Invalid pagination/);
  await assert.rejects(getCustomers(db, { offset: -1 }), /Invalid pagination/);
});

test('customer contact migration preserves existing customers and sales', async (t) => {
  const db = createDatabase(t);
  await db.execAsync(`
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT,
      address TEXT,
      notes TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE sales (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER REFERENCES customers(id),
      invoice_number TEXT NOT NULL
    );
    INSERT INTO customers (id, name, phone) VALUES (7, 'Existing customer', '123');
    INSERT INTO sales (id, customer_id, invoice_number) VALUES (11, 7, 'INV-11');
  `);

  await migrateCustomerContactFields(db);

  assert.deepEqual({ ...await db.getFirstAsync('SELECT id, name, phone, email, gstin FROM customers') }, {
    id: 7,
    name: 'Existing customer',
    phone: '123',
    email: null,
    gstin: null,
  });
  assert.deepEqual({ ...await db.getFirstAsync('SELECT id, customer_id, invoice_number FROM sales') }, {
    id: 11,
    customer_id: 7,
    invoice_number: 'INV-11',
  });
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});
