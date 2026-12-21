
import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  OutstandingCustomerBalance,
  OutstandingCustomerSummary,
  OutstandingSale,
  PaymentMethod,
  RecordedSalePayment,
  RecordSalePaymentInput,
  SalePaymentHistory,
} from './sales.types';

const METHODS: readonly PaymentMethod[] = [
  'cash',
  'upi',
  'card',
  'bank_transfer',
  'other',
];

function validateMoney(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} exceeds safe integer precision.`);
  }
  return value;
}

const OUTSTANDING_SALES = `
  SELECT
    s.id,
    s.customer_id,
    s.invoice_number,
    s.customer_name_snapshot,
    s.sale_date,
    s.total,
    COALESCE(p.paid, 0) AS paid,
    s.total - COALESCE(p.paid, 0) AS outstanding
  FROM sales s
  LEFT JOIN (
    SELECT sale_id, SUM(amount) AS paid
    FROM sale_payments
    GROUP BY sale_id
  ) p ON p.sale_id = s.id
  WHERE s.customer_id IS NOT NULL
    AND s.status = 'completed'
    AND s.total > COALESCE(p.paid, 0)
`;

function validateId(id: number, label: string): void {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Invalid ${label} ID.`);
  }
}

function validatePagination(
  page: number,
  pageSize: number,
): void {
  if (
    !Number.isSafeInteger(page) ||
    page < 0 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize >= 200 ||
    !Number.isSafeInteger(page * pageSize)
  ) {
    throw new Error('Invalid pagination.');
  }
}

function validateBalance(
  total: number,
  paid: number,
): number {
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(paid) ||
    total < 0 ||
    paid < 0 ||
    paid > total
  ) {
    throw new Error('Invalid sale payment balance.');
  }

  return total - paid;
}

