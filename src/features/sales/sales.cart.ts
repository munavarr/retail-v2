import type { Product } from '../products/products.types';
import type { SaleCartItem, SaleCartState } from './sales.types';

export const EMPTY_SALE_CART: SaleCartState = { customerId: null, customerName: '', items: [] };
export type SellingUnit = { id: number; label: string; conversionRate: number; pricePaise: number };
export function sellingUnits(product: Product): SellingUnit[] {
  const units: SellingUnit[] = [{ id: product.unit_id, label: product.unit_symbol || product.unit_name, conversionRate: 1, pricePaise: product.selling_price }];
  if (product.secondary_unit_id && product.secondary_unit_symbol && product.conversion_rate != null && product.conversion_rate > 0) units.push({ id: product.secondary_unit_id, label: product.secondary_unit_symbol, conversionRate: product.conversion_rate, pricePaise: product.secondary_selling_price ?? Math.round(product.selling_price * product.conversion_rate) });
  return units;
}
const quantityOk = (q: number) => Number.isFinite(q) && q > 0 && /^\d+(\.\d{1,6})?$/.test(String(q));
const moneyOk = (n: number) => Number.isSafeInteger(n) && n >= 0;
function makeItem(product: Product, unit: SellingUnit, quantity: number): SaleCartItem {
  const q = Number(quantity.toFixed(6)); const total = Math.round(q * unit.pricePaise);
  if (!moneyOk(total)) throw new Error('Total is too large.');
  return { productId: product.id, productName: product.name, unit: unit.label, sellingUnitId: unit.id, conversionRate: unit.conversionRate, quantity: q, primaryQuantity: Number((q * unit.conversionRate).toFixed(6)), trackInventory: Boolean(product.track_inventory), sellingPricePaise: unit.pricePaise, lineTotalPaise: total, availableQuantity: product.stock_quantity };
}
export function getCartItemError(state: SaleCartState, product: Product, unit: SellingUnit, quantity: number, editing?: SaleCartItem): string | null {
  if (!quantityOk(quantity)) return 'Enter a positive quantity with up to 6 decimal places.';
  if (!unit || !moneyOk(unit.pricePaise)) return 'Selling unit is unavailable.';
  if (state.items.some(i => i !== editing && i.productId === product.id && i.sellingUnitId === unit.id)) return 'This unit is already in the cart.';
  const candidate = makeItem(product, unit, quantity);
  const combined = state.items.filter(i => i.productId === product.id && i !== editing).reduce((sum, i) => sum + i.primaryQuantity, 0) + candidate.primaryQuantity;
  if (product.track_inventory && combined > product.stock_quantity + 1e-9) return 'Quantity exceeds available inventory.';
  return null;
}
export function addCartItem(state: SaleCartState, product: Product, unit: SellingUnit, quantity = 1): SaleCartState { const error = getCartItemError(state, product, unit, quantity); if (error) throw new Error(error); return { ...state, items: [...state.items, makeItem(product, unit, quantity)] }; }
export function updateCartItem(state: SaleCartState, product: Product, unit: SellingUnit, quantity: number, item: SaleCartItem): SaleCartState { const error = getCartItemError(state, product, unit, quantity, item); if (error) throw new Error(error); return { ...state, items: state.items.map(i => i === item ? makeItem(product, unit, quantity) : i) }; }
export function removeCartItem(state: SaleCartState, item: SaleCartItem): SaleCartState { return { ...state, items: state.items.filter(i => i !== item) }; }
export function setCustomerName(state: SaleCartState, customerName: string): SaleCartState { return state.customerName === customerName ? state : { ...state, customerName }; }
export function setCustomer(state: SaleCartState, customerId: number, customerName: string): SaleCartState { return state.customerId === customerId && state.customerName === customerName ? state : { ...state, customerId, customerName }; }
export function clearCustomer(state: SaleCartState): SaleCartState { return state.customerId === null && state.customerName === '' ? state : { ...state, customerId: null, customerName: '' }; }
export function getCartTotalPaise(state: Pick<SaleCartState, 'items'>): number { const total = state.items.reduce((sum, item) => sum + item.lineTotalPaise, 0); if (!moneyOk(total)) throw new Error('Cart total is too large.'); return total; }
