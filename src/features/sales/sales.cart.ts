import type { Product } from '../products/products.types';
import type { SaleCartItem, SaleCartState } from './sales.types';

export const EMPTY_SALE_CART: SaleCartState = { customerName: '', items: [] };

function validQuantity(quantity: number): boolean {
  return Number.isFinite(quantity) && quantity > 0;
}

function makeItem(product: Product, quantity: number): SaleCartItem {
  if (!validQuantity(quantity) || quantity > product.stock_quantity) {
    throw new Error('Quantity exceeds available inventory.');
  }

  const normalizedQuantity = Number(quantity.toFixed(6));
  return {
    productId: product.id,
    productName: product.name,
    unit: product.unit_symbol || product.unit_name,
    quantity: normalizedQuantity,
    sellingPricePaise: product.selling_price,
    lineTotalPaise: Math.round(normalizedQuantity * product.selling_price),
    availableQuantity: product.stock_quantity,
  };
}

export function addCartItem(
  state: SaleCartState,
  product: Product,
  quantity = 1,
): SaleCartState {
  const existing = state.items.find((item) => item.productId === product.id);
  const nextQuantity = (existing?.quantity ?? 0) + quantity;
  const nextItem = makeItem(product, nextQuantity);
  return {
    ...state,
    items: existing
      ? state.items.map((item) => (item.productId === product.id ? nextItem : item))
      : [...state.items, nextItem],
  };
}

export function updateCartItem(
  state: SaleCartState,
  product: Product,
  quantity: number,
): SaleCartState {
  const nextItem = makeItem(product, quantity);
  return {
    ...state,
    items: state.items.map((item) => (item.productId === product.id ? nextItem : item)),
  };
}

export function removeCartItem(state: SaleCartState, productId: number): SaleCartState {
  return { ...state, items: state.items.filter((item) => item.productId !== productId) };
}

export function setCustomerName(state: SaleCartState, customerName: string): SaleCartState {
  return { ...state, customerName };
}

export function getCartTotalPaise(state: SaleCartState): number {
  return state.items.reduce((total, item) => total + item.lineTotalPaise, 0);
}
