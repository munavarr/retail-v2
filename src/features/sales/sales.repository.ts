import type { SQLiteDatabase } from 'expo-sqlite';

import { getProductById, getProducts } from '../products/products.repository';
import type { Product } from '../products/products.types';
import type {
  CreateSaleInput,
  PaymentMethod,
  SaleHistory,
  SaleHistoryFilters,
  SalePaymentStatus,
} from './sales.types';

export interface SaleProductPage {
  products: Product[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}
const METHODS: PaymentMethod[] = ['cash', 'upi', 'card', 'bank_transfer', 'other'];
const validId = (value: number) => Number.isSafeInteger(value) && value > 0;
const validQuantity = (value: number) =>
  Number.isFinite(value) && value > 0 && /^\d+(\.\d{1,6})?$/.test(String(value));

function pageArgs(page: number, pageSize: number): void {
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize >= 200) {
    throw new Error('Invalid pagination.');
  }
}

function paymentStatus(total: number, paid: number): SalePaymentStatus {
  if (total === 0) return 'paid';
  if (paid === 0) return 'unpaid';
  return paid === total ? 'paid' : 'partially_paid';
}

function requestFingerprint(input: CreateSaleInput): string {
  return JSON.stringify({
    customerId: input.customerId ?? null,
    customerName: input.customerId == null ? input.customerName?.trim() || null : null,
    paymentAmount: input.paymentAmount ?? null,
    paymentMethod: input.paymentMethod ?? null,
    items: input.items.map((item) => ({
      productId: item.productId,
      sellingUnitId: item.sellingUnitId,
      quantity: item.quantity,
      sellingPricePaise: item.sellingPricePaise,
      conversionRate: item.conversionRate,
      unit: item.unit,
    })),
  });
}

export async function searchSaleProducts(db: SQLiteDatabase, search: string, page = 0, pageSize = 20): Promise<SaleProductPage> {
  pageArgs(page, pageSize);
  const products = await getProducts(db, { search, limit: pageSize + 1, offset: page * pageSize });
  return { products: products.slice(0, pageSize), page, pageSize, hasMore: products.length > pageSize };
}

