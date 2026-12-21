import type { SQLiteDatabase } from 'expo-sqlite';
import { getProductById, getProducts } from '../products/products.repository';
import type { Product } from '../products/products.types';
import type { CreateSaleInput, PaymentMethod, SaleHistory, SaleHistoryFilters } from './sales.types';

export interface SaleProductPage { products: Product[]; page: number; pageSize: number; hasMore: boolean; }
export async function searchSaleProducts(db: SQLiteDatabase, search: string, page = 0, pageSize = 20): Promise<SaleProductPage> {
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize >= 200) throw new Error('Invalid pagination.');
  const products = await getProducts(db, { search, limit: pageSize + 1, offset: page * pageSize });
  return { products: products.slice(0, pageSize), page, pageSize, hasMore: products.length > pageSize };
}

export interface SaleHistoryPage {
  sales: SaleHistory[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export async function getSalesHistory(
  db: SQLiteDatabase,
  filters: SaleHistoryFilters = {},
  page = 0,
  pageSize = 20,
): Promise<SaleHistoryPage> {
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize >= 200) {
    throw new Error('Invalid pagination.');
  }
  if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) {
    throw new Error('Invalid date range.');
  }

  const conditions: string[] = [];
  const params: (string | number)[] = [];
  const search = filters.search?.trim();
  if (search) {
    conditions.push('(s.invoice_number LIKE ? OR COALESCE(s.customer_name_snapshot, \'\') LIKE ?)');
    const pattern = `%${search}%`;
    params.push(pattern, pattern);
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

  const rows = await db.getAllAsync<{
    id: number; invoice_number: string; customer_name: string | null;
    sale_date: string; total_amount: number; payment_method: PaymentMethod | null;
  }>(`
    SELECT s.id, s.invoice_number, s.customer_name_snapshot AS customer_name,
      s.sale_date, s.total AS total_amount,
      (SELECT sp.payment_method FROM sale_payments sp WHERE sp.sale_id = s.id ORDER BY sp.id LIMIT 1) AS payment_method
    FROM sales s
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ORDER BY s.sale_date DESC, s.id DESC
    LIMIT ? OFFSET ?
  `, [...params, pageSize + 1, page * pageSize]);

  return {
    sales: rows.slice(0, pageSize).map((row) => ({
      id: row.id, invoiceNumber: row.invoice_number, customerName: row.customer_name,
      saleDate: row.sale_date, totalAmount: row.total_amount, paymentMethod: row.payment_method,
    })),
    page, pageSize, hasMore: rows.length > pageSize,
  };
}

export async function createSale(db: SQLiteDatabase, input: CreateSaleInput): Promise<{ id: number; invoiceNumber: string }> {
  if (!input.items.length) throw new Error('Cart is empty.');
  if (!input.saleRequestId.trim()) throw new Error('Sale request ID is required.');
  if (!['cash', 'upi', 'card', 'bank_transfer', 'other'].includes(input.paymentMethod)) throw new Error('Invalid payment method.');
  if (input.customerId !== undefined && input.customerId !== null && (!Number.isSafeInteger(input.customerId) || input.customerId <= 0)) {
    throw new Error('Invalid customer ID.');
  }
  let result!: { id: number; invoiceNumber: string };
  await db.withExclusiveTransactionAsync(async (tx) => {
    let customerSnapshot = input.customerName?.trim() || null;
    if (input.customerId !== undefined && input.customerId !== null) {
      const customer = await tx.getFirstAsync<{ id: number; name: string; is_active: 0 | 1 }>(
        'SELECT id, name, is_active FROM customers WHERE id = ?',
        [input.customerId],
      );
      if (!customer || customer.is_active !== 1) throw new Error('Customer is no longer active.');
      customerSnapshot = customer.name;
    }
    const existing = await tx.getFirstAsync<{ id: number; invoice_number: string; customer_id: number | null; customer_name_snapshot: string | null }>('SELECT id, invoice_number, customer_id, customer_name_snapshot FROM sales WHERE sale_request_id = ?', [input.saleRequestId]);
    if (existing) {
      const sameCustomer = existing.customer_id !== null && existing.customer_id === (input.customerId ?? null);
      const sameWalkIn = existing.customer_id === null && (input.customerId ?? null) === null && existing.customer_name_snapshot === customerSnapshot;
      if (!sameCustomer && !sameWalkIn) {
        throw new Error('Sale request ID is already associated with a different customer.');
      }
      result = { id: existing.id, invoiceNumber: existing.invoice_number };
      return;
    }
    const invoice = `INV-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const latest: (Product & { unit_cost?: number })[] = [];
    const lineKeys = new Set<string>();
    let total = 0;
    for (const item of input.items) {
      const product = await getProductById(tx, item.productId);
      if (!product || !product.is_active) throw new Error('A product is no longer available.');
      const isPrimary = item.sellingUnitId === product.unit_id;
      const isSecondary = product.secondary_unit_id != null && item.sellingUnitId === product.secondary_unit_id;
      if (!isPrimary && !isSecondary) throw new Error('Invalid selling unit.');
      const rate = isPrimary ? 1 : product.conversion_rate;
      const price = isPrimary ? product.selling_price : product.secondary_selling_price;
      const key = `${item.productId}:${item.sellingUnitId}`;
      if (lineKeys.has(key)) throw new Error('Duplicate product unit line.'); lineKeys.add(key);
      if (rate == null || price == null || price !== item.sellingPricePaise) throw new Error('Product pricing or unit configuration changed.');
      if (!/^\d+(\.\d{1,6})?$/.test(String(item.quantity)) || !Number.isFinite(item.quantity) || item.quantity <= 0) throw new Error('Invalid sale quantity.');
      const primaryQuantity = Number((item.quantity * rate).toFixed(6));
      if (!(primaryQuantity > 0) || !Number.isFinite(primaryQuantity)) throw new Error('Invalid sale quantity.');
      const combined = input.items.filter(i => i.productId === item.productId).reduce((sum, i) => sum + Number((i.quantity * (i.sellingUnitId === product.unit_id ? 1 : (product.conversion_rate ?? 0))).toFixed(6)), 0);
      if (product.track_inventory && combined > product.stock_quantity + 1e-9) throw new Error('Insufficient stock.');
      const line = Math.round(item.quantity * price);
      if (!Number.isSafeInteger(line)) throw new Error('Sale total is too large.');
      total += line; latest.push(product); item.primaryQuantity = primaryQuantity;
    }
    if (!Number.isSafeInteger(total)) throw new Error('Sale total is too large.');
    const sale = await tx.runAsync('INSERT INTO sales (invoice_number, sale_request_id, customer_id, customer_name_snapshot, subtotal, total) VALUES (?, ?, ?, ?, ?, ?)', [invoice, input.saleRequestId, input.customerId ?? null, customerSnapshot, total, total]);
    for (const item of input.items) {
      const product = latest.find(p => p.id === item.productId)!;
      const line = Math.round(item.quantity * item.sellingPricePaise);
      const result = await tx.runAsync('INSERT INTO sale_items (sale_id, product_id, product_name, unit_name, quantity, unit_price, unit_cost, total, selling_unit_id, conversion_rate, primary_quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [sale.lastInsertRowId, product.id, product.name, item.unit, item.quantity, item.sellingPricePaise, product.purchase_price, line, item.sellingUnitId, item.conversionRate, item.primaryQuantity]);
      if (product.track_inventory) await tx.runAsync("INSERT INTO stock_movements (product_id, sale_item_id, type, quantity, unit_cost, reason) VALUES (?, ?, 'sale', ?, ?, ?)", [product.id, result.lastInsertRowId, -item.primaryQuantity, product.purchase_price, invoice]);
    }
    if (total > 0) await tx.runAsync('INSERT INTO sale_payments (sale_id, amount, payment_method) VALUES (?, ?, ?)', [sale.lastInsertRowId, total, input.paymentMethod]);
    result = { id: sale.lastInsertRowId, invoiceNumber: invoice };
  });
  return result;
}

interface SaleRow { id: number; invoice_number: string; customer_name_snapshot: string | null; sale_date: string; total: number; }
interface SaleItemRow { id: number; product_name: string; unit_name: string; quantity: number; unit_price: number; total: number; }
interface PaymentRow { payment_method: string; amount: number; }
export async function getSaleReceipt(db: SQLiteDatabase, id: number): Promise<{ sale: SaleRow; items: SaleItemRow[]; payment: PaymentRow | null } | null> {
  const sale = await db.getFirstAsync<SaleRow>('SELECT id, invoice_number, customer_name_snapshot, sale_date, total FROM sales WHERE id=?', [id]);
  if (!sale) return null;
  const items = await db.getAllAsync<SaleItemRow>('SELECT id, product_name, unit_name, quantity, unit_price, total FROM sale_items WHERE sale_id=? ORDER BY id', [id]);
  const payment = await db.getFirstAsync<PaymentRow>('SELECT payment_method, amount FROM sale_payments WHERE sale_id=? ORDER BY id LIMIT 1', [id]);
  return { sale, items, payment };
}
