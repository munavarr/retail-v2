import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Plus, Pencil, Trash2, X } from 'lucide-react-native';
import { usePurchaseCart } from '../../src/features/purchases/PurchaseCartProvider';
import {
  purchaseUnits,
  type PurchaseUnit,
} from '../../src/features/purchases/purchases.cart';
import {
  getProducts,
  getProductById,
} from '../../src/features/products/products.repository';
import {
  getSupplierById,
  getSuppliers,
} from '../../src/features/suppliers/suppliers.repository';
import type { Product } from '../../src/features/products/products.types';
import type { Supplier } from '../../src/features/suppliers/suppliers.types';
import { formatCurrency } from '../../src/utils/currency';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';

const C = {
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#15803D',
  soft: '#F0FDF4',
  white: '#FFF',
  error: '#DC2626',
};
const PAGE_SIZE = 20;
type CartItem = ReturnType<typeof usePurchaseCart>['state']['items'][number];
function validDate(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00`);
  return (
    d.getFullYear() === Number(v.slice(0, 4)) &&
    d.getMonth() + 1 === Number(v.slice(5, 7)) &&
    d.getDate() === Number(v.slice(8, 10))
  );
}
function parseRupees(v: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(v.trim())) return null;
  const [whole, decimal = ''] = v.trim().split('.');
  const paise = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
}
function SelectedSupplier({
  db,
  id,
}: {
  db: ReturnType<typeof useSQLiteContext>;
  id: number;
}) {
  const [name, setName] = useState('Loading supplier…');
  useEffect(() => {
    let active = true;
    void getSupplierById(db, id)
      .then((supplier) => {
        if (active) setName(supplier?.name ?? 'Supplier unavailable');
      })
      .catch(() => {
        if (active) setName('Unable to load supplier');
      });
    return () => {
      active = false;
    };
  }, [db, id]);
  return <Text style={s.name}>{name}</Text>;
}
const PurchaseProductCard = memo(function PurchaseProductCard({ product, onOpen }: { product: Product; onOpen: (product: Product) => void }) {
  return <View style={s.card}><Text style={s.name}>{product.name}</Text><Text style={s.muted}>{product.stock_quantity} {product.unit_symbol} in stock</Text><Text style={s.muted}>Purchase price: {formatCurrency(product.purchase_price)}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Add ${product.name}`} style={({pressed}) => [s.add, pressed && {opacity: 0.68}]} onPress={() => onOpen(product)}><Plus size={16} color={C.primary}/><Text style={s.link}>Add</Text></Pressable></View>;
});
export default function CreatePurchase() {
  const reducedMotion = useReducedMotion();
  const db = useSQLiteContext();
  const router = useRouter();
  const cart = usePurchaseCart();
  const [query, setQuery] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const [supplierQuery, setSupplierQuery] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierError, setSupplierError] = useState(false);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [editing, setEditing] = useState<CartItem | null>(null);
  const [unit, setUnit] = useState<PurchaseUnit | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('0.00');
  const [update, setUpdate] = useState(false);
  const [itemError, setItemError] = useState('');
  const [dateError, setDateError] = useState('');
  const [editError, setEditError] = useState('');
  const request = useRef(0);
  const paging = useRef(false);
  const ready = useRef(false);
  const offset = useRef(0);
  const editBusy = useRef(false);
  const previousQuery = useRef('');
  useEffect(() => {
    const id = ++request.current;
    ready.current = false;
    paging.current = false;
    const fetchProducts = () => {
      setLoading(true);
      setError(false);
      setMore(false);
      void getProducts(db, { search: query, limit: PAGE_SIZE + 1, offset: 0 })
        .then((rows) => {
          if (id !== request.current) return;
          setProducts(rows.slice(0, PAGE_SIZE));
          offset.current = PAGE_SIZE;
          setMore(rows.length > PAGE_SIZE);
          ready.current = true;
        })
        .catch(() => {
          if (id === request.current) setError(true);
        })
        .finally(() => {
          if (id === request.current) setLoading(false);
        });
    };
    const delay = query.trim() !== '' && previousQuery.current !== query;
    previousQuery.current = query;
    const timer = delay ? setTimeout(fetchProducts, 200) : undefined;
    if (!delay) fetchProducts();
    return () => {
      clearTimeout(timer);
      // Invalidate the pending response for this query.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      ++request.current;
      ready.current = false;
    };
  }, [db, query, retryKey]);
  useEffect(() => {
    if (cart.state.supplierId !== null) return;
    let active = true;
    const fetchSuppliers = () => {
      setSupplierError(false);
      void getSuppliers(db, { search: supplierQuery, limit: 20, offset: 0 })
        .then((rows) => {
          if (active) setSuppliers(rows);
        })
        .catch(() => {
          if (active) {
            setSuppliers([]);
            setSupplierError(true);
          }
        });
    };
    const timer = supplierQuery.trim() ? setTimeout(fetchSuppliers, 200) : undefined;
    if (!supplierQuery.trim()) fetchSuppliers();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cart.state.supplierId, db, supplierQuery]);
  function changeQuery(value: string) {
    if (value === query) return;
    ++request.current;
    ready.current = false;
    setMore(false);
    setLoading(true);
    setError(false);
    setQuery(value);
  }
  function retry() {
    ++request.current;
    ready.current = false;
    setMore(false);
    setLoading(true);
    setError(false);
    setRetryKey((key) => key + 1);
  }
  async function loadMore() {
    if (!ready.current || paging.current || !more || loading || error) return;
    paging.current = true;
    const id = request.current;
    try {
      const rows = await getProducts(db, {
        search: query,
        limit: PAGE_SIZE + 1,
        offset: offset.current,
      });
      if (id !== request.current) return;
      setProducts((previous) => [...previous, ...rows.slice(0, PAGE_SIZE)]);
      offset.current += PAGE_SIZE;
      setMore(rows.length > PAGE_SIZE);
    } catch {
      if (id === request.current) setError(true);
    } finally {
      if (id === request.current) paging.current = false;
    }
  }
  const openItem = useCallback((product: Product, item?: CartItem) => {
    const units = purchaseUnits(product);
    const chosen = item
      ? units.find((u) => u.id === item.purchaseUnitId)
      : units[0];
    if (!chosen) {
      setEditError(
        'The purchase unit is no longer available. Remove the item and add it again.',
      );
      return;
    }
    setEditError('');
    setSelected(product); setSheetVisible(true);
    setEditing(item ?? null);
    setUnit(chosen);
    setQuantity(item ? String(item.quantity) : '1');
    setPrice(
      ((item?.purchasePricePaise ?? chosen.pricePaise) / 100).toFixed(2),
    );
    setUpdate(item?.updatePurchasePrice ?? false);
    setItemError('');
  }, []);
  async function editItem(item: CartItem) {
    if (editBusy.current) return;
    editBusy.current = true;
    setEditError('');
    try {
      const product = await getProductById(db, item.productId);
      if (!product || !product.is_active) {
        setEditError('Product is no longer available.');
        return;
      }
      openItem(product, item);
    } catch {
      setEditError('Unable to load product. Try again.');
    } finally {
      editBusy.current = false;
    }
  }
  function saveItem() {
    if (!sheetVisible || !selected || !unit) return;
    const paise = parseRupees(price);
    if (paise === null) {
      setItemError('Enter a valid price, such as 12.50.');
      return;
    }
    const message = cart.saveItem(
      selected,
      unit,
      Number(quantity),
      paise,
      update,
      editing ?? undefined,
    );
    if (message) setItemError(message);
    else setSheetVisible(false);
  }
  function continueNext() {
    if (!cart.state.items.length) return;
    if (!validDate(cart.state.purchaseDate)) {
      setDateError('Enter a valid date as YYYY-MM-DD.');
      return;
    }
    setDateError('');
    router.push('/purchases/checkout');
  }
  const units = useMemo(() => selected ? purchaseUnits(selected) : [], [selected]);
  const qty = Number(quantity);
  const validQty =
    /^\d+(\.\d{1,6})?$/.test(quantity.trim()) &&
    Number.isFinite(qty) &&
    qty > 0;
  const paise = parseRupees(price);
  const total = validQty && paise !== null ? Math.round(qty * paise) : null;
  const primaryQty =
    validQty && unit ? Number((qty * unit.conversionRate).toFixed(6)) : null;
  const totalLabel =
    total !== null && Number.isSafeInteger(total) && total >= 0
      ? formatCurrency(total)
      : '—';
  return (
    <SafeAreaView style={s.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'New purchase' }} />
      <FlatList
        data={cart.state.items}
        keyExtractor={(item) => `${item.productId}-${item.purchaseUnitId}`}
        contentContainerStyle={s.content}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={s.section}>
            <Text style={s.label}>Supplier (optional)</Text>
            {cart.state.supplierId === null ? (
              <>
                <View style={s.search}>
                  <Search size={18} color={C.muted} />
                  <TextInput
                    style={s.searchInput}
                    accessibilityLabel="Search suppliers"
                    placeholder="Search suppliers"
                    placeholderTextColor={C.muted}
                    value={supplierQuery}
                    onChangeText={(value) => {
                      setSuppliers([]);
                      setSupplierQuery(value);
                    }}
                  />
                </View>
                {supplierError ? (
                  <Text style={s.danger}>
                    Unable to load suppliers. Try again.
                  </Text>
                ) : null}
                {supplierQuery.trim()
                  ? suppliers.map((supplier) => (
                      <Pressable
                        key={supplier.id}
                        accessibilityRole="button"
                        style={({ pressed }) => [s.supplier, pressed && { opacity: 0.68 }]}
                        onPress={() => {
                          cart.setField('supplierId', supplier.id);
                          setSupplierQuery('');
                        }}
                      >
                        <Text style={s.name}>{supplier.name}</Text>
                      </Pressable>
                    ))
                  : null}
              </>
            ) : (
              <View style={s.selectedSupplier}>
                <SelectedSupplier
                  key={cart.state.supplierId}
                  db={db}
                  id={cart.state.supplierId}
                />
                <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear supplier"
                  onPress={() => cart.setField('supplierId', null)}
                >
                  <X size={18} color={C.muted} />
                </Pressable>
              </View>
            )}
            <Text style={s.label}>Supplier invoice number (optional)</Text>
            <TextInput
              style={s.input}
              accessibilityLabel="Supplier invoice number"
              value={cart.state.supplierInvoiceNumber}
              onChangeText={(v) => cart.setField('supplierInvoiceNumber', v)}
              placeholder="Invoice number"
              placeholderTextColor={C.muted}
            />
            <Text style={s.label}>Purchase date</Text>
            <TextInput
              style={s.input}
              accessibilityLabel="Purchase date"
              value={cart.state.purchaseDate}
              onChangeText={(v) => {
                cart.setField('purchaseDate', v);
                setDateError('');
              }}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={C.muted}
            />
            {dateError ? <Text style={s.danger}>{dateError}</Text> : null}
            <View style={s.search}>
              <Search size={18} color={C.muted} />
              <TextInput
                style={s.searchInput}
                accessibilityLabel="Search products"
                placeholder="Search products"
                placeholderTextColor={C.muted}
                value={query}
                onChangeText={changeQuery}
              />
            </View>
            <Text style={s.heading}>Products</Text>
            <FlatList
              horizontal
              data={products}
              keyExtractor={(p) => String(p.id)}
              onEndReached={() => void loadMore()}
              onEndReachedThreshold={0.5}
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.cards}
              initialNumToRender={4}
              maxToRenderPerBatch={4}
              windowSize={5}
              renderItem={({ item }) => <PurchaseProductCard product={item} onOpen={openItem}/>}

            />
            {loading ? (
              <ActivityIndicator color={C.primary} />
            ) : error ? (
              <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} accessibilityRole="button" onPress={retry}>
                <Text style={s.link}>Unable to load products. Try again.</Text>
              </Pressable>
            ) : !products.length ? (
              <Text style={s.muted}>No products found</Text>
            ) : null}
            <Text style={s.heading}>Purchase items</Text>
            {editError ? (
              <Text accessibilityLiveRegion="polite" style={s.danger}>
                {editError}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <View style={s.item}>
            <View style={s.grow}>
              <Text style={s.name}>{item.productName}</Text>
              <Text style={s.muted}>
                {item.quantity} {item.unit} ×{' '}
                {formatCurrency(item.purchasePricePaise)} ·{' '}
                {item.primaryQuantity} primary units
              </Text>
              {item.updatePurchasePrice ? (
                <Text style={s.muted}>Update purchase price</Text>
              ) : null}
              <View style={s.actions}>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [s.action, pressed && { opacity: 0.68 }]}
                  onPress={() => void editItem(item)}
                >
                  <Pencil size={15} color={C.primary} />
                  <Text style={s.link}>Edit</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={({ pressed }) => [s.action, pressed && { opacity: 0.68 }]}
                  onPress={() => cart.removeItem(item)}
                >
                  <Trash2 size={15} color={C.error} />
                  <Text style={s.danger}>Remove</Text>
                </Pressable>
              </View>
            </View>
            <Text style={s.name}>{formatCurrency(item.lineTotalPaise)}</Text>
          </View>
        )}
        ListEmptyComponent={
          <Text style={s.empty}>Add a product to start the purchase.</Text>
        }
      />
      <View style={s.footer}>
        <View style={s.grow}>
          <Text style={s.muted}>Total</Text>
          <Text style={s.total}>{formatCurrency(cart.totalPaise)}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={!cart.state.items.length}
          style={({ pressed }) => [[s.primary, !cart.state.items.length && s.disabled], pressed && { opacity: 0.68 }]}
          onPress={continueNext}
        >
          <Text style={s.primaryText}>Continue to payment</Text>
        </Pressable>
      </View>
      <Modal
        visible={sheetVisible}
        transparent
        animationType={reducedMotion ? 'none' : 'slide'}
        onRequestClose={() => setSheetVisible(false)}
      >
        <View style={s.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetVisible(false)} accessibilityRole="button" accessibilityLabel="Close purchase item sheet" />
          <KeyboardAvoidingView
          style={s.sheetHost}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <SafeAreaView style={s.sheet} edges={['bottom']} onTouchEnd={event => event.stopPropagation()}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={s.section}
            >
              <Text style={s.heading}>{selected?.name}</Text>
              {selected &&
                units.map((u) => (
                  <Pressable
                    key={u.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: unit?.id === u.id }}
                    style={({ pressed }) => [[s.unit, unit?.id === u.id && s.selected], pressed && { opacity: 0.68 }]}
                    onPress={() => {
                      if (unit?.id !== u.id) {
                        setUnit(u);
                        setPrice((u.pricePaise / 100).toFixed(2));
                        setItemError('');
                      }
                    }}
                  >
                    <Text style={s.link}>
                      {u.label} · {formatCurrency(u.pricePaise)}
                    </Text>
                  </Pressable>
                ))}
              <Text style={s.label}>Quantity</Text>
              <TextInput
                accessibilityLabel="Purchase quantity"
                style={s.input}
                keyboardType="decimal-pad"
                value={quantity}
                onChangeText={setQuantity}
              />
              <Text style={s.label}>Purchase price (₹)</Text>
              <TextInput
                accessibilityLabel="Purchase price"
                style={s.input}
                keyboardType="decimal-pad"
                value={price}
                onChangeText={setPrice}
              />
              <Text style={s.muted}>
                Converted quantity:{' '}
                {primaryQty !== null &&
                Number.isFinite(primaryQty) &&
                primaryQty > 0
                  ? `${primaryQty} ${selected?.unit_symbol ?? ''}`
                  : '—'}
              </Text>
              <Text style={s.name}>Line total: {totalLabel}</Text>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: update }}
                style={({ pressed }) => [s.action, pressed && { opacity: 0.68 }]}
                onPress={() => setUpdate((v) => !v)}
              >
                <Text style={s.link}>
                  {update ? '☑' : '☐'} Update product purchase price
                </Text>
              </Pressable>
              {itemError ? (
                <Text accessibilityLiveRegion="polite" style={s.danger}>
                  {itemError}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [s.primary, pressed && { opacity: 0.68 }]}
                onPress={saveItem}
              >
                <Text style={s.primaryText}>
                  {editing ? 'Update item' : 'Add item'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={({ pressed }) => [s.action, pressed && { opacity: 0.68 }]}
                onPress={() => setSheetVisible(false)}
              >
                <Text style={s.link}>Cancel</Text>
              </Pressable>
            </ScrollView>
          </SafeAreaView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: appColors.background },
  content: { padding: 16, gap: 12 },
  section: { gap: 12 },
  label: { fontSize: 13, fontWeight: '600', color: C.text },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    paddingHorizontal: 12,
    color: C.text,
    fontSize: 15,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
    backgroundColor: C.surface,
  },
  searchInput: { flex: 1, minHeight: 48, color: C.text },
  heading: { fontSize: 17, fontWeight: '700', color: C.text },
  cards: { gap: 10 },
  card: {
    width: 160,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  name: { fontSize: 14, fontWeight: '600', color: C.text },
  muted: { fontSize: 12, color: C.muted },
  add: {
    minHeight: 44,
    backgroundColor: C.soft,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  link: { color: C.primary, fontWeight: '600', fontSize: 13 },
  danger: { color: C.error, fontSize: 13 },
  disabled: { opacity: 0.45 },
  supplier: {
    padding: 10,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
  },
  selectedSupplier: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  item: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  grow: { flex: 1, gap: 5 },
  actions: { flexDirection: 'row', gap: 16 },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5 },
  empty: { color: C.muted, textAlign: 'center', paddingVertical: 32 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    borderTopWidth: 1,
    borderColor: C.border,
  },
  total: { fontSize: 23, fontWeight: '700', color: C.text },
  primary: {
    minHeight: 48,
    backgroundColor: C.primary,
    borderRadius: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: C.white, fontWeight: '600' },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  sheetHost: { justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    backgroundColor: C.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  unit: { padding: 10, borderRadius: 16 },
  selected: { backgroundColor: C.soft },
});
