import { createContext, useContext, useMemo, useState, type PropsWithChildren, type ReactElement } from 'react';

import type { Product } from '../products/products.types';
import {
  addCartItem,
  EMPTY_SALE_CART,
  getCartTotalPaise,
  removeCartItem,
  setCustomerName,
  updateCartItem,
} from './sales.cart';
import type { SaleCartState } from './sales.types';

interface SaleCartContextValue {
  state: SaleCartState;
  totalPaise: number;
  addProduct: (product: Product, quantity?: number) => void;
  updateProduct: (product: Product, quantity: number) => void;
  removeProduct: (productId: number) => void;
  setCustomer: (name: string) => void;
}

const SaleCartContext = createContext<SaleCartContextValue | null>(null);

export function SaleCartProvider({ children }: PropsWithChildren): ReactElement {
  const [state, setState] = useState(EMPTY_SALE_CART);
  const value = useMemo<SaleCartContextValue>(() => ({
    state,
    totalPaise: getCartTotalPaise(state),
    addProduct: (product, quantity) => setState((current) => addCartItem(current, product, quantity)),
    updateProduct: (product, quantity) => setState((current) => updateCartItem(current, product, quantity)),
    removeProduct: (productId) => setState((current) => removeCartItem(current, productId)),
    setCustomer: (name) => setState((current) => setCustomerName(current, name)),
  }), [state]);

  return <SaleCartContext.Provider value={value}>{children}</SaleCartContext.Provider>;
}

export function useSaleCart(): SaleCartContextValue {
  const context = useContext(SaleCartContext);
  if (!context) throw new Error('useSaleCart must be used within SaleCartProvider.');
  return context;
}
