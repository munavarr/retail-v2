import type { SQLiteDatabase } from 'expo-sqlite';
import type { Product } from '../products/products.types';
import type { CreateSaleInput } from './sales.types';

export interface SaleProductPage { products: Product[]; page: number; pageSize: number; hasMore: boolean; }
export async function searchSaleProducts(db: SQLiteDatabase, search: string, page = 0, pageSize = 20): Promise<SaleProductPage> {
  const products = await db.getAllAsync<Product>(`SELECT p.*, u.name unit_name, u.symbol unit_symbol, su.name secondary_unit_name, su.symbol secondary_unit_symbol, COALESCE(s.quantity,0) stock_quantity FROM products p JOIN units u ON u.id=p.unit_id LEFT JOIN units su ON su.id=p.secondary_unit_id LEFT JOIN product_stock s ON s.product_id=p.id WHERE p.is_active=1 AND (p.name LIKE ? OR p.sku LIKE ? OR p.barcode LIKE ?) ORDER BY p.name LIMIT ? OFFSET ?`, [`%${search}%`,`%${search}%`,`%${search}%`, pageSize + 1, page * pageSize]);
  return { products: products.slice(0, pageSize), page, pageSize, hasMore: products.length > pageSize };
}

export async function createSale(db: SQLiteDatabase, input: CreateSaleInput): Promise<{ id: number; invoiceNumber: string }> {
  if (!input.items.length) throw new Error('Cart is empty.');
  let result!: { id: number; invoiceNumber: string };
  await db.withExclusiveTransactionAsync(async (tx) => {
    const invoice = `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const latest: (Product & { unit_cost?: number })[] = [];
    let total = 0;
    for (const item of input.items) {
      const product = await tx.getFirstAsync<Product>('SELECT p.*, u.name unit_name, u.symbol unit_symbol, su.name secondary_unit_name, su.symbol secondary_unit_symbol, COALESCE(s.quantity,0) stock_quantity FROM products p JOIN units u ON u.id=p.unit_id LEFT JOIN units su ON su.id=p.secondary_unit_id LEFT JOIN product_stock s ON s.product_id=p.id WHERE p.id=?', [item.productId]);
      if (!product || !product.is_active) throw new Error('A product is no longer available.');
      const unitId = item.sellingUnitId === product.unit_id ? product.unit_id : product.secondary_unit_id;
      const rate = item.sellingUnitId === product.unit_id ? 1 : product.conversion_rate;
      const price = item.sellingUnitId === product.unit_id ? product.selling_price : product.secondary_selling_price;
      if (!unitId || rate == null || price == null || rate !== item.conversionRate || price !== item.sellingPricePaise) throw new Error('Product pricing or unit configuration changed.');
      if (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.primaryQuantity <= 0 || Math.abs(item.primaryQuantity - item.quantity * rate) > 1e-6) throw new Error('Invalid sale quantity.');
      const combined = input.items.filter(i => i.productId === item.productId).reduce((sum, i) => sum + i.primaryQuantity, 0);
      if (product.track_inventory && combined > product.stock_quantity + 1e-9) throw new Error('Insufficient stock.');
      const line = Math.round(item.quantity * price);
      if (!Number.isSafeInteger(line)) throw new Error('Sale total is too large.');
      total += line; latest.push(product);
    }
    if (!Number.isSafeInteger(total)) throw new Error('Sale total is too large.');
    const sale = await tx.runAsync('INSERT INTO sales (invoice_number, customer_name_snapshot, subtotal, total) VALUES (?, ?, ?, ?)', [invoice, input.customerName?.trim() || null, total, total]);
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

export async function getSaleReceipt(db: SQLiteDatabase, id: number) {
  const sale = await db.getFirstAsync<any>('SELECT * FROM sales WHERE id=?', [id]);
  if (!sale) return null;
  const items = await db.getAllAsync<any>('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id', [id]);
  const payment = await db.getFirstAsync<any>('SELECT * FROM sale_payments WHERE sale_id=? ORDER BY id LIMIT 1', [id]);
  return { sale, items, payment };
}
