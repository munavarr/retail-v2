import type { SQLiteDatabase } from 'expo-sqlite';
import { getProducts } from '../products/products.repository';
import type { Product } from '../products/products.types';
import type { CreateSaleInput } from './sales.types';

export interface SaleProductPage { products: Product[]; page: number; pageSize: number; hasMore: boolean; }
export async function searchSaleProducts(db: SQLiteDatabase, search: string, page = 0, pageSize = 20): Promise<SaleProductPage> {
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize >= 200) throw new Error('Invalid pagination.');
  const products = await getProducts(db, { search, limit: pageSize + 1, offset: page * pageSize });
  return { products: products.slice(0, pageSize), page, pageSize, hasMore: products.length > pageSize };
}

export async function createSale(db: SQLiteDatabase, input: CreateSaleInput): Promise<{ id: number; invoiceNumber: string }> {
  if (!input.items.length) throw new Error('Cart is empty.');
  if (!input.saleRequestId.trim()) throw new Error('Sale request ID is required.');
  if (!['cash', 'upi', 'card', 'bank_transfer', 'other'].includes(input.paymentMethod)) throw new Error('Invalid payment method.');
  let result!: { id: number; invoiceNumber: string };
  await db.withExclusiveTransactionAsync(async (tx) => {
    const existing = await tx.getFirstAsync<{ id: number; invoice_number: string }>('SELECT id, invoice_number FROM sales WHERE sale_request_id = ?', [input.saleRequestId]);
    if (existing) { result = { id: existing.id, invoiceNumber: existing.invoice_number }; return; }
    const invoice = `INV-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const latest: (Product & { unit_cost?: number })[] = [];
    const lineKeys = new Set<string>();
    let total = 0;
    for (const item of input.items) {
      const product = await tx.getFirstAsync<Product>('SELECT p.*, u.name unit_name, u.symbol unit_symbol, su.name secondary_unit_name, su.symbol secondary_unit_symbol, COALESCE(s.quantity,0) stock_quantity FROM products p JOIN units u ON u.id=p.unit_id LEFT JOIN units su ON su.id=p.secondary_unit_id LEFT JOIN product_stock s ON s.product_id=p.id WHERE p.id=?', [item.productId]);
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
    const sale = await tx.runAsync('INSERT INTO sales (invoice_number, sale_request_id, customer_name_snapshot, subtotal, total) VALUES (?, ?, ?, ?, ?)', [invoice, input.saleRequestId, input.customerName?.trim() || null, total, total]);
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
