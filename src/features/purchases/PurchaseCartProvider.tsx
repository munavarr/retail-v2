import {
  createContext,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';
import type { Product } from '../products/products.types';
import {
  EMPTY_PURCHASE_CART,
  changeItem,
  purchaseTotal,
  removePurchaseItem,
  type PurchaseCartItem,
  type PurchaseCartState,
  type PurchaseUnit,
} from './purchases.cart';
interface Value {
  state: PurchaseCartState;
  totalPaise: number;
  saveItem: (
    p: Product,
    u: PurchaseUnit,
    q: number,
    price: number,
    update: boolean,
    editing?: PurchaseCartItem,
  ) => string | null;
  removeItem: (i: PurchaseCartItem) => void;
  setField: (
    key: 'supplierId' | 'supplierInvoiceNumber' | 'purchaseDate' | 'notes',
    value: string | number | null,
  ) => void;
  reset: () => void;
}
function emptyCart(): PurchaseCartState {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { ...EMPTY_PURCHASE_CART, purchaseDate: date, items: [] };
}
const Context = createContext<Value | null>(null);
export function PurchaseCartProvider({
  children,
}: PropsWithChildren): ReactElement {
  const [state, setState] = useState(emptyCart);
  const value = useMemo<Value>(
    () => ({
      state,
      totalPaise: purchaseTotal(state),
      saveItem: (p, u, q, price, update, editing) => {
        try {
          setState(changeItem(state, p, u, q, price, update, editing));
          return null;
        } catch (e) {
          return e instanceof Error ? e.message : 'Unable to update item.';
        }
      },
      removeItem: (i) => setState((s) => removePurchaseItem(s, i)),
      setField: (key, value) => setState((s) => ({ ...s, [key]: value })),
      reset: () => setState(emptyCart()),
    }),
    [state],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function usePurchaseCart() {
  const value = useContext(Context);
  if (!value)
    throw new Error(
      'usePurchaseCart must be used within PurchaseCartProvider.',
    );
  return value;
}
