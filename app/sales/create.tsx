import { colors as appColors } from '../../src/features/dashboard/dashboard.styles';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useDatabaseFocusRefresh } from '../../src/hooks/useDatabaseFocusRefresh';
import { useReducedMotion } from '../../src/hooks/useReducedMotion';
import type { SaleCartItem } from '../../src/features/sales/sales.types';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Plus, Pencil, Trash2, UserRound, X, ChevronDown } from 'lucide-react-native';
import { useSaleCart } from '../../src/features/sales/SaleCartProvider';
import { searchSaleProducts } from '../../src/features/sales/sales.repository';
import { getProductById } from '../../src/features/products/products.repository';
import type { Product } from '../../src/features/products/products.types';
import { formatCurrency } from '../../src/utils/currency';
import { sellingUnits, type SellingUnit } from '../../src/features/sales/sales.cart';
import { getCustomers } from '../../src/features/customers/customers.repository';
import type { Customer } from '../../src/features/customers/customers.types';

const C = { text: '#0F172A', muted: '#64748B', border: '#E2E8F0', surface: '#F8FAFC', primary: '#15803D', soft: '#F0FDF4', error: '#DC2626', white: '#FFFFFF' };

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
  return <View style={s.item}><View style={s.grow}><Text style={s.name}>{item.productName}</Text><Text style={s.muted}>{item.quantity} {item.unit} × {formatCurrency(item.sellingPricePaise)} · {item.primaryQuantity} primary units</Text><View style={s.actions}><Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.productName}`} onPress={() => onOpen(item.productId, true, item)} style={({pressed}) => [s.action, pressed && s.pressed]}><Pencil size={15} color={C.primary}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.productName}`} onPress={() => Alert.alert('Remove item?', item.productName, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>onRemove(item)}])} style={({pressed}) => [s.action, pressed && s.pressed]}><Trash2 size={15} color={C.error}/></Pressable></View></View><Text style={s.name}>{formatCurrency(item.lineTotalPaise)}</Text></View>;
});

