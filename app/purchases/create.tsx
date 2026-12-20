import { useEffect, useRef, useState } from 'react';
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
import { getSupplierById, getSuppliers } from '../../src/features/suppliers/suppliers.repository';
import type { Product } from '../../src/features/products/products.types';
import type { Supplier } from '../../src/features/suppliers/suppliers.types';
import { formatCurrency } from '../../src/utils/currency';

const C = {
  text: '#0F172A',
  muted: '#64748B',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#2563EB',
  soft: '#EFF6FF',
  white: '#FFF',
  error: '#DC2626',
};
const validDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00`);
  return (
    d.getFullYear() === Number(v.slice(0, 4)) &&
    d.getMonth() + 1 === Number(v.slice(5, 7)) &&
    d.getDate() === Number(v.slice(8, 10))
  );
};
const parseRupees = (value: string) => {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, decimal = ''] = value.trim().split('.');
  const paise = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  return Number.isSafeInteger(paise) ? paise : null;
};
const previewTotal = (quantity: string, price: string) => {
  const paise = parseRupees(price);
  return paise === null ? null : Math.round(Number(quantity) * paise);
};
type CartItem = ReturnType<typeof usePurchaseCart>['state']['items'][number];
function SelectedSupplier({ db, id }: { db: ReturnType<typeof useSQLiteContext>; id: number }) { const [name, setName] = useState('Loading supplier…'); useEffect(() => { let active = true; void getSupplierById(db, id).then((supplier) => { if (active) setName(supplier?.name ?? 'Selected supplier'); }).catch(() => { if (active) setName('Unable to load supplier'); }); return () => { active = false; }; }, [db, id]); return <Text style={s.name}>{name}</Text>; }

export default function CreatePurchase() {
  const db = useSQLiteContext(),
    router = useRouter(),
    cart = usePurchaseCart();
  const [query, setQuery] = useState(''),
    [products, setProducts] = useState<Product[]>([]),
    [suppliers, setSuppliers] = useState<Supplier[]>([]),
    [supplierQuery, setSupplierQuery] = useState(''),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(false),
    [more, setMore] = useState(false),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<Product | null>(null),
    [editing, setEditing] = useState<CartItem | null>(null),
    [unit, setUnit] = useState<PurchaseUnit | null>(null),
    [quantity, setQuantity] = useState('1'),
    [price, setPrice] = useState('0.00'),
    [update, setUpdate] = useState(false),
    [itemError, setItemError] = useState(''),
    [dateError, setDateError] = useState('');
  const request = useRef(0),
    supplierRequest = useRef(0),
    busy = useRef(false),
    searchKey = useRef(query);
  useEffect(() => {
    searchKey.current = query;
    const id = ++request.current;
    const t = setTimeout(() => {
      setLoading(true);
      setError(false);
      void getProducts(db, { search: query, limit: 20, offset: 0 })
        .then((rows) => {
          if (id !== request.current || searchKey.current !== query) return;
          setProducts(rows);
          setPage(0);
          setMore(rows.length === 20);
        })
        .catch(() => id === request.current && setError(true))
        .finally(() => id === request.current && setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [db, query]);
  useEffect(() => {
    const id = ++supplierRequest.current;
    void getSuppliers(db, { search: supplierQuery, limit: 20, offset: 0 })
      .then((rows) => {
        if (id === supplierRequest.current) setSuppliers(rows);
      })
      .catch(() => {
        if (id === supplierRequest.current) setSuppliers([]);
      });
  }, [db, supplierQuery]);
  async function loadMore() {
    if (busy.current || !more || searchKey.current !== query) return;
    busy.current = true;
    const id = request.current;
    try {
      const rows = await getProducts(db, {
        search: query,
        limit: 20,
        offset: (page + 1) * 20,
      });
      if (id === request.current && searchKey.current === query) {
        setProducts((p) => [...p, ...rows]);
        setPage((p) => p + 1);
        setMore(rows.length === 20);
      }
    } catch {
      if (id === request.current) setError(true);
    } finally {
      busy.current = false;
    }
  }
  function openItem(p: Product, item?: CartItem) {
    const u =
      purchaseUnits(p).find((x) => x.id === item?.purchaseUnitId) ||
      purchaseUnits(p)[0];
    setSelected(p);
    setEditing(item || null);
    setUnit(u);
    setQuantity(item ? String(item.quantity) : '1');
    setPrice(
      item
        ? String((item.purchasePricePaise / 100).toFixed(2))
        : String((u.pricePaise / 100).toFixed(2)),
    );
    setUpdate(item?.updatePurchasePrice ?? false);
    setItemError('');
  }
  function saveItem() {
    if (!selected || !unit) return;
    const paise = previewTotal('1', price);
    if (paise === null) {
      setItemError('Enter a valid price, such as 12.50.');
      return;
    }
    const e = cart.saveItem(
      selected,
      unit,
      Number(quantity),
      paise,
      update,
      editing || undefined,
    );
    if (e) setItemError(e);
    else setSelected(null);
  }
  function continueNext() {
    if (!validDate(cart.state.purchaseDate)) {
      setDateError('Enter a valid date as YYYY-MM-DD.');
      return;
    }
    setDateError('');
    router.push('/purchases/checkout');
  }
  return (
    <SafeAreaView style={s.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'New Purchase' }} />
      <FlatList
        data={cart.state.items}
        keyExtractor={(i) => `${i.productId}-${i.purchaseUnitId}`}
        contentContainerStyle={s.content}
        ListHeaderComponent={
          <View style={s.section}>
            <Text style={s.label}>Supplier (optional)</Text>
            {cart.state.supplierId === null ? (
              <>
                <View style={s.search}>
                  <Search size={18} color={C.muted} />
                  <TextInput
                    style={s.searchInput}
                    placeholder="Search suppliers"
                    placeholderTextColor={C.muted}
                    value={supplierQuery}
                    onChangeText={setSupplierQuery}
                  />
                </View>
                {supplierQuery.trim() &&
                  suppliers.map((x) => (
                    <Pressable
                      key={x.id}
                      style={s.supplier}
                      onPress={() => {
                        cart.setField('supplierId', x.id);
                        setSupplierQuery('');
                      }}
                    >
                      <Text style={s.name}>{x.name}</Text>
                    </Pressable>
                  ))}
              </>
            ) : (
              <View style={s.selectedSupplier}>
                <SelectedSupplier db={db} id={cart.state.supplierId} />
                <Pressable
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
              value={cart.state.supplierInvoiceNumber}
              onChangeText={(v) => cart.setField('supplierInvoiceNumber', v)}
              placeholder="Invoice number"
              placeholderTextColor={C.muted}
            />
            <Text style={s.label}>Purchase date</Text>
            <TextInput
              style={s.input}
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
                onChangeText={setQuery}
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
              contentContainerStyle={s.cards}
              renderItem={({ item: p }) => (
                <View style={s.card}>
                  <Text style={s.name}>{p.name}</Text>
                  <Text style={s.muted}>
                    {p.stock_quantity} {p.unit_symbol} in stock
                  </Text>
                  <Text style={s.muted}>
                    Purchase: {formatCurrency(p.purchase_price)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${p.name}`}
                    style={s.add}
                    onPress={() => openItem(p)}
                  >
                    <Plus size={16} color={C.primary} />
                    <Text style={s.link}>Add</Text>
                  </Pressable>
                </View>
              )}
            />
            {loading ? (
              <ActivityIndicator color={C.primary} />
            ) : error ? (
              <Pressable onPress={() => { setError(false); setLoading(true); const id = ++request.current; void getProducts(db, { search: query, limit: 20, offset: 0 }).then((rows) => { if (id !== request.current) return; setProducts(rows); setPage(0); setMore(rows.length === 20); }).catch(() => setError(true)).finally(() => setLoading(false)); }}>
                <Text style={s.link}>Unable to load products. Retry</Text>
              </Pressable>
            ) : !products.length ? (
              <Text style={s.muted}>No products found.</Text>
            ) : null}
            <Text style={s.heading}>Purchase Items</Text>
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
              <View style={s.actions}>
                <Pressable
                  style={s.action}
                  onPress={async () => {
                    const p = await getProductById(db, item.productId);
                    if (p) openItem(p, item);
                  }}
                >
                  <Pencil size={15} color={C.primary} />
                  <Text style={s.link}>Edit</Text>
                </Pressable>
                <Pressable
                  style={s.action}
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
          <Text style={s.empty}>Add products to start a purchase.</Text>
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
          style={[s.primary, !cart.state.items.length && s.disabled]}
          onPress={continueNext}
        >
          <Text style={s.primaryText}>Continue to Payment</Text>
        </Pressable>
      </View>
      <Modal
        visible={selected !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View style={s.overlay}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={s.sheet} edges={['bottom']}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
            <Text style={s.heading}>{selected?.name}</Text>
            {selected &&
              purchaseUnits(selected).map((u) => (
                <Pressable
                  key={u.id}
                  onPress={() => {
                    setUnit(u);
                    if (!editing) setPrice((u.pricePaise / 100).toFixed(2));
                  }}
                  style={[s.unit, unit?.id === u.id && s.selected]}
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
              {unit
                ? `${Number((Number(quantity) * unit.conversionRate).toFixed(6))} primary units · ${formatCurrency(Math.round(Number(quantity) * Number(price)))}`
                : ''}
            </Text>
            <Pressable style={s.action} onPress={() => setUpdate((v) => !v)}>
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
              style={s.primary}
              onPress={saveItem}
            >
              <Text style={s.primaryText}>
                {editing ? 'Update Item' : 'Add Item'}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={s.action}
              onPress={() => setSelected(null)}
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
  screen: { flex: 1, backgroundColor: C.white },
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
    borderRadius: 8,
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
    borderRadius: 8,
  },
  selectedSupplier: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 9,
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
    borderRadius: 9,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: C.white, fontWeight: '600' },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,.35)',
  },
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 12,
  },
  unit: { padding: 10, borderRadius: 8 },
  selected: { backgroundColor: C.soft },
});
