import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  CreatePurchaseInput,
  PurchaseDetails,
  PurchaseHistory,
  PurchaseHistoryFilters,
  PurchaseItemRow,
  PurchasePaymentRow,
  PurchaseRow,
} from './purchases.types';
import type { PaymentMethod } from '../sales/sales.types';

const METHODS: PaymentMethod[] = [
  'cash',
  'upi',
  'card',
  'bank_transfer',
  'other',
];
interface PurchaseProductRow {
  id: number;
  name: string;
  unit_id: number;
  secondary_unit_id: number | null;
  conversion_rate: number | null;
  unit_name: string;
  secondary_unit_name: string | null;
}
const validId = (v: number) => Number.isSafeInteger(v) && v > 0;
const validQty = (v: number) =>
  Number.isFinite(v) && v > 0 && /^\d+(\.\d{1,6})?$/.test(String(v));
const validDate = (v?: string) =>
  v == null || (v.trim() !== '' && !Number.isNaN(Date.parse(v)));
const requestFingerprint = (input: CreatePurchaseInput) =>
  JSON.stringify({
    supplierId: input.supplierId ?? null,
    supplierInvoiceNumber: input.supplierInvoiceNumber?.trim() || null,
    purchaseDate: input.purchaseDate ?? null,
    notes: input.notes?.trim() || null,
    items: input.items.map((item) => ({
      productId: item.productId,
      unitId: item.unitId,
      quantity: item.quantity,
      unitCost: item.unitCost,
      updatePurchasePrice: Boolean(item.updatePurchasePrice),
    })),
    payments: (input.payments ?? []).map((payment) => ({
      amount: payment.amount,
      paymentMethod: payment.paymentMethod,
      referenceNumber: payment.referenceNumber?.trim() || null,
      notes: payment.notes?.trim() || null,
    })),
  });
function pageArgs(page: number, pageSize: number) {
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize >= 200
  )
    throw new Error('Invalid pagination.');
}