export async function getOutstandingCustomerBalances(
  db: SQLiteDatabase,
  search = '',
  page = 0,
  pageSize = 20,
): Promise<{
  customers: OutstandingCustomerBalance[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}> {
  validatePagination(page, pageSize);

  const term = search.trim();
  const pattern = `%${term}%`;

  const rows = await db.getAllAsync<{
    customer_id: number;
    customer_name: string;
    outstanding_amount: number;
    invoice_count: number;
  }>(
    `WITH outstanding_sales AS (
      ${OUTSTANDING_SALES}
    )
    SELECT
      os.customer_id,
      COALESCE(
        c.name,
        MAX(os.customer_name_snapshot),
        ''
      ) AS customer_name,
      SUM(os.outstanding) AS outstanding_amount,
      COUNT(*) AS invoice_count
    FROM outstanding_sales os
    LEFT JOIN customers c ON c.id = os.customer_id
    GROUP BY os.customer_id, c.name
    HAVING (
      ? = ''
      OR customer_name LIKE ?
      OR MAX(COALESCE(c.phone, '')) LIKE ?
    )
    ORDER BY customer_name COLLATE NOCASE,
      os.customer_id
    LIMIT ? OFFSET ?`,
    [
      term,
      pattern,
      pattern,
      pageSize + 1,
      page * pageSize,
    ],
  );

  return {
    customers: rows.slice(0, pageSize).map(row => ({
      customerId: row.customer_id,
      customerName: row.customer_name,
      outstandingAmount: validateMoney(row.outstanding_amount, 'Outstanding balance'),
      outstandingInvoiceCount: row.invoice_count,
    })),
    page,
    pageSize,
    hasMore: rows.length > pageSize,
  };
}

export async function getOutstandingCustomerSummary(
  db: SQLiteDatabase,
): Promise<OutstandingCustomerSummary> {
  const row = await db.getFirstAsync<{
    outstanding_amount: number;
    customer_count: number;
    invoice_count: number;
  }>(
    `WITH outstanding_sales AS (
      ${OUTSTANDING_SALES}
    )
    SELECT
      COALESCE(SUM(outstanding), 0)
        AS outstanding_amount,
      COUNT(DISTINCT customer_id)
        AS customer_count,
      COUNT(*) AS invoice_count
    FROM outstanding_sales`,
  );

  return {
    outstandingAmount: validateMoney(row?.outstanding_amount ?? 0, 'Outstanding balance'),
    outstandingCustomerCount: row?.customer_count ?? 0,
    outstandingInvoiceCount: row?.invoice_count ?? 0,
  };
}

export async function getOutstandingCustomerBalance(
  db: SQLiteDatabase,
  customerId: number,
): Promise<{
  outstandingAmount: number;
  outstandingInvoiceCount: number;
}> {
  validateId(customerId, 'customer');

  const row = await db.getFirstAsync<{
    outstanding_amount: number;
    invoice_count: number;
  }>(
    `WITH outstanding_sales AS (
      ${OUTSTANDING_SALES}
    )
    SELECT
      COALESCE(SUM(outstanding), 0) AS outstanding_amount,
      COUNT(*) AS invoice_count
    FROM outstanding_sales
    WHERE customer_id = ?`,
    [customerId],
  );

  return {
    outstandingAmount: validateMoney(
      row?.outstanding_amount ?? 0,
      'Outstanding balance',
    ),
    outstandingInvoiceCount: row?.invoice_count ?? 0,
  };
}

export async function getOutstandingSalesByCustomer(
  db: SQLiteDatabase,
  customerId: number,
): Promise<OutstandingSale[]> {
  validateId(customerId, 'customer');

  const rows = await db.getAllAsync<{
    id: number;
    invoice_number: string;
    sale_date: string;
    total: number;
    paid: number;
  }>(
    `SELECT
      s.id,
      s.invoice_number,
      s.sale_date,
      s.total,
      COALESCE(SUM(p.amount), 0) AS paid
    FROM sales s
    LEFT JOIN sale_payments p ON p.sale_id = s.id
    WHERE s.customer_id = ?
      AND s.status = 'completed'
    GROUP BY s.id
    HAVING s.total > paid
    ORDER BY s.sale_date, s.id`,
    [customerId],
  );

  return rows.map(row => ({
    id: row.id,
    invoiceNumber: row.invoice_number,
    saleDate: row.sale_date,
    totalAmount: validateMoney(row.total, 'Sale total'),
    paidAmount: validateMoney(row.paid, 'Paid amount'),
    outstandingAmount: validateBalance(row.total, row.paid),
    paymentStatus:
      row.paid === 0 ? 'unpaid' : 'partially_paid',
  }));
}

export async function getSalePaymentSummary(
  db: SQLiteDatabase,
  saleId: number,
): Promise<{
  id: number;
  invoiceNumber: string;
  customerId: number | null;
  customerName: string | null;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  status: 'completed' | 'cancelled';
} | null> {
  validateId(saleId, 'sale');

  const row = await db.getFirstAsync<{
    id: number;
    invoice_number: string;
    customer_id: number | null;
    customer_name_snapshot: string | null;
    total: number;
    paid: number;
    status: 'completed' | 'cancelled';
  }>(
    `SELECT
      s.id,
      s.invoice_number,
      s.customer_id,
      s.customer_name_snapshot,
      s.total,
      COALESCE(SUM(p.amount), 0) AS paid,
      s.status
    FROM sales s
    LEFT JOIN sale_payments p ON p.sale_id = s.id
    WHERE s.id = ?
    GROUP BY s.id`,
    [saleId],
  );

  if (!row) return null;

  const totalAmount = validateMoney(row.total, 'Sale total');
  const paidAmount = validateMoney(row.paid, 'Paid amount');

  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    customerId: row.customer_id,
    customerName: row.customer_name_snapshot,
    totalAmount,
    paidAmount,
    outstandingAmount: validateBalance(totalAmount, paidAmount),
    status: row.status,
  };
}

