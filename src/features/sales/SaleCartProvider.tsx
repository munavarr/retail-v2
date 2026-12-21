import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

import type { Product } from '../products/products.types';
import {
  addCartItem,
  clearCustomer,
  EMPTY_SALE_CART,
  getCartTotalPaise,
  removeCartItem,
  setCustomerName,
  setCustomer as setSelectedCustomer,
  updateCartItem,
  type SellingUnit,
} from './sales.cart';
import type { SaleCartState } from './sales.types';

interface SaleCartContextValue {
  state: SaleCartState;
  totalPaise: number;
  addProduct: (
    product: Product,
    unit: SellingUnit,
    quantity?: number,
  ) => string | null;
  updateProduct: (
    product: Product,
    unit: SellingUnit,
    quantity: number,
    item: SaleCartState['items'][number],
  ) => string | null;
  removeProduct: (item: SaleCartState['items'][number]) => void;
  reset: () => void;
  setCustomer: (name: string) => void;
  selectCustomer: (id: number, name: string) => void;
  clearCustomer: () => void;
}

const SaleCartContext = createContext<SaleCartContextValue | null>(null);

export function SaleCartProvider({
  children,
}: PropsWithChildren): ReactElement {
  const [state, setState] = useState(EMPTY_SALE_CART);
  const current = useRef(state);
  const commit = useCallback((next: SaleCartState) => {
    current.current = next;
    setState(next);
  }, []);
  const addProduct = useCallback<SaleCartContextValue['addProduct']>(
    (product, unit, quantity) => {
      try {
        commit(addCartItem(current.current, product, unit, quantity));
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Unable to add item.';
      }
    },
    [commit],
  );
  const updateProduct = useCallback<SaleCartContextValue['updateProduct']>(
    (product, unit, quantity, item) => {
      try {
        commit(updateCartItem(current.current, product, unit, quantity, item));
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'Unable to update item.';
      }
    },
    [commit],
  );
  const removeProduct = useCallback<SaleCartContextValue['removeProduct']>(
    (item) => commit(removeCartItem(current.current, item)),
    [commit],
  );
  const setCustomer = useCallback(
    (name: string) => commit(setCustomerName(current.current, name)),
    [commit],
  );
  const selectCustomer = useCallback(
    (id: number, name: string) => commit(setSelectedCustomer(current.current, id, name)),
    [commit],
  );
  const clearSelectedCustomer = useCallback(() => commit(clearCustomer(current.current)), [commit]);
  const reset = useCallback(() => commit(EMPTY_SALE_CART), [commit]);
  const totalPaise = useMemo(
    () => getCartTotalPaise({ items: state.items }),
    [state.items],
  );
  const value = useMemo<SaleCartContextValue>(
    () => ({
      state,
      totalPaise,
      addProduct,
      updateProduct,
      removeProduct,
      setCustomer,
      selectCustomer,
      clearCustomer: clearSelectedCustomer,
      reset,
    }),
    [
      state,
      totalPaise,
      addProduct,
      updateProduct,
      removeProduct,
      setCustomer,
      selectCustomer,
      clearSelectedCustomer,
      reset,
    ],
  );

  return (
    <SaleCartContext.Provider value={value}>
      {children}
    </SaleCartContext.Provider>
  );
}

export function useSaleCart(): SaleCartContextValue {
  const context = useContext(SaleCartContext);
  if (!context)
    throw new Error('useSaleCart must be used within SaleCartProvider.');
  return context;
}