export async function createPurchase(
  db: SQLiteDatabase,
  input: CreatePurchaseInput,
): Promise<{
  id: number;
  purchaseNumber: string;
  total: number;
  outstanding: number;
}> {
  if (!input.purchaseRequestId.trim())
    throw new Error('A purchase request ID is required.');
  if (!input.items.length) throw new Error('Purchase must contain items.');
  if (!validDate(input.purchaseDate)) throw new Error('Invalid purchase date.');
  const payments = input.payments ?? [];
  for (const p of payments)
    if (
      !Number.isSafeInteger(p.amount) ||
      p.amount <= 0 ||
      !METHODS.includes(p.paymentMethod)
    )
      throw new Error('Invalid payment.');
  let result!: {
    id: number;
    purchaseNumber: string;
    total: number;
    outstanding: number;
  };
  await db.withExclusiveTransactionAsync(async (tx) => {
    const fingerprint = requestFingerprint(input);
    const prior = await tx.getFirstAsync<{
      id: number;
      purchase_number: string;
      total: number;
      purchase_request_fingerprint: string | null;
    }>(
      'SELECT id, purchase_number, total, purchase_request_fingerprint FROM purchases WHERE purchase_request_id = ?',
      [input.purchaseRequestId],
    );
    if (prior) {
      if (
        prior.purchase_request_fingerprint &&
        prior.purchase_request_fingerprint !== fingerprint
      )
        throw new Error(
          'Purchase request ID was already used for a different purchase.',
        );
      const storedItems = await tx.getAllAsync<{
        product_id: number;
        purchase_unit_id: number;
        quantity: number;
        unit_cost: number;
      }>(
        'SELECT product_id,purchase_unit_id,quantity,unit_cost FROM purchase_items WHERE purchase_id=? ORDER BY id',
        [prior.id],
      );
      const requestedItems = input.items.map((item) => [
        item.productId,
        item.unitId,
        item.quantity,
        item.unitCost,
      ]);
      if (
        JSON.stringify(
          storedItems.map((item) => [
            item.product_id,
            item.purchase_unit_id,
            item.quantity,
            item.unit_cost,
          ]),
        ) !== JSON.stringify(requestedItems)
      )
        throw new Error(
          'Purchase request ID was already used for a different purchase.',
        );
      const paid = await tx.getFirstAsync<{ paid: number }>(
        'SELECT COALESCE(SUM(amount),0) paid FROM purchase_payments WHERE purchase_id=?',
        [prior.id],
      );
      result = {
        id: prior.id,
        purchaseNumber: prior.purchase_number,
        total: prior.total,
        outstanding: prior.total - (paid?.paid ?? 0),
      };
      return;
    }
    const supplier =
      input.supplierId == null
        ? null
        : await tx.getFirstAsync<{ id: number; name: string }>(
            'SELECT id,name FROM suppliers WHERE id=? AND is_active=1',
            [input.supplierId],
          );
    if (input.supplierId != null && !supplier)
      throw new Error('Supplier not found.');
    const lines: {
      p: PurchaseProductRow;
      unit: { id: number; name: string };
      primary: number;
      total: number;
      cost: number;
    }[] = [];
    let total = 0;
    for (const item of input.items) {
      if (
        !validId(item.productId) ||
        !validId(item.unitId) ||
        !validQty(item.quantity) ||
        !Number.isSafeInteger(item.unitCost) ||
        item.unitCost < 0
      )
        throw new Error('Invalid purchase item.');
      const p = await tx.getFirstAsync<PurchaseProductRow>(
        'SELECT p.id,p.name,p.unit_id,p.secondary_unit_id,p.conversion_rate,u.name unit_name,su.name secondary_unit_name FROM products p JOIN units u ON u.id=p.unit_id LEFT JOIN units su ON su.id=p.secondary_unit_id WHERE p.id=? AND p.is_active=1',
        [item.productId],
      );
      if (!p) throw new Error('Product not found.');
      const primaryUnit = item.unitId === p.unit_id;
      const secondaryUnit = item.unitId === p.secondary_unit_id;
      if (!primaryUnit && !secondaryUnit)
        throw new Error('Unit is not configured for this product.');
      if (
        secondaryUnit &&
        (p.conversion_rate == null ||
          !Number.isFinite(p.conversion_rate) ||
          p.conversion_rate <= 0)
      )
        throw new Error('Invalid conversion rate.');
      const rate = primaryUnit ? 1 : p.conversion_rate!;
      const primary = Number((item.quantity * rate).toFixed(6));
      if (
        !Number.isFinite(primary) ||
        primary <= 0 ||
        primary > Number.MAX_SAFE_INTEGER
      )
        throw new Error('Invalid converted quantity.');
      const line = Math.round(item.quantity * item.unitCost);
      if (!Number.isSafeInteger(line))
        throw new Error('Purchase total is too large.');
      total += line;
      if (!Number.isSafeInteger(total))
        throw new Error('Purchase total is too large.');
      lines.push({
        p,
        unit: {
          id: item.unitId,
          name: primaryUnit ? p.unit_name : p.secondary_unit_name!,
        },
        primary,
        total: line,
        cost: item.unitCost,
      });
      if (item.updatePurchasePrice) {
        const normalized = Math.round(item.unitCost / rate);
        if (!Number.isSafeInteger(normalized))
          throw new Error('Invalid normalized purchase price.');
        await tx.runAsync(
          'UPDATE products SET purchase_price=?, updated_at=CURRENT_TIMESTAMP WHERE id=?',
          [normalized, p.id],
        );
      }
    }
    const paid = payments.reduce((s, p) => s + p.amount, 0);
    if (!Number.isSafeInteger(paid))
      throw new Error('Payment total is too large.');
    if (paid > total) throw new Error('Payments cannot exceed purchase total.');
    if (paid < total && !supplier)
      throw new Error('Supplier is required for an outstanding balance.');
    const number = `PUR-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const purchase = await tx.runAsync(
      'INSERT INTO purchases (purchase_number,purchase_request_id,purchase_request_fingerprint,supplier_invoice_number,supplier_id,supplier_name_snapshot,subtotal,total,notes,purchase_date) VALUES (?,?,?,?,?,?,?,?,?,COALESCE(?,CURRENT_TIMESTAMP))',
      [
        number,
        input.purchaseRequestId,
        fingerprint,
        input.supplierInvoiceNumber?.trim() || null,
        input.supplierId ?? null,
        supplier?.name ?? null,
        total,
        total,
        input.notes?.trim() || null,
        input.purchaseDate ?? null,
      ],
    );
    for (const [index, line] of lines.entries()) {
      const item = input.items[index];
      const rate = item.unitId === line.p.unit_id ? 1 : line.p.conversion_rate!;
      const row = await tx.runAsync(
        'INSERT INTO purchase_items (purchase_id,product_id,product_name,unit_name,quantity,unit_cost,total,purchase_unit_id,conversion_rate,primary_quantity) VALUES (?,?,?,?,?,?,?,?,?,?)',
        [
          purchase.lastInsertRowId,
          line.p.id,
          line.p.name,
          line.unit.name,
          item.quantity,
          line.cost,
          line.total,
          item.unitId,
          rate,
          line.primary,
        ],
      );
      await tx.runAsync(
        "INSERT INTO stock_movements (product_id,purchase_item_id,type,quantity,unit_cost,reference_id) VALUES (?,?,'purchase',?,?,?)",
        [
          line.p.id,
          row.lastInsertRowId,
          line.primary,
          Math.round(line.cost / rate),
          input.purchaseRequestId,
        ],
      );
    }
    for (const p of payments)
      await tx.runAsync(
        'INSERT INTO purchase_payments (purchase_id,amount,payment_method,reference_number,notes) VALUES (?,?,?,?,?)',
        [
          purchase.lastInsertRowId,
          p.amount,
          p.paymentMethod,
          p.referenceNumber?.trim() || null,
          p.notes?.trim() || null,
        ],
      );
    result = {
      id: purchase.lastInsertRowId,
      purchaseNumber: number,
      total,
      outstanding: total - paid,
    };
  });
  return result;
}

export async function getPurchasesHistory(
  db: SQLiteDatabase,
  filters: PurchaseHistoryFilters = {},
  page = 0,
  pageSize = 20,
): Promise<{
  purchases: PurchaseHistory[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  pageArgs(page, pageSize);
  if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate)
    throw new Error('Invalid date range.');
  const c: string[] = [];
  const p: (string | number)[] = [];
  if (filters.search?.trim()) {
    c.push(
      "(purchase_number LIKE ? OR COALESCE(supplier_name_snapshot,'') LIKE ?)",
    );
    p.push(`%${filters.search.trim()}%`, `%${filters.search.trim()}%`);
  }
  if (filters.fromDate) {
    c.push('date(purchase_date) >= date(?)');
    p.push(filters.fromDate);
  }
  if (filters.toDate) {
    c.push('date(purchase_date) <= date(?)');
    p.push(filters.toDate);
  }
  if (filters.supplierId) {
    c.push('supplier_id=?');
    p.push(filters.supplierId);
  }
  const rows = await db.getAllAsync<{
    id: number;
    purchase_number: string;
    supplier_name: string | null;
    purchase_date: string;
    total_amount: number;
    paid_amount: number;
  }>(
    `SELECT p.id,p.purchase_number,p.supplier_name_snapshot supplier_name,p.purchase_date,p.total total_amount,COALESCE((SELECT SUM(amount) FROM purchase_payments WHERE purchase_id=p.id),0) paid_amount FROM purchases p ${c.length ? `WHERE ${c.join(' AND ')}` : ''} ORDER BY purchase_date DESC,id DESC LIMIT ? OFFSET ?`,
    [...p, pageSize + 1, page * pageSize],
  );
  return {
    purchases: rows.slice(0, pageSize).map((r) => ({
      id: r.id,
      purchaseNumber: r.purchase_number,
      supplierName: r.supplier_name,
      purchaseDate: r.purchase_date,
      totalAmount: r.total_amount,
      paidAmount: r.paid_amount,
      outstandingAmount: r.total_amount - r.paid_amount,
    })),
    page,
    pageSize,
    hasMore: rows.length > pageSize,
  };
}
export async function getPurchaseDetails(
  db: SQLiteDatabase,
  id: number,
): Promise<PurchaseDetails | null> {
  if (!validId(id)) throw new Error('Invalid purchase ID.');
  const purchase = await db.getFirstAsync<PurchaseRow>(
    'SELECT * FROM purchases WHERE id=?',
    [id],
  );
  if (!purchase) return null;
  return {
    purchase,
    items: await db.getAllAsync<PurchaseItemRow>(
      'SELECT * FROM purchase_items WHERE purchase_id=? ORDER BY id',
      [id],
    ),
    payments: await db.getAllAsync<PurchasePaymentRow>(
      'SELECT * FROM purchase_payments WHERE purchase_id=? ORDER BY id',
      [id],
    ),
  };
}
