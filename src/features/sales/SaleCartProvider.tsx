import { createContext, useContext, useMemo, useState, type PropsWithChildren, type ReactElement } from 'react';

import type { Product } from '../products/products.types';
import {
  addCartItem,
  EMPTY_SALE_CART,
  getCartTotalPaise,
  removeCartItem,
  setCustomerName,
  updateCartItem,
  type SellingUnit,
} from './sales.cart';
import type { SaleCartState } from './sales.types';

interface SaleCartContextValue {
  state: SaleCartState;
  totalPaise: number;
  addProduct: (product: Product, unit: SellingUnit, quantity?: number) => string | null;
  updateProduct: (product: Product, unit: SellingUnit, quantity: number, item: SaleCartState['items'][number]) => string | null;
  removeProduct: (item: SaleCartState['items'][number]) => void;
  reset: () => void;
  setCustomer: (name: string) => void;
}

const SaleCartContext = createContext<SaleCartContextValue | null>(null);

export function SaleCartProvider({ children }: PropsWithChildren): ReactElement {
  const [state, setState] = useState(EMPTY_SALE_CART);
  const value = useMemo<SaleCartContextValue>(() => ({
    state,
    totalPaise: getCartTotalPaise(state),
    addProduct: (product, unit, quantity) => { try { setState(current => addCartItem(current, product, unit, quantity)); return null; } catch (e) { return e instanceof Error ? e.message : 'Unable to add item.'; } },
    updateProduct: (product, unit, quantity, item) => { try { setState(current => updateCartItem(current, product, unit, quantity, item)); return null; } catch (e) { return e instanceof Error ? e.message : 'Unable to update item.'; } },
    removeProduct: (item) => setState(current => removeCartItem(current, item)),
    setCustomer: (name) => setState((current) => setCustomerName(current, name)),
    reset: () => setState(EMPTY_SALE_CART),
  }), [state]);

  return <SaleCartContext.Provider value={value}>{children}</SaleCartContext.Provider>;
}

export function useSaleCart(): SaleCartContextValue {
  const context = useContext(SaleCartContext);
  if (!context) throw new Error('useSaleCart must be used within SaleCartProvider.');
  return context;
}
