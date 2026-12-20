import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import type { SaleCartItem } from '../../src/features/sales/sales.types';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Plus, Pencil, Trash2 } from 'lucide-react-native';
import { useSaleCart } from '../../src/features/sales/SaleCartProvider';
import { searchSaleProducts } from '../../src/features/sales/sales.repository';
import { getProductById } from '../../src/features/products/products.repository';
import type { Product } from '../../src/features/products/products.types';
import { formatCurrency } from '../../src/utils/currency';
import { sellingUnits, type SellingUnit } from '../../src/features/sales/sales.cart';

const C = { text: '#0F172A', muted: '#64748B', border: '#E2E8F0', surface: '#F8FAFC', primary: '#2563EB', soft: '#EFF6FF', error: '#DC2626', white: '#FFFFFF' };

const productKey = (product: Product) => String(product.id);
const cartKey = (item: SaleCartItem) => `${item.productId}:${item.sellingUnitId}`;
const productLayout = (_: ArrayLike<Product> | null | undefined, index: number) => ({ length: 160, offset: 170 * index, index });

const ProductCard = memo(function ProductCard({ product, added, opening, onOpen }: {
  product: Product; added: boolean; opening: boolean; onOpen: (id: number, edit: boolean) => void;
}) {
  const units = useMemo(() => sellingUnits(product), [product]);
  return <View style={s.card}>
    <Text style={s.name} numberOfLines={2}>{product.name}</Text>
    <Text style={s.muted}>{product.track_inventory ? `${product.stock_quantity} ${product.unit_symbol} available` : 'Not tracked'}</Text>
    {units.map(unit => <Text key={unit.id} style={s.muted}>{formatCurrency(unit.pricePaise)} / {unit.label}{unit.conversionRate > 1 ? ` (${unit.conversionRate} ${product.unit_symbol})` : ''}</Text>)}
    <Pressable disabled={added || opening} accessibilityRole="button" accessibilityLabel={`Add ${product.name}`} accessibilityState={{disabled: added || opening, busy: opening}} onPress={() => onOpen(product.id, false)} style={({pressed}) => [s.add, added && s.disabled, pressed && s.pressed]}>
      {opening ? <ActivityIndicator size="small" color={C.primary}/> : <Plus size={16} color={C.primary}/>}<Text style={s.link}>{added ? 'Added' : 'Add'}</Text>
    </Pressable>
  </View>;
});

const ProductCarousel = memo(function ProductCarousel({ products, items, loading, openingId, onOpen, onEndReached }: {
  products: Product[]; items: SaleCartItem[]; loading: boolean; openingId: number | null;
  onOpen: (id: number, edit: boolean) => void; onEndReached: () => void;
}) {
  const addedUnits = useMemo(() => new Set(items.map(cartKey)), [items]);
  const renderProduct = useCallback(({ item }: { item: Product }) => <ProductCard product={item}
    added={addedUnits.has(`${item.id}:${item.unit_id}`) && (!(item.secondary_unit_id && item.secondary_unit_symbol && item.conversion_rate != null && item.conversion_rate > 0) || addedUnits.has(`${item.id}:${item.secondary_unit_id}`))}
    opening={openingId === item.id} onOpen={onOpen}/>, [addedUnits, onOpen, openingId]);
  return <FlatList horizontal data={products} keyExtractor={productKey} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false}
    onEndReached={onEndReached} onEndReachedThreshold={0.5} contentContainerStyle={s.cards} renderItem={renderProduct}
    initialNumToRender={4} maxToRenderPerBatch={4} windowSize={5} getItemLayout={productLayout}
    ListFooterComponent={loading ? <ActivityIndicator color={C.primary}/> : undefined}/>;
});

const CartRow = memo(function CartRow({item, onOpen, onRemove}: {
  item: SaleCartItem; onOpen: (id: number, edit: boolean, item?: SaleCartItem) => void; onRemove: (item: SaleCartItem) => void;
}) {
  return <View style={s.item}><View style={s.grow}><Text style={s.name}>{item.productName}</Text><Text style={s.muted}>{item.quantity} {item.unit} × {formatCurrency(item.sellingPricePaise)} · {item.primaryQuantity} primary units</Text><View style={s.actions}><Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.productName}`} onPress={() => onOpen(item.productId, true, item)} style={({pressed}) => [s.action, pressed && s.pressed]}><Pencil size={15} color={C.primary}/><Text style={s.link}>Edit</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.productName}`} onPress={() => Alert.alert('Remove item?', item.productName, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>onRemove(item)}])} style={({pressed}) => [s.action, pressed && s.pressed]}><Trash2 size={15} color={C.error}/><Text style={s.danger}>Remove</Text></Pressable></View></View><Text style={s.name}>{formatCurrency(item.lineTotalPaise)}</Text></View>;
});