async function getSaleBalance(
  db: SQLiteDatabase,
  saleId: number,
): Promise<number> {
  const sale = await db.getFirstAsync<{
    total: number;
    paid: number;
    customer_id: number | null;
    status: 'completed' | 'cancelled';
  }>(
    `SELECT
      s.total,
      s.customer_id,
      s.status,
      COALESCE(SUM(p.amount), 0) AS paid
    FROM sales s
    LEFT JOIN sale_payments p ON p.sale_id = s.id
    WHERE s.id = ?
    GROUP BY s.id`,
    [saleId],
  );

  if (!sale) {
    throw new Error('Sale not found.');
  }

  if (sale.customer_id === null) {
    throw new Error(
      'Sale is not associated with a registered customer.',
    );
  }

  if (sale.status !== 'completed') {
    throw new Error('Sale is not payable.');
  }

  return validateBalance(
    validateMoney(sale.total, 'Sale total'),
    validateMoney(sale.paid, 'Paid amount'),
  );
}

export async function recordSalePayment(
  db: SQLiteDatabase,
  input: RecordSalePaymentInput,
): Promise<RecordedSalePayment> {
  const requestId = input.paymentRequestId.trim();
  const referenceNumber =
    input.referenceNumber?.trim() || null;
  const notes = input.notes?.trim() || null;

  if (!requestId) {
    throw new Error('A payment request ID is required.');
  }

  validateId(input.saleId, 'sale');

  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0
  ) {
    throw new Error(
      'Payment amount must be a positive integer.',
    );
  }

  if (!METHODS.includes(input.paymentMethod)) {
    throw new Error('Invalid payment method.');
  }

  let result!: RecordedSalePayment;

  await db.withExclusiveTransactionAsync(async tx => {
    const prior = await tx.getFirstAsync<{
      id: number;
      sale_id: number;
      amount: number;
      payment_method: PaymentMethod;
      reference_number: string | null;
      notes: string | null;
    }>(
      `SELECT
        id,
        sale_id,
        amount,
        payment_method,
        reference_number,
        notes
      FROM sale_payments
      WHERE payment_request_id = ?`,
      [requestId],
    );

    if (prior) {
      if (
        prior.sale_id !== input.saleId ||
        prior.amount !== input.amount ||
        prior.payment_method !== input.paymentMethod ||
        prior.reference_number !== referenceNumber ||
        prior.notes !== notes
      ) {
        throw new Error(
          'Payment request ID was already used for a different payment.',
        );
      }

      result = {
        id: prior.id,
        saleId: prior.sale_id,
        amount: prior.amount,
        outstandingAmount: await getSaleBalance(
          tx,
          prior.sale_id,
        ),
      };

      return;
    }

    const outstanding = await getSaleBalance(
      tx,
      input.saleId,
    );

    if (input.amount > outstanding) {
      throw new Error(
        'Payment cannot exceed the outstanding balance.',
      );
    }

    const inserted = await tx.runAsync(
      `INSERT INTO sale_payments (
        sale_id,
        amount,
        payment_method,
        reference_number,
        notes,
        payment_request_id
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        input.saleId,
        input.amount,
        input.paymentMethod,
        referenceNumber,
        notes,
        requestId,
      ],
    );

    result = {
      id: inserted.lastInsertRowId,
      saleId: input.saleId,
      amount: input.amount,
      outstandingAmount: outstanding - input.amount,
    };
  });

  return result;
}

export async function getSalePaymentHistory(
  db: SQLiteDatabase,
  saleId: number,
): Promise<SalePaymentHistory[]> {
  validateId(saleId, 'sale');

  const rows = await db.getAllAsync<{
    id: number;
    payment_request_id: string | null;
    amount: number;
    payment_method: PaymentMethod;
    reference_number: string | null;
    notes: string | null;
    payment_date: string;
  }>(
    `SELECT
      id,
      payment_request_id,
      amount,
      payment_method,
      reference_number,
      notes,
      payment_date
    FROM sale_payments
    WHERE sale_id = ?
    ORDER BY payment_date, id`,
    [saleId],
  );

  return rows.map(row => ({
    id: row.id,
    paymentRequestId: row.payment_request_id,
    amount: row.amount,
    paymentMethod: row.payment_method,
    referenceNumber: row.reference_number,
    notes: row.notes,
    paymentDate: row.payment_date,
  }));
}
