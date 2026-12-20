import assert from 'node:assert/strict';
import test from 'node:test';

import { createDatabase } from './helpers/database.mjs';

const { migrateDatabase } = await import('../src/database/migrations/index.ts');
const {
  createSupplier,
  getSupplierById,
  getSuppliers,
  updateSupplier,
  archiveSupplier,
  restoreSupplier,
} = await import('../src/features/suppliers/suppliers.repository.ts');

test('supplier repository supports CRUD, search, pagination, and archiving', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  const id = await createSupplier(db, {
    name: '  Acme Supplies ',
    phone: ' 9876 ',
    email: 'BUY@ACME.COM',
    gstin: 'abc123',
  });

  assert.equal((await getSupplierById(db, id)).name, 'Acme Supplies');
  assert.equal((await getSupplierById(db, id)).email, 'buy@acme.com');
  assert.equal((await getSuppliers(db, { search: 'acme', limit: 1 })).length, 1);
  await updateSupplier(db, id, { name: 'Acme Wholesale', notes: 'Preferred' });
  assert.equal((await getSupplierById(db, id)).notes, 'Preferred');

  await archiveSupplier(db, id);
  assert.equal((await getSuppliers(db)).length, 0);
  assert.equal((await getSuppliers(db, { isActive: false })).length, 1);
  await restoreSupplier(db, id);
  assert.equal((await getSuppliers(db, { isActive: true })).length, 1);
  assert.deepEqual(await db.getAllAsync('PRAGMA foreign_key_check'), []);
});

test('supplier repository validates required and normalized input', async (t) => {
  const db = createDatabase(t);
  await migrateDatabase(db);
  await assert.rejects(createSupplier(db, { name: '   ' }), /name is required/);
  await assert.rejects(createSupplier(db, { name: 'Acme', email: 'invalid' }), /Invalid supplier email/);
  await assert.rejects(getSuppliers(db, { limit: 0 }), /Invalid pagination/);
});