export default function CreateSaleScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const cart = useSaleCart();
  const cartItems = useRef(cart.state.items);
  useLayoutEffect(() => { cartItems.current = cart.state.items; }, [cart.state.items]);
  const reducedMotion = useReducedMotion();
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(false);
  const page = useRef(0);
  const request = useRef(0);
  const busy = useRef(false);
  const loadedSearch = useRef<string | null>(null);
  const [sheetVisible, setSheetVisible] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [editing, setEditing] = useState(false);
  const [sellingUnit, setSellingUnit] = useState<SellingUnit | null>(null);
  const [editingItem, setEditingItem] = useState<typeof cart.state.items[number] | null>(null);
  const [itemError, setItemError] = useState('');
  const [saving, setSaving] = useState(false);
  const itemBusy = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), query.trim() ? 200 : 0);
    return () => clearTimeout(timer);
  }, [query]);
  useFocusEffect(useCallback(() => () => {
    ++request.current;
    busy.current = false;
    setLoading(false);
  }, []));
  const load = useCallback(async (nextPage = 0) => {
    if (nextPage > 0 && (busy.current || loadedSearch.current !== search)) return false;
    const id = ++request.current;
    busy.current = true;
    setLoading(true); setError(false);
    try {
      const result = await searchSaleProducts(db, search, nextPage);
      if (id !== request.current) return false;
      setProducts(previous => {
        if (nextPage === 0) return result.products;
        const ids = new Set(previous.map(product => product.id));
        return [...previous, ...result.products.filter(product => !ids.has(product.id))];
      });
      loadedSearch.current = search;
      setMore(result.hasMore); page.current = result.page;
      return true;
    } catch {
      if (id === request.current) setError(true);
      return false;
    } finally {
      if (id === request.current) { busy.current = false; setLoading(false); }
    }
  }, [db, search]);
  const refresh = useDatabaseFocusRefresh(db, load);
  const loadMore = useCallback(() => {
    if (!busy.current && more && !error && query.trim() === search) void load(page.current + 1);
  }, [error, load, more, query, search]);
  const openItem = useCallback(async (id: number, edit: boolean, item?: SaleCartItem) => {
    if (itemBusy.current) return;
    itemBusy.current = true; setOpeningId(id);
    try {
      const product = await getProductById(db, id);
      if (!product || !product.is_active || (product.track_inventory && product.stock_quantity <= 0)) { Alert.alert('Product unavailable'); return; }
      const units = sellingUnits(product);
      const unit = units.find(u => u.id === item?.sellingUnitId) ?? units.find(u => !cartItems.current.some(i => i.productId === id && i.sellingUnitId === u.id)) ?? units[0];
      setEditing(edit); setEditingItem(item ?? null); setSellingUnit(unit); setQuantity(edit ? String(item?.quantity ?? 1) : '1');
      setItemError(''); setSelected(product); setSheetVisible(true);
    } catch { Alert.alert('Unable to load product', 'Please try again.'); }
    finally { itemBusy.current = false; setOpeningId(null); }
  }, [db]);
  const selectedUnits = useMemo(() => selected ? sellingUnits(selected) : [], [selected]);
  const renderCartItem = useCallback(({ item }: { item: SaleCartItem }) => <CartRow item={item} onOpen={openItem} onRemove={cart.removeProduct}/>, [cart.removeProduct, openItem]);
  const amount = Number(quantity);
  const valid = /^\d+(\.\d{1,6})?$/.test(quantity) && Number.isFinite(amount) && amount > 0 && !!selected && !!sellingUnit && (!selected.track_inventory || amount * sellingUnit.conversionRate <= selected.stock_quantity + 1e-9) && Number.isSafeInteger(Math.round(amount * (sellingUnit?.pricePaise ?? 0)));
  async function saveItem() {
    if (!sheetVisible || !selected || !valid || itemBusy.current) return;
    itemBusy.current = true; setSaving(true);
    try {
      const latest = await getProductById(db, selected.id);
      if (!latest || !latest.is_active || (latest.track_inventory && latest.stock_quantity <= 0)) { setItemError('Product or available stock has changed.'); return; }
      const unit = sellingUnits(latest).find(u => u.id === sellingUnit?.id);
      if (!unit) { setItemError('Selling unit is no longer available.'); return; }
      const result = editing && editingItem ? cart.updateProduct(latest, unit, amount, editingItem) : cart.addProduct(latest, unit, amount);
      if (result) { setItemError(result); return; }
      setSheetVisible(false);
    } catch { setItemError('Unable to add item. Please try again.'); }
    finally { itemBusy.current = false; setSaving(false); }
  }
  return (
    <SafeAreaView style={s.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'New Sale' }} />
      <FlatList data={cart.state.items} keyExtractor={cartKey} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}
        ListHeaderComponent={<View style={s.section}>
          <Text style={s.label}>Customer (optional)</Text>
          <TextInput style={s.input} accessibilityLabel="Customer name" placeholder="Walk-in customer" placeholderTextColor={C.muted} value={cart.state.customerName} onChangeText={cart.setCustomer} />
          <View style={s.search}><Search size={19} color={C.muted}/><TextInput style={s.searchInput} accessibilityLabel="Search products" placeholder="Search products or barcode" placeholderTextColor={C.muted} value={query} onChangeText={setQuery} /></View>
          <Text style={s.heading}>Products</Text>
          <ProductCarousel products={products} items={cart.state.items} loading={loading} openingId={openingId} onOpen={openItem} onEndReached={loadMore}/>
          {error ? <Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={s.link}>Unable to load products. Retry</Text></Pressable> : !loading && products.length === 0 ? <Text style={s.muted}>No available products found.</Text> : null}
          <View style={s.between}><Text style={s.heading}>Sale Items</Text><Text style={s.muted}>{cart.state.items.length} items</Text></View>
        </View>}
        renderItem={renderCartItem} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
        ListEmptyComponent={<Text style={s.empty}>Add products to start a sale.</Text>}/>
      <View style={s.footer}><View style={s.grow}><Text style={s.muted}>Subtotal</Text><Text style={s.total}>{formatCurrency(cart.totalPaise)}</Text></View><Pressable accessibilityRole="button" disabled={!cart.state.items.length} accessibilityState={{disabled: !cart.state.items.length}} onPress={() => router.push('/sales/checkout')} style={({pressed}) => [s.primary, !cart.state.items.length && s.disabled, pressed && s.pressed]}><Text style={s.primaryText}>Checkout</Text></Pressable></View>
      <Modal visible={sheetVisible} transparent animationType={reducedMotion ? "none" : "slide"} onRequestClose={() => { if (!saving) setSheetVisible(false); }}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}><SafeAreaView edges={['bottom']} style={s.sheet} accessibilityViewIsModal>
          <Text style={s.heading}>{selected?.name}</Text><Text style={s.muted}>{selected?.track_inventory ? `${selected.stock_quantity} ${selected.unit_symbol} available` : 'Not tracked'}</Text>
          {selected && selectedUnits.length > 1 && <View style={s.actions}>{selectedUnits.map(u => { const unavailable = !editing && cart.state.items.some(i => i.productId === selected.id && i.sellingUnitId === u.id); return <Pressable key={u.id} disabled={unavailable} onPress={() => setSellingUnit(u)} style={[s.action, sellingUnit?.id === u.id && s.selected, unavailable && s.disabled]}><Text style={s.link}>{u.label} · {formatCurrency(u.pricePaise)}{unavailable ? ' · Added' : ''}</Text></Pressable>; })}</View>}
          <Text style={s.label}>Quantity ({selected?.unit_symbol})</Text><TextInput accessibilityLabel="Quantity" style={s.input} keyboardType="decimal-pad" value={quantity} onChangeText={v => { setQuantity(v); setItemError(''); }} editable={!saving}/>
          <Text style={s.muted}>{valid && selected && sellingUnit ? `${formatCurrency(Math.round(amount * sellingUnit.pricePaise))} · ${Number((amount * sellingUnit.conversionRate).toFixed(6))} ${selected.unit_symbol} required` : 'Enter a valid quantity.'}</Text>
          {!!itemError && <Text accessibilityLiveRegion="polite" style={s.danger}>{itemError}</Text>}
          <Pressable accessibilityRole="button" disabled={!valid || saving} accessibilityState={{disabled: !valid || saving}} style={({pressed}) => [s.primary, (!valid || saving) && s.disabled, pressed && s.pressed]} onPress={() => void saveItem()}><Text style={s.primaryText}>{editing ? 'Update item' : 'Add to sale'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSheetVisible(false)} style={s.action}><Text style={s.link}>Cancel</Text></Pressable>
        </SafeAreaView></KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen:{flex:1,backgroundColor:C.white},content:{padding:16,gap:12},section:{gap:12},label:{fontSize:13,fontWeight:'600',color:C.text},input:{minHeight:48,borderWidth:1,borderColor:C.border,borderRadius:9,paddingHorizontal:12,color:C.text,fontSize:15},search:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:12,borderWidth:1,borderColor:C.border,borderRadius:9,backgroundColor:C.surface},searchInput:{flex:1,minHeight:48,color:C.text,fontSize:14},heading:{fontSize:17,fontWeight:'700',color:C.text},cards:{gap:10,paddingVertical:2},card:{width:160,borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,gap:8,justifyContent:'space-between'},name:{fontSize:14,fontWeight:'600',color:C.text},muted:{fontSize:12,color:C.muted},add:{minHeight:44,backgroundColor:C.soft,borderRadius:8,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},link:{color:C.primary,fontWeight:'600',fontSize:13},danger:{color:C.error,fontSize:13},disabled:{opacity:0.45},between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8},item:{flexDirection:'row',gap:12,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:C.border},grow:{flex:1,gap:5},actions:{flexDirection:'row',gap:16},action:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},empty:{color:C.muted,textAlign:'center',paddingVertical:32},footer:{flexDirection:'row',alignItems:'center',gap:16,padding:16,borderTopWidth:1,borderColor:C.border},total:{fontSize:23,fontWeight:'700',color:C.text},primary:{minHeight:48,backgroundColor:C.primary,borderRadius:9,paddingHorizontal:24,alignItems:'center',justifyContent:'center'},primaryText:{color:C.white,fontWeight:'600',fontSize:15},overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(0,0,0,0.35)'},sheet:{backgroundColor:C.white,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,gap:12},
  pressed:{opacity:0.68},
  selected:{backgroundColor:C.soft,borderRadius:8},
});
