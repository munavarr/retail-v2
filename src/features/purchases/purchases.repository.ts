import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  CreatePurchaseInput,
  PurchaseDetails,
  PurchaseHistory,
  PurchaseHistoryFilters,
  PurchaseItemRow,
  OutstandingPurchase,
  OutstandingSupplierBalance,
  OutstandingSummary,
  PurchasePaymentHistory,
  PurchasePaymentRow,
  PurchaseRow,
  RecordedPurchasePayment,
  RecordPurchasePaymentInput,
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

export async function getOutstandingSupplierBalances(
  db: SQLiteDatabase,
  search = '',
  page = 0,
  pageSize = 20,
): Promise<{
  suppliers: OutstandingSupplierBalance[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  pageArgs(page, pageSize);
  const term = search.trim();
  const rows = await db.getAllAsync<{
    supplier_id: number;
    supplier_name: string;
    outstanding_amount: number;
    invoice_count: number;
  }>(
    `SELECT p.supplier_id,
      COALESCE(s.name, MAX(p.supplier_name_snapshot), '') supplier_name,
      SUM(p.total - COALESCE(pp.paid, 0)) outstanding_amount,
      COUNT(*) invoice_count
    FROM purchases p
    LEFT JOIN suppliers s ON s.id=p.supplier_id
    LEFT JOIN (
      SELECT purchase_id, SUM(amount) paid
      FROM purchase_payments
      GROUP BY purchase_id
    ) pp ON pp.purchase_id=p.id
    WHERE p.status='completed' AND p.supplier_id IS NOT NULL
      AND p.total > COALESCE(pp.paid, 0)
      AND (?='' OR COALESCE(s.name, p.supplier_name_snapshot, '') LIKE ?)
    GROUP BY p.supplier_id, s.name
    ORDER BY supplier_name COLLATE NOCASE, p.supplier_id
    LIMIT ? OFFSET ?`,
    [term, `%${term}%`, pageSize + 1, page * pageSize],
  );
  return {
    suppliers: rows.slice(0, pageSize).map((row) => ({
      supplierId: row.supplier_id,
      supplierName: row.supplier_name,
      outstandingAmount: row.outstanding_amount,
      outstandingInvoiceCount: row.invoice_count,
    })),
    page,
    pageSize,
    hasMore: rows.length > pageSize,
  };
}

export async function getOutstandingSummary(
  db: SQLiteDatabase,
): Promise<OutstandingSummary> {
  const row = await db.getFirstAsync<{
    outstanding_amount: number;
    supplier_count: number;
    invoice_count: number;
  }>(
    `SELECT COALESCE(SUM(outstanding), 0) outstanding_amount,
      COUNT(DISTINCT supplier_id) supplier_count,
      COUNT(*) invoice_count
    FROM (
      SELECT p.id, p.supplier_id,
        p.total - COALESCE(SUM(pp.amount), 0) outstanding
      FROM purchases p
      LEFT JOIN purchase_payments pp ON pp.purchase_id=p.id
      WHERE p.status='completed'
      GROUP BY p.id
      HAVING outstanding > 0
    )`,
  );
  return {
    outstandingAmount: row?.outstanding_amount ?? 0,
    outstandingSupplierCount: row?.supplier_count ?? 0,
    outstandingInvoiceCount: row?.invoice_count ?? 0,
  };
}

export async function getOutstandingPurchasesBySupplier(
  db: SQLiteDatabase,
  supplierId: number,
): Promise<OutstandingPurchase[]> {
  if (!validId(supplierId)) throw new Error('Invalid supplier ID.');
  const rows = await db.getAllAsync<{
    id: number;
    purchase_number: string;
    supplier_invoice_number: string | null;
    purchase_date: string;
    total_amount: number;
    paid_amount: number;
  }>(
    `SELECT p.id,p.purchase_number,p.supplier_invoice_number,p.purchase_date,
      p.total total_amount,COALESCE(SUM(pp.amount),0) paid_amount
    FROM purchases p
    LEFT JOIN purchase_payments pp ON pp.purchase_id=p.id
    WHERE p.supplier_id=? AND p.status='completed'
    GROUP BY p.id
    HAVING p.total > paid_amount
    ORDER BY p.purchase_date,p.id`,
    [supplierId],
  );
  return rows.map((row) => ({
    id: row.id,
    purchaseNumber: row.purchase_number,
    supplierInvoiceNumber: row.supplier_invoice_number,
    purchaseDate: row.purchase_date,
    totalAmount: row.total_amount,
    paidAmount: row.paid_amount,
    outstandingAmount: row.total_amount - row.paid_amount,
    paymentStatus: row.paid_amount === 0 ? 'unpaid' : 'partially_paid',
  }));
}

export async function recordPurchasePayment(
  db: SQLiteDatabase,
  input: RecordPurchasePaymentInput,
): Promise<RecordedPurchasePayment> {
  const requestId = input.paymentRequestId.trim();
  const referenceNumber = input.referenceNumber?.trim() || null;
  const notes = input.notes?.trim() || null;
  if (!requestId) throw new Error('A payment request ID is required.');
  if (!validId(input.purchaseId)) throw new Error('Invalid purchase ID.');
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0)
    throw new Error('Payment amount must be a positive integer.');
  if (!METHODS.includes(input.paymentMethod))
    throw new Error('Invalid payment method.');

  let result!: RecordedPurchasePayment;
  await db.withExclusiveTransactionAsync(async (tx) => {
    const prior = await tx.getFirstAsync<{
      id: number;
      purchase_id: number;
      amount: number;
      payment_method: PaymentMethod;
      reference_number: string | null;
      notes: string | null;
    }>(
      `SELECT id,purchase_id,amount,payment_method,reference_number,notes
       FROM purchase_payments WHERE payment_request_id=?`,
      [requestId],
    );
    if (prior) {
      if (
        prior.purchase_id !== input.purchaseId ||
        prior.amount !== input.amount ||
        prior.payment_method !== input.paymentMethod ||
        prior.reference_number !== referenceNumber ||
        prior.notes !== notes
      )
        throw new Error(
          'Payment request ID was already used for a different payment.',
        );
      const purchase = await tx.getFirstAsync<{ total: number }>(
        "SELECT total FROM purchases WHERE id=? AND status='completed'",
        [prior.purchase_id],
      );
      if (!purchase) throw new Error('Purchase not found.');
      const paid = await tx.getFirstAsync<{ amount: number }>(
        'SELECT COALESCE(SUM(amount),0) amount FROM purchase_payments WHERE purchase_id=?',
        [prior.purchase_id],
      );
      result = {
        id: prior.id,
        purchaseId: prior.purchase_id,
        amount: prior.amount,
        outstandingAmount: purchase.total - (paid?.amount ?? 0),
      };
      return;
    }

    const purchase = await tx.getFirstAsync<{ total: number; paid: number }>(
      `SELECT p.total,COALESCE(SUM(pp.amount),0) paid
       FROM purchases p
       LEFT JOIN purchase_payments pp ON pp.purchase_id=p.id
       WHERE p.id=? AND p.status='completed'
       GROUP BY p.id`,
      [input.purchaseId],
    );
    if (!purchase) throw new Error('Purchase not found.');
    const outstanding = purchase.total - purchase.paid;
    if (input.amount > outstanding)
      throw new Error('Payment cannot exceed the outstanding balance.');
    const inserted = await tx.runAsync(
      `INSERT INTO purchase_payments
       (purchase_id,amount,payment_method,reference_number,notes,payment_request_id)
       VALUES (?,?,?,?,?,?)`,
      [
        input.purchaseId,
        input.amount,
        input.paymentMethod,
        referenceNumber,
        notes,
        requestId,
      ],
    );
    result = {
      id: inserted.lastInsertRowId,
      purchaseId: input.purchaseId,
      amount: input.amount,
      outstandingAmount: outstanding - input.amount,
    };
  });
  return result;
}

export async function getPurchasePaymentHistory(
  db: SQLiteDatabase,
  purchaseId: number,
): Promise<PurchasePaymentHistory[]> {
  if (!validId(purchaseId)) throw new Error('Invalid purchase ID.');
  const rows = await db.getAllAsync<{
    id: number;
    payment_request_id: string | null;
    amount: number;
    payment_method: PaymentMethod;
    reference_number: string | null;
    notes: string | null;
    payment_date: string;
  }>(
    `SELECT id,payment_request_id,amount,payment_method,reference_number,notes,payment_date
     FROM purchase_payments WHERE purchase_id=? ORDER BY payment_date,id`,
    [purchaseId],
  );
  return rows.map((row) => ({
    id: row.id,
    paymentRequestId: row.payment_request_id,
    amount: row.amount,
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number,
    notes: row.notes,
    paymentDate: row.payment_date,
  }));
}
