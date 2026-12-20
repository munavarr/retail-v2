import type { SQLiteDatabase } from 'expo-sqlite';
import type { CreatePurchaseInput, PurchaseHistory, PurchaseHistoryFilters } from './purchases.types';
import type { PaymentMethod } from '../sales/sales.types';

const METHODS: PaymentMethod[] = ['cash', 'upi', 'card', 'bank_transfer', 'other'];
const validId = (v: number) => Number.isSafeInteger(v) && v > 0;
const validQty = (v: number) => Number.isFinite(v) && v > 0 && /^\d+(\.\d{1,6})?$/.test(String(v));
function pageArgs(page: number, pageSize: number) { if (!Number.isSafeInteger(page) || page < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize >= 200) throw new Error('Invalid pagination.'); }

export async function createPurchase(db: SQLiteDatabase, input: CreatePurchaseInput): Promise<{ id: number; purchaseNumber: string; total: number; outstanding: number }> {
  if (!input.purchaseRequestId.trim()) throw new Error('A purchase request ID is required.');
  if (!input.items.length) throw new Error('Purchase must contain items.');
  const payments = input.payments ?? [];
  for (const p of payments) if (!Number.isSafeInteger(p.amount) || p.amount <= 0 || !METHODS.includes(p.paymentMethod)) throw new Error('Invalid payment.');
  let result!: { id: number; purchaseNumber: string; total: number; outstanding: number };
  await db.withExclusiveTransactionAsync(async (tx) => {
    const prior = await tx.getFirstAsync<{ id: number; purchase_number: string; total: number }>('SELECT id, purchase_number, total FROM purchases WHERE purchase_request_id = ?', [input.purchaseRequestId]);
    if (prior) { const paid = await tx.getFirstAsync<{ paid: number }>('SELECT COALESCE(SUM(amount),0) paid FROM purchase_payments WHERE purchase_id=?', [prior.id]); result = { id: prior.id, purchaseNumber: prior.purchase_number, total: prior.total, outstanding: prior.total - (paid?.paid ?? 0) }; return; }
    const supplier = input.supplierId == null ? null : await tx.getFirstAsync<{ id: number; name: string }>('SELECT id,name FROM suppliers WHERE id=? AND is_active=1', [input.supplierId]);
    if (input.supplierId != null && !supplier) throw new Error('Supplier not found.');
    const lines: { p: any; unit: any; primary: number; total: number; cost: number }[] = []; let total = 0;
    for (const item of input.items) {
      if (!validId(item.productId) || !validId(item.unitId) || !validQty(item.quantity) || !Number.isSafeInteger(item.unitCost) || item.unitCost < 0) throw new Error('Invalid purchase item.');
      const p = await tx.getFirstAsync<any>('SELECT p.*, u.name unit_name, su.name secondary_unit_name FROM products p JOIN units u ON u.id=p.unit_id LEFT JOIN units su ON su.id=p.secondary_unit_id WHERE p.id=? AND p.is_active=1', [item.productId]);
      if (!p) throw new Error('Product not found.');
      const primaryUnit = item.unitId === p.unit_id; const secondaryUnit = item.unitId === p.secondary_unit_id;
      if (!primaryUnit && !secondaryUnit) throw new Error('Unit is not configured for this product.');
      if (secondaryUnit && (!Number.isFinite(p.conversion_rate) || p.conversion_rate <= 0)) throw new Error('Invalid conversion rate.');
      const rate = primaryUnit ? 1 : p.conversion_rate; const primary = Number((item.quantity * rate).toFixed(6));
      const line = Math.round(item.quantity * item.unitCost); if (!Number.isSafeInteger(line) || !Number.isSafeInteger(primary)) throw new Error('Purchase total is too large.');
      total += line; if (!Number.isSafeInteger(total)) throw new Error('Purchase total is too large.');
      lines.push({ p, unit: { id: item.unitId, name: primaryUnit ? p.unit_name : p.secondary_unit_name }, primary, total: line, cost: item.unitCost });
      if (item.updatePurchasePrice) { const normalized = Math.round(item.unitCost / rate); if (!Number.isSafeInteger(normalized)) throw new Error('Invalid normalized purchase price.'); await tx.runAsync('UPDATE products SET purchase_price=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', [normalized, p.id]); }
    }
    const paid = payments.reduce((s, p) => s + p.amount, 0); if (paid > total) throw new Error('Payments cannot exceed purchase total.'); if (paid < total && !supplier) throw new Error('Supplier is required for an outstanding balance.');
    const number = `PUR-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;
    const purchase = await tx.runAsync('INSERT INTO purchases (purchase_number,purchase_request_id,supplier_invoice_number,supplier_id,supplier_name_snapshot,subtotal,total,notes,purchase_date) VALUES (?,?,?,?,?,?,?, ?, COALESCE(?,CURRENT_TIMESTAMP))', [number,input.purchaseRequestId,input.supplierInvoiceNumber?.trim() || null,input.supplierId ?? null,supplier?.name ?? null,total,total,input.notes?.trim() || null,input.purchaseDate ?? null]);
    for (const [index, line] of lines.entries()) { const item = input.items[index]; const rate = item.unitId === line.p.unit_id ? 1 : line.p.conversion_rate; const row = await tx.runAsync('INSERT INTO purchase_items (purchase_id,product_id,product_name,unit_name,quantity,unit_cost,total,purchase_unit_id,conversion_rate,primary_quantity) VALUES (?,?,?,?,?,?,?,?,?,?)', [purchase.lastInsertRowId,line.p.id,line.p.name,line.unit.name,item.quantity,line.cost,line.total,item.unitId,rate,line.primary]); await tx.runAsync("INSERT INTO stock_movements (product_id,purchase_item_id,type,quantity,unit_cost,reference_id) VALUES (?,?,'purchase',?,?,?)", [line.p.id,row.lastInsertRowId,line.primary,Math.round(line.cost / rate),input.purchaseRequestId]); }
    for (const p of payments) await tx.runAsync('INSERT INTO purchase_payments (purchase_id,amount,payment_method,reference_number,notes) VALUES (?,?,?,?,?)', [purchase.lastInsertRowId,p.amount,p.paymentMethod,p.referenceNumber?.trim() || null,p.notes?.trim() || null]);
    result = { id: purchase.lastInsertRowId, purchaseNumber: number, total, outstanding: total - paid };
  }); return result;
}

export async function getPurchasesHistory(db: SQLiteDatabase, filters: PurchaseHistoryFilters = {}, page = 0, pageSize = 20): Promise<{ purchases: PurchaseHistory[]; page: number; pageSize: number; hasMore: boolean }> { pageArgs(page,pageSize); const c: string[]=[]; const p: (string|number)[]=[]; if(filters.search?.trim()){c.push('(purchase_number LIKE ? OR COALESCE(supplier_name_snapshot,\'\') LIKE ?)');p.push(`%${filters.search.trim()}%`,`%${filters.search.trim()}%`);} if(filters.supplierId){c.push('supplier_id=?');p.push(filters.supplierId);} const rows=await db.getAllAsync<any>(`SELECT p.id,p.purchase_number,p.supplier_name_snapshot supplier_name,p.purchase_date,p.total total_amount,COALESCE((SELECT SUM(amount) FROM purchase_payments WHERE purchase_id=p.id),0) paid_amount FROM purchases p ${c.length?`WHERE ${c.join(' AND ')}`:''} ORDER BY purchase_date DESC,id DESC LIMIT ? OFFSET ?`,[...p,pageSize+1,page*pageSize]); return {purchases:rows.slice(0,pageSize).map(r=>({...r,outstanding_amount:r.total_amount-r.paid_amount})),page,pageSize,hasMore:rows.length>pageSize}; }
export async function getPurchaseDetails(db: SQLiteDatabase, id: number): Promise<any> { if(!validId(id)) throw new Error('Invalid purchase ID.'); const purchase=await db.getFirstAsync<any>('SELECT * FROM purchases WHERE id=?',[id]); if(!purchase)return null; return {purchase,items:await db.getAllAsync('SELECT * FROM purchase_items WHERE purchase_id=? ORDER BY id',[id]),payments:await db.getAllAsync('SELECT * FROM purchase_payments WHERE purchase_id=? ORDER BY id',[id])}; }