export interface SaleHistoryPage {
  sales: SaleHistory[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export async function getSalesHistory(db: SQLiteDatabase, filters: SaleHistoryFilters = {}, page = 0, pageSize = 20): Promise<SaleHistoryPage> {
  pageArgs(page, pageSize);
  if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) throw new Error('Invalid date range.');
  const conditions: string[] = [];
  const params: (string | number)[] = [];
  const search = filters.search?.trim();
  if (search) {
    conditions.push('(s.invoice_number LIKE ? OR COALESCE(s.customer_name_snapshot, \'\') LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (filters.fromDate) {
    conditions.push('s.sale_date >= ?');
    params.push(filters.fromDate.length === 10 ? `${filters.fromDate} 00:00:00` : filters.fromDate);
  }
  if (filters.toDate) {
    conditions.push('s.sale_date <= ?');
    params.push(filters.toDate.length === 10 ? `${filters.toDate} 23:59:59.999` : filters.toDate);
  }
  if (filters.paymentMethod) {
    conditions.push('EXISTS (SELECT 1 FROM sale_payments spf WHERE spf.sale_id = s.id AND spf.payment_method = ?)');
    params.push(filters.paymentMethod);
  }
  if (filters.paymentStatus === 'paid') {
    conditions.push('s.total = COALESCE((SELECT SUM(spf.amount) FROM sale_payments spf WHERE spf.sale_id = s.id), 0)');
  } else if (filters.paymentStatus === 'partially_paid') {
    conditions.push('COALESCE((SELECT SUM(spf.amount) FROM sale_payments spf WHERE spf.sale_id = s.id), 0) > 0 AND COALESCE((SELECT SUM(spf.amount) FROM sale_payments spf WHERE spf.sale_id = s.id), 0) < s.total');
  } else if (filters.paymentStatus === 'unpaid') {
    conditions.push('s.total > 0 AND COALESCE((SELECT SUM(spf.amount) FROM sale_payments spf WHERE spf.sale_id = s.id), 0) = 0');
  }
  const rows = await db.getAllAsync<{
    id: number; invoice_number: string; customer_name: string | null; sale_date: string;
    total_amount: number; paid_amount: number; payment_method: PaymentMethod | null;
  }>(`
    SELECT s.id, s.invoice_number, s.customer_name_snapshot AS customer_name, s.sale_date,
      s.total AS total_amount,
      COALESCE((SELECT SUM(sp.amount) FROM sale_payments sp WHERE sp.sale_id = s.id), 0) AS paid_amount,
      (SELECT sp.payment_method FROM sale_payments sp WHERE sp.sale_id = s.id ORDER BY sp.id LIMIT 1) AS payment_method
    FROM sales s ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY s.sale_date DESC, s.id DESC LIMIT ? OFFSET ?
  `, [...params, pageSize + 1, page * pageSize]);
  return {
    sales: rows.slice(0, pageSize).map((row) => ({
      id: row.id, invoiceNumber: row.invoice_number, customerName: row.customer_name,
      saleDate: row.sale_date, totalAmount: row.total_amount, paymentMethod: row.payment_method,
      paidAmount: row.paid_amount, outstandingAmount: row.total_amount - row.paid_amount,
      paymentStatus: paymentStatus(row.total_amount, row.paid_amount),
    })),
    page, pageSize, hasMore: rows.length > pageSize,
  };
}
interface SaleTotals {
  paid: number;
  outstanding: number;
  status: SalePaymentStatus;
}

async function saleTotals(db: SQLiteDatabase, saleId: number, total: number): Promise<SaleTotals> {
  const row = await db.getFirstAsync<{ paid: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS paid FROM sale_payments WHERE sale_id = ?',
    [saleId],
  );
  const paid = row?.paid ?? 0;
  return { paid, outstanding: total - paid, status: paymentStatus(total, paid) };
}

async function legacyRequestMatches(db: SQLiteDatabase, saleId: number, input: CreateSaleInput): Promise<boolean> {
  const sale = await db.getFirstAsync<{ customer_id: number | null; customer_name_snapshot: string | null; total: number }>(
    'SELECT customer_id, customer_name_snapshot, total FROM sales WHERE id = ?', [saleId],
  );
  if (!sale || sale.customer_id !== (input.customerId ?? null)) return false;
  if (input.customerId == null && sale.customer_name_snapshot !== (input.customerName?.trim() || null)) return false;
  const rows = await db.getAllAsync<{ product_id: number; selling_unit_id: number | null; quantity: number; unit_price: number }>(
    'SELECT product_id, selling_unit_id, quantity, unit_price FROM sale_items WHERE sale_id = ? ORDER BY id', [saleId],
  );
  const requested = input.items.map((item) => [item.productId, item.sellingUnitId, item.quantity, item.sellingPricePaise]);
  if (JSON.stringify(rows.map((row) => [row.product_id, row.selling_unit_id, row.quantity, row.unit_price])) !== JSON.stringify(requested)) return false;
  const paid = await db.getFirstAsync<{ amount: number; payment_method: PaymentMethod | null }>(
    'SELECT COALESCE(SUM(amount), 0) amount, (SELECT payment_method FROM sale_payments WHERE sale_id = ? ORDER BY id LIMIT 1) payment_method FROM sale_payments WHERE sale_id = ?', [saleId, saleId],
  );
  const paymentAmount = input.paymentAmount ?? sale.total;
  return (paid?.amount ?? 0) === paymentAmount && (paid?.payment_method ?? null) === (paymentAmount > 0 ? input.paymentMethod ?? null : null);
}

export async function createSale(db: SQLiteDatabase, input: CreateSaleInput): Promise<{ id: number; invoiceNumber: string; total: number; paid: number; outstanding: number; paymentStatus: SalePaymentStatus }> {
  if (!input.items.length) throw new Error('Cart is empty.');
  const requestId = input.saleRequestId.trim();
  if (!requestId) throw new Error('Sale request ID is required.');
  if (input.paymentMethod != null && !METHODS.includes(input.paymentMethod)) throw new Error('Invalid payment method.');
  if (input.customerId !== undefined && input.customerId !== null && !validId(input.customerId)) throw new Error('Invalid customer ID.');
  if (input.paymentAmount != null && (!Number.isSafeInteger(input.paymentAmount) || input.paymentAmount < 0)) throw new Error('Invalid payment amount.');
  const fingerprint = requestFingerprint(input);
  let result!: { id: number; invoiceNumber: string; total: number; paid: number; outstanding: number; paymentStatus: SalePaymentStatus };
  await db.withExclusiveTransactionAsync(async (tx) => {
    const prior = await tx.getFirstAsync<{ id: number; invoice_number: string; total: number; sale_request_fingerprint: string | null }>(
      'SELECT id, invoice_number, total, sale_request_fingerprint FROM sales WHERE sale_request_id = ?', [requestId],
    );
    if (prior) {
      const matches = prior.sale_request_fingerprint
        ? prior.sale_request_fingerprint === fingerprint
        : await legacyRequestMatches(tx, prior.id, input);
      if (!matches) throw new Error('Sale request ID was already used for a different customer or sale.');
      const totals = await saleTotals(tx, prior.id, prior.total);
      result = { id: prior.id, invoiceNumber: prior.invoice_number, total: prior.total, paid: totals.paid, outstanding: totals.outstanding, paymentStatus: totals.status };
      return;
    }

    let customerSnapshot = input.customerName?.trim() || null;
    let customer: { id: number; name: string; is_active: 0 | 1 } | null = null;
    if (input.customerId != null) {
      customer = await tx.getFirstAsync<{ id: number; name: string; is_active: 0 | 1 }>('SELECT id,name,is_active FROM customers WHERE id=?', [input.customerId]);
      if (!customer || customer.is_active !== 1) throw new Error('Customer is no longer active.');
      customerSnapshot = customer.name;
    }

    const lines: { product: Product; unitName: string; rate: number; primaryQuantity: number; lineTotal: number }[] = [];
    let total = 0;
    for (const item of input.items) {
      if (!validId(item.productId) || !validId(item.sellingUnitId) || !validQuantity(item.quantity)) throw new Error('Invalid sale item.');
      const product = await getProductById(tx, item.productId);
      if (!product || product.is_active !== 1) throw new Error('A product is no longer available.');
      const primary = item.sellingUnitId === product.unit_id;
      const secondary = item.sellingUnitId === product.secondary_unit_id;
      if (!primary && !secondary) throw new Error('Invalid selling unit.');
      const rate = primary ? 1 : product.conversion_rate;
      const price = primary ? product.selling_price : product.secondary_selling_price;
      const unitName = primary ? product.unit_name : product.secondary_unit_name;
      if (rate == null || price == null || unitName == null) throw new Error('Invalid selling unit.');
      if (price !== item.sellingPricePaise) throw new Error('Product pricing or unit configuration changed.');
      const primaryQuantity = Number((item.quantity * rate).toFixed(6));
      if (!Number.isFinite(primaryQuantity) || primaryQuantity <= 0 || primaryQuantity > Number.MAX_SAFE_INTEGER) throw new Error('Invalid sale quantity.');
      const combined = input.items.filter((candidate) => candidate.productId === item.productId).reduce((sum, candidate) => sum + Number((candidate.quantity * (candidate.sellingUnitId === product.unit_id ? 1 : (product.conversion_rate ?? 0))).toFixed(6)), 0);
      if (product.track_inventory && combined > product.stock_quantity + 1e-9) throw new Error('Insufficient stock.');
      const lineTotal = Math.round(item.quantity * price);
      if (!Number.isSafeInteger(lineTotal)) throw new Error('Sale total is too large.');
      total += lineTotal;
      if (!Number.isSafeInteger(total)) throw new Error('Sale total is too large.');
      lines.push({ product, unitName, rate, primaryQuantity, lineTotal });
    }

    const paid = input.paymentAmount ?? total;
    if (!Number.isSafeInteger(paid) || paid < 0) throw new Error('Invalid payment amount.');
    if (paid > total) throw new Error('Payment cannot exceed sale total.');
    if (paid > 0 && !input.paymentMethod) throw new Error('Payment method is required.');
    if (total - paid > 0 && !customer) throw new Error('A registered customer is required for an outstanding balance.');
    const number = `INV-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const sale = await tx.runAsync(
      'INSERT INTO sales (invoice_number,sale_request_id,sale_request_fingerprint,customer_id,customer_name_snapshot,subtotal,total) VALUES (?,?,?,?,?,?,?)',
      [number, requestId, fingerprint, input.customerId ?? null, customerSnapshot, total, total],
    );
    for (const [index, line] of lines.entries()) {
      const item = input.items[index];
      const row = await tx.runAsync(
        'INSERT INTO sale_items (sale_id,product_id,product_name,unit_name,quantity,unit_price,unit_cost,total,selling_unit_id,conversion_rate,primary_quantity) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [sale.lastInsertRowId, line.product.id, line.product.name, line.unitName, item.quantity, item.sellingPricePaise, line.product.purchase_price, line.lineTotal, item.sellingUnitId, line.rate, line.primaryQuantity],
      );
      if (line.product.track_inventory) {
        await tx.runAsync("INSERT INTO stock_movements (product_id,sale_item_id,type,quantity,unit_cost,reason) VALUES (?,?,'sale',?,?,?)", [line.product.id, row.lastInsertRowId, -line.primaryQuantity, line.product.purchase_price, number]);
      }
    }
    if (paid > 0) await tx.runAsync('INSERT INTO sale_payments (sale_id,amount,payment_method) VALUES (?,?,?)', [sale.lastInsertRowId, paid, input.paymentMethod!]);
    result = { id: sale.lastInsertRowId, invoiceNumber: number, total, paid, outstanding: total - paid, paymentStatus: paymentStatus(total, paid) };
  });
  return result;
}

interface SaleRow { id: number; invoice_number: string; customer_id: number | null; customer_name_snapshot: string | null; sale_date: string; total: number; status: 'completed' | 'cancelled'; }
interface SaleItemRow { id: number; product_name: string; unit_name: string; quantity: number; unit_price: number; total: number; }
interface PaymentRow { id: number; amount: number; payment_method: PaymentMethod; reference_number: string | null; notes: string | null; payment_date: string; }

export async function getSaleReceipt(db: SQLiteDatabase, id: number): Promise<{
  sale: SaleRow & { paid_amount: number; outstanding_amount: number; payment_status: SalePaymentStatus };
  items: SaleItemRow[];
  payment: PaymentRow | null;
  payments: PaymentRow[];
} | null> {
  if (!validId(id)) throw new Error('Invalid sale ID.');
  const sale = await db.getFirstAsync<SaleRow>('SELECT id,invoice_number,customer_id,customer_name_snapshot,sale_date,total,status FROM sales WHERE id=?', [id]);
  if (!sale) return null;
  const payments = await db.getAllAsync<PaymentRow>('SELECT id,amount,payment_method,reference_number,notes,payment_date FROM sale_payments WHERE sale_id=? ORDER BY id', [id]);
  const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
  return {
    sale: { ...sale, paid_amount: paid, outstanding_amount: sale.total - paid, payment_status: paymentStatus(sale.total, paid) },
    items: await db.getAllAsync<SaleItemRow>('SELECT id,product_name,unit_name,quantity,unit_price,total FROM sale_items WHERE sale_id=? ORDER BY id', [id]),
    payment: payments[0] ?? null,
    payments,
  };
}
