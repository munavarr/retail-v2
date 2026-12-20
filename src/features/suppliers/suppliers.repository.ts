import type { SQLiteDatabase } from 'expo-sqlite';

import type { Supplier, SupplierFilters, SupplierInput } from './suppliers.types';

function text(value?: string | null): string | null {
  return value?.trim() || null;
}

interface NormalizedSupplierInput {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gstin: string | null;
  notes: string | null;
}

function normalize(input: SupplierInput): NormalizedSupplierInput {
  const name = input.name.trim();
  if (!name) throw new Error('Supplier name is required.');

  const email = text(input.email)?.toLowerCase() ?? null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Invalid supplier email.');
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
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid supplier ID.');
}

function validatePagination(filters: SupplierFilters): [number, number] {
  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200 || !Number.isSafeInteger(offset) || offset < 0) {
    throw new Error('Invalid pagination parameters.');
  }
  return [limit, offset];
}

export async function createSupplier(db: SQLiteDatabase, input: SupplierInput): Promise<number> {
  const value = normalize(input);
  const result = await db.runAsync(
    `INSERT INTO suppliers (name, phone, email, address, gstin, notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [value.name, value.phone, value.email, value.address, value.gstin, value.notes],
  );
  return result.lastInsertRowId;
}

export async function getSuppliers(db: SQLiteDatabase, filters: SupplierFilters = {}): Promise<Supplier[]> {
  const conditions: string[] = ['is_active = ?'];
  const params: (string | number)[] = [];
  params.push(filters.isActive === false ? 0 : 1);
  if (filters.search?.trim()) {
    const search = `%${filters.search.trim()}%`;
    conditions.push('(name LIKE ? OR phone LIKE ? OR email LIKE ? OR gstin LIKE ?)');
    params.push(search, search, search, search);
  }
  const [limit, offset] = validatePagination(filters);
  return db.getAllAsync<Supplier>(
    `SELECT * FROM suppliers${conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''}
     ORDER BY name COLLATE NOCASE, id LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
}

export async function getSupplierById(db: SQLiteDatabase, id: number): Promise<Supplier | null> {
  validateId(id);
  return db.getFirstAsync<Supplier>('SELECT * FROM suppliers WHERE id = ?', [id]);
}

export async function updateSupplier(db: SQLiteDatabase, id: number, input: SupplierInput): Promise<void> {
  validateId(id);
  const value = normalize(input);
  const result = await db.runAsync(
    `UPDATE suppliers SET name = ?, phone = ?, email = ?, address = ?, gstin = ?, notes = ?,
     updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
    [value.name, value.phone, value.email, value.address, value.gstin, value.notes, id],
  );
  if (!result.changes) throw new Error('Supplier not found.');
}

async function setSupplierActive(db: SQLiteDatabase, id: number, active: 0 | 1): Promise<void> {
  validateId(id);
  const result = await db.runAsync(
    'UPDATE suppliers SET is_active = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [active, id],
  );
  if (!result.changes) throw new Error('Supplier not found.');
}

export function archiveSupplier(db: SQLiteDatabase, id: number): Promise<void> {
  return setSupplierActive(db, id, 0);
}

export function restoreSupplier(db: SQLiteDatabase, id: number): Promise<void> {
  return setSupplierActive(db, id, 1);
}
