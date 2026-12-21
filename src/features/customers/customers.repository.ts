import type { SQLiteDatabase } from 'expo-sqlite';

import type { Customer, CustomerFilters, CustomerInput } from './customers.types';

function text(value?: string | null): string | null {
  return value?.trim() || null;
}

interface NormalizedCustomerInput {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  notes: string | null;
}

function normalize(input: CustomerInput): NormalizedCustomerInput {
  const name = input.name.trim();
  if (!name) throw new Error('Customer name is required.');

  const email = text(input.email)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid customer email.');
  }

  return {
    name,
    phone: text(input.phone),
    email,
    address: text(input.address),
    gstin: text(input.gstin)?.toUpperCase() ?? null,
    notes: text(input.notes),
  };
}

function validateId(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid customer ID.');
}

function validatePagination(filters: CustomerFilters): [number, number] {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new Error('Invalid pagination parameters.');
  }
  return [limit, offset];
}

export async function createCustomer(db: SQLiteDatabase, input: CustomerInput): Promise<number> {
  const value = normalize(input);
  const result = await db.runAsync(
    `INSERT INTO customers (name, phone, email, address, gstin, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [value.name, value.phone, value.email, value.address, value.gstin, value.notes],
  );
  return result.lastInsertRowId;
}

export async function getCustomers(db: SQLiteDatabase, filters: CustomerFilters = {}): Promise<Customer[]> {
  const conditions: string[] = ['is_active = ?'];
  const params: (string | number)[] = [filters.isActive === false ? 0 : 1];
  if (filters.search?.trim()) {
    const search = `%${filters.search.trim()}%`;
    conditions.push('(name LIKE ? OR phone LIKE ? OR email LIKE ? OR gstin LIKE ?)');
    params.push(search, search, search, search);
  }
  const [limit, offset] = validatePagination(filters);
  return db.getAllAsync<Customer>(
    `SELECT * FROM customers WHERE ${conditions.join(' AND ')}
     ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
}

export async function getCustomerById(db: SQLiteDatabase, id: number): Promise<Customer | null> {
  validateId(id);
  return db.getFirstAsync<Customer>('SELECT * FROM customers WHERE id = ?', [id]);
}

export async function updateCustomer(db: SQLiteDatabase, id: number, input: CustomerInput): Promise<void> {
  validateId(id);
  const value = normalize(input);
  const result = await db.runAsync(
    `UPDATE customers SET name = ?, phone = ?, email = ?, address = ?, gstin = ?, notes = ?,
     updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [value.name, value.phone, value.email, value.address, value.gstin, value.notes, id],
  );
  if (!result.changes) throw new Error('Customer not found.');
}

async function setCustomerActive(db: SQLiteDatabase, id: number, active: 0 | 1): Promise<void> {
  validateId(id);
  const result = await db.runAsync(
    'UPDATE customers SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [active, id],
  );
  if (!result.changes) throw new Error('Customer not found.');
}

export function archiveCustomer(db: SQLiteDatabase, id: number): Promise<void> {
  return setCustomerActive(db, id, 0);
}

export function restoreCustomer(db: SQLiteDatabase, id: number): Promise<void> {
  return setCustomerActive(db, id, 1);
}