export default function CreateSaleScreen() {
  const reducedMotion = useReducedMotion();
  const db = useSQLiteContext();
  const router = useRouter();
  const cart = useSaleCart();
  const cartItems = useRef(cart.state.items);
  useLayoutEffect(() => { cartItems.current = cart.state.items; }, [cart.state.items]);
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
  const [customerSheetVisible, setCustomerSheetVisible] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerLoading, setCustomerLoading] = useState(false);
  const [customerError, setCustomerError] = useState(false);
  const [customerMore, setCustomerMore] = useState(false);
  const customerPage = useRef(0);
  const customerRequest = useRef(0);
  const customerBusy = useRef(false);
  const customerLoadedQuery = useRef<string | null>(null);
  const customerMoreRef = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), query.trim() ? 200 : 0);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    const timer = setTimeout(() => setCustomerQuery(customerSearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [customerSearch]);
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
  const loadCustomers = useCallback(async (page = 0) => {
    if (customerBusy.current && page > 0) return false;
    if (page > 0 && (customerLoadedQuery.current !== customerQuery || !customerMoreRef.current)) return false;
    const requestId = ++customerRequest.current;
    customerBusy.current = true;
    setCustomerLoading(true);
    setCustomerError(false);
    try {
      const result = await getCustomers(db, { search: customerQuery, isActive: true, limit: 50, offset: page * 50 });
      if (requestId !== customerRequest.current) return false;
      setCustomers(previous => page === 0 ? result : [...previous, ...result.filter(item => !previous.some(existing => existing.id === item.id))]);
      customerPage.current = page;
      customerMoreRef.current = result.length === 50;
      setCustomerMore(result.length === 50);
      customerLoadedQuery.current = customerQuery;
      return true;
    } catch {
      if (requestId === customerRequest.current) setCustomerError(true);
      return false;
    } finally {
      if (requestId === customerRequest.current) { customerBusy.current = false; setCustomerLoading(false); }
    }
  }, [customerQuery, db]);
  useEffect(() => {
    if (!customerSheetVisible) return;
    const timer = setTimeout(() => void loadCustomers(0), 0);
    return () => clearTimeout(timer);
  }, [customerSheetVisible, customerQuery, loadCustomers]);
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
    } catch { Alert.alert('Unable to load product', 'Try again.'); }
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
    } catch { setItemError('Unable to add item. Try again.'); }
    finally { itemBusy.current = false; setSaving(false); }
  }
  return (
    <SafeAreaView style={s.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'New sale' }} />
      <FlatList data={cart.state.items} keyExtractor={cartKey} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}
        ListHeaderComponent={<View style={s.section}>
          <Text style={s.label}>Customer (optional)</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cart.state.customerId ? `Selected customer ${cart.state.customerName}` : 'Select customer'}
            onPress={() => setCustomerSheetVisible(true)}
            style={({ pressed }) => [s.customerPicker, pressed && s.pressed]}
          >
            <UserRound size={19} color={C.muted} />
            <View style={s.grow}>
              <Text style={cart.state.customerId ? s.name : s.muted} numberOfLines={1}>
                {cart.state.customerName || 'Walk-in customer'}
              </Text>
              {!cart.state.customerId && <Text style={s.muted}>Tap to select a customer</Text>}
            </View>
            {cart.state.customerId ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear customer" onPress={cart.clearCustomer} style={({ pressed }) => [s.clearCustomer, pressed && { opacity: 0.68 }]}>
                <X size={18} color={C.muted} />
              </Pressable>
            ) : <ChevronDown size={19} color={C.muted} />}
          </Pressable>
          <View style={s.search}><Search size={19} color={C.muted}/><TextInput style={s.searchInput} accessibilityLabel="Search products" placeholder="Search products or barcode" placeholderTextColor={C.muted} value={query} onChangeText={setQuery} /></View>
          <Text style={s.heading}>Products</Text>
          <ProductCarousel products={products} items={cart.state.items} loading={loading} openingId={openingId} onOpen={openItem} onEndReached={loadMore}/>
          {error ? <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} accessibilityRole="button" onPress={() => void refresh()}><Text style={s.link}>Unable to load products. Try again.</Text></Pressable> : !loading && products.length === 0 ? <Text style={s.muted}>No products available</Text> : null}
          <View style={s.between}><Text style={s.heading}>Sale items</Text><Text style={s.muted}>{cart.state.items.length} {cart.state.items.length === 1 ? 'item' : 'items'}</Text></View>
        </View>}
        renderItem={renderCartItem} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7}
        ListEmptyComponent={<Text style={s.empty}>Add a product to start the sale.</Text>}/>
      <View style={s.footer}><View style={s.grow}><Text style={s.muted}>Subtotal</Text><Text style={s.total}>{formatCurrency(cart.totalPaise)}</Text></View><Pressable accessibilityRole="button" disabled={!cart.state.items.length} accessibilityState={{disabled: !cart.state.items.length}} onPress={() => router.push('/sales/checkout')} style={({pressed}) => [s.primary, !cart.state.items.length && s.disabled, pressed && s.pressed]}><Text style={s.primaryText}>Checkout</Text></Pressable></View>
      <Modal visible={sheetVisible} transparent animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => { if (!saving) setSheetVisible(false); }}>
        <View style={s.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!saving) setSheetVisible(false); }} accessibilityRole="button" accessibilityLabel="Close product item sheet" />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetHost}>
          <SafeAreaView edges={['bottom']} style={s.sheet} accessibilityViewIsModal onTouchEnd={event => event.stopPropagation()}>
          <Text style={s.heading}>{selected?.name}</Text><Text style={s.muted}>{selected?.track_inventory ? `${selected.stock_quantity} ${selected.unit_symbol} available` : 'Not tracked'}</Text>
          {selected && selectedUnits.length > 1 && <View style={s.actions}>{selectedUnits.map(u => { const unavailable = !editing && cart.state.items.some(i => i.productId === selected.id && i.sellingUnitId === u.id); return <Pressable key={u.id} disabled={unavailable} onPress={() => setSellingUnit(u)} style={({ pressed }) => [[s.action, sellingUnit?.id === u.id && s.selected, unavailable && s.disabled], pressed && { opacity: 0.68 }]}><Text style={s.link}>{u.label} · {formatCurrency(u.pricePaise)}{unavailable ? ' · Added' : ''}</Text></Pressable>; })}</View>}
          <Text style={s.label}>Quantity ({selected?.unit_symbol})</Text><TextInput accessibilityLabel="Quantity" style={s.input} keyboardType="decimal-pad" value={quantity} onChangeText={v => { setQuantity(v); setItemError(''); }} editable={!saving}/>
          <Text style={s.muted}>{valid && selected && sellingUnit ? `${formatCurrency(Math.round(amount * sellingUnit.pricePaise))} · ${Number((amount * sellingUnit.conversionRate).toFixed(6))} ${selected.unit_symbol} required` : 'Enter a valid quantity.'}</Text>
          {!!itemError && <Text accessibilityLiveRegion="polite" style={s.danger}>{itemError}</Text>}
          <Pressable accessibilityRole="button" disabled={!valid || saving} accessibilityState={{disabled: !valid || saving}} style={({pressed}) => [s.primary, (!valid || saving) && s.disabled, pressed && s.pressed]} onPress={() => void saveItem()}><Text style={s.primaryText}>{editing ? 'Update item' : 'Add to sale'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSheetVisible(false)} style={({ pressed }) => [s.action, pressed && { opacity: 0.68 }]}><Text style={s.link}>Cancel</Text></Pressable>
          </SafeAreaView></KeyboardAvoidingView>
        </View>
      </Modal>
      <Modal visible={customerSheetVisible} transparent animationType={reducedMotion ? 'none' : 'slide'} onRequestClose={() => setCustomerSheetVisible(false)}>
        <View style={s.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCustomerSheetVisible(false)} accessibilityRole="button" accessibilityLabel="Close customer selection" />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetHost}>
          <SafeAreaView edges={['bottom']} style={s.customerSheet} accessibilityViewIsModal onTouchEnd={event => event.stopPropagation()}>
            <View style={s.sheetHeader}>
              <Text style={s.heading}>Select customer</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close customer selection" onPress={() => setCustomerSheetVisible(false)} style={({ pressed }) => [s.clearCustomer, pressed && { opacity: 0.68 }]}>
                <X size={20} color={C.muted} />
              </Pressable>
            </View>
            <View style={s.search}>
              <Search size={19} color={C.muted} />
              <TextInput accessibilityLabel="Search customers" style={s.searchInput} placeholder="Search name, phone, email or GSTIN" placeholderTextColor={C.muted} value={customerSearch} onChangeText={setCustomerSearch} autoCapitalize="none" autoCorrect={false} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => { cart.clearCustomer(); setCustomerSheetVisible(false); }} style={({ pressed }) => [s.walkInRow, pressed && { opacity: 0.68 }]}>
              <Text style={s.name}>Walk-in customer</Text>
            </Pressable>
            {customerLoading && customers.length === 0 ? <ActivityIndicator color={C.primary} /> : customerError && customers.length === 0 ? <Pressable style={({ pressed }) => pressed && { opacity: 0.68 }} accessibilityRole="button" onPress={() => void loadCustomers(0)}><Text style={s.link}>Unable to load customers. Try again.</Text></Pressable> : !customerLoading && customers.length === 0 ? <Text style={s.empty}>{customerQuery ? 'No matching customers' : 'No active customers'}</Text> : <FlatList data={customers} keyExtractor={item => String(item.id)} keyboardShouldPersistTaps="handled" onEndReached={() => { if (customerSearch.trim() === customerQuery && customerMore && !customerLoading) void loadCustomers(customerPage.current + 1); }} onEndReachedThreshold={0.35} renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Select customer ${item.name}`} onPress={() => { cart.selectCustomer(item.id, item.name); setCustomerSheetVisible(false); }} style={({ pressed }) => [s.customerRow, pressed && s.pressed]}><View style={s.customerIcon}><UserRound size={19} color={C.primary} /></View><View style={s.grow}><Text style={s.name}>{item.name}</Text>{item.phone ? <Text style={s.muted}>{item.phone}</Text> : null}</View></Pressable>} ItemSeparatorComponent={() => <View style={s.separator} />} ListFooterComponent={customerLoading ? <ActivityIndicator color={C.primary} /> : undefined} />}
            <Pressable accessibilityRole="button" onPress={() => router.push('/customers/create')} style={({ pressed }) => [s.addCustomer, pressed && { opacity: 0.68 }]}><Plus size={17} color={C.primary} /><Text style={s.link}>Add customer</Text></Pressable>
          </SafeAreaView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen:{flex:1,backgroundColor:appColors.background},content:{padding:16,gap:12},section:{gap:12},label:{fontSize:13,fontWeight:'600',color:C.text},input:{minHeight:48,borderWidth:1,borderColor:C.border,borderRadius:9,paddingHorizontal:12,color:C.text,fontSize:15},search:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:12,borderWidth:1,borderColor:C.border,borderRadius:9,backgroundColor:C.surface},searchInput:{flex:1,minHeight:48,color:C.text,fontSize:14},heading:{fontSize:17,fontWeight:'700',color:C.text},cards:{gap:10,paddingVertical:2},card:{width:160,borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,gap:8,justifyContent:'space-between'},name:{fontSize:14,fontWeight:'600',color:C.text},muted:{fontSize:12,color:C.muted},add:{minHeight:44,backgroundColor:C.soft,borderRadius:16,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},link:{color:C.primary,fontWeight:'600',fontSize:13},danger:{color:C.error,fontSize:13},disabled:{opacity:0.45},between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8},item:{flexDirection:'row',gap:12,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:C.border},grow:{flex:1,gap:5},actions:{flexDirection:'row',gap:16},action:{minWidth:44,minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},empty:{color:C.muted,textAlign:'center',paddingVertical:32},footer:{flexDirection:'row',alignItems:'center',gap:16,padding:16,borderTopWidth:1,borderColor:C.border},total:{fontSize:23,fontWeight:'700',color:C.text},primary:{minHeight:48,backgroundColor:C.primary,borderRadius:16,paddingHorizontal:24,alignItems:'center',justifyContent:'center'},primaryText:{color:C.white,fontWeight:'600',fontSize:15},overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'transparent'},sheet:{backgroundColor:C.white,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,gap:12},
  pressed:{opacity:0.68},customerPicker:{minHeight:56,borderWidth:1,borderColor:C.border,borderRadius:16,paddingHorizontal:12,flexDirection:'row',alignItems:'center',gap:10},clearCustomer:{minWidth:40,minHeight:40,alignItems:'center',justifyContent:'center'},customerSheet:{maxHeight:'82%',backgroundColor:C.white,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,gap:12},sheetHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},customerRow:{minHeight:60,flexDirection:'row',alignItems:'center',gap:10,paddingVertical:8},customerIcon:{width:36,height:36,borderRadius:9,backgroundColor:C.soft,alignItems:'center',justifyContent:'center'},separator:{height:StyleSheet.hairlineWidth,backgroundColor:C.border},walkInRow:{padding:12,borderWidth:1,borderColor:C.border,borderRadius:16,gap:3},addCustomer:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:6,borderTopWidth:StyleSheet.hairlineWidth,borderColor:C.border},
  sheetHost:{justifyContent:'flex-end'},
  selected:{backgroundColor:C.soft,borderRadius:16},
});
