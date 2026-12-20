import { useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search, Plus, Pencil, Trash2 } from 'lucide-react-native';
import { useSaleCart } from '../../src/features/sales/SaleCartProvider';
import { searchSaleProducts } from '../../src/features/sales/sales.repository';
import { getProductById } from '../../src/features/products/products.repository';
import type { Product } from '../../src/features/products/products.types';
import { formatCurrency } from '../../src/utils/currency';

const C = { text: '#0F172A', muted: '#64748B', border: '#E2E8F0', surface: '#F8FAFC', primary: '#2563EB', soft: '#EFF6FF', error: '#DC2626', white: '#FFFFFF' };

export default function CreateSaleScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const cart = useSaleCart();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [more, setMore] = useState(false);
  const page = useRef(0);
  const request = useRef(0);
  const busy = useRef(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [editing, setEditing] = useState(false);
  const [itemError, setItemError] = useState('');
  const [saving, setSaving] = useState(false);
  const itemBusy = useRef(false);
  useEffect(() => {
    const id = request.current + 1;
    request.current = id;
    busy.current = true;
    const timer = setTimeout(() => {
      setLoading(true); setError(false); setProducts([]); setMore(false);
      void searchSaleProducts(db, query, 0).then(result => {
        if (id !== request.current) return;
        setProducts(result.products); setMore(result.hasMore); page.current = 0;
      }).catch(() => { if (id === request.current) setError(true); }).finally(() => {
        if (id === request.current) { busy.current = false; setLoading(false); }
      });
    }, 250);
    return () => { clearTimeout(timer); request.current = id + 1; };
  }, [db, query, retry]);
  async function loadMore() {
    if (busy.current || !more || error) return;
    busy.current = true; setLoading(true);
    const id = request.current;
    try {
      const result = await searchSaleProducts(db, query, page.current + 1);
      if (id !== request.current) return;
      setProducts(previous => [...previous, ...result.products.filter(p => !previous.some(old => old.id === p.id))]);
      page.current = result.page; setMore(result.hasMore);
    } catch { if (id === request.current) setError(true); }
    finally { if (id === request.current) { busy.current = false; setLoading(false); } }
  }
  async function openItem(id: number, edit: boolean) {
    if (itemBusy.current) return;
    itemBusy.current = true;
    try {
      const product = await getProductById(db, id);
      if (!product || !product.is_active || product.stock_quantity <= 0) { Alert.alert('Product unavailable'); return; }
      setEditing(edit); setQuantity(edit ? String(cart.state.items.find(i => i.productId === id)?.quantity ?? 1) : String(Math.min(1, product.stock_quantity)));
      setItemError(''); setSelected(product);
    } catch { Alert.alert('Unable to load product', 'Please try again.'); }
    finally { itemBusy.current = false; }
  }
  const amount = Number(quantity);
  const valid = /^\d+(\.\d{1,6})?$/.test(quantity) && Number.isFinite(amount) && amount > 0 && !!selected && amount <= selected.stock_quantity && Number.isSafeInteger(Math.round(amount * selected.selling_price));
  async function saveItem() {
    if (!selected || !valid || itemBusy.current) return;
    itemBusy.current = true; setSaving(true);
    try {
      const latest = await getProductById(db, selected.id);
      if (!latest || !latest.is_active || amount > latest.stock_quantity || !Number.isSafeInteger(Math.round(amount * latest.selling_price))) { setItemError('Product or available stock has changed.'); return; }
      if (editing) cart.updateProduct(latest, amount); else cart.addProduct(latest, amount);
      setSelected(null);
    } catch { setItemError('Unable to add item. Please try again.'); }
    finally { itemBusy.current = false; setSaving(false); }
  }
  return (
    <SafeAreaView style={s.screen} edges={['left', 'right', 'bottom']}>
      <Stack.Screen options={{ title: 'New Sale' }} />
      <FlatList data={cart.state.items} keyExtractor={item => String(item.productId)} keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}
        ListHeaderComponent={<View style={s.section}>
          <Text style={s.label}>Customer (optional)</Text>
          <TextInput style={s.input} accessibilityLabel="Customer name" placeholder="Walk-in customer" placeholderTextColor={C.muted} value={cart.state.customerName} onChangeText={cart.setCustomer} />
          <View style={s.search}><Search size={19} color={C.muted}/><TextInput style={s.searchInput} accessibilityLabel="Search products" placeholder="Search products or barcode" placeholderTextColor={C.muted} value={query} onChangeText={setQuery} /></View>
          <Text style={s.heading}>Products</Text>
          <FlatList horizontal data={products} keyExtractor={p => String(p.id)} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} onEndReached={() => void loadMore()} onEndReachedThreshold={0.5} contentContainerStyle={s.cards}
            renderItem={({item: p}) => { const added = cart.state.items.some(i => i.productId === p.id); return <View style={s.card}>
              <Text style={s.name} numberOfLines={2}>{p.name}</Text><Text style={s.muted}>{p.stock_quantity} {p.unit_symbol} available</Text><Text style={s.name}>{formatCurrency(p.selling_price)} / {p.unit_symbol}</Text>
              <Pressable disabled={added} accessibilityRole="button" accessibilityLabel={`Add ${p.name}`} accessibilityState={{disabled: added}} onPress={() => void openItem(p.id, false)} style={[s.add, added && s.disabled]}><Plus size={16} color={C.primary}/><Text style={s.link}>{added ? 'Added' : 'Add'}</Text></Pressable>
            </View>; }} ListFooterComponent={loading ? <ActivityIndicator color={C.primary}/> : undefined}/>
          {error ? <Pressable accessibilityRole="button" onPress={() => setRetry(n => n + 1)}><Text style={s.link}>Unable to load products. Retry</Text></Pressable> : !loading && products.length === 0 ? <Text style={s.muted}>No available products found.</Text> : null}
          <View style={s.between}><Text style={s.heading}>Sale Items</Text><Text style={s.muted}>{cart.state.items.length} items</Text></View>
        </View>}
        renderItem={({item}) => <View style={s.item}><View style={s.grow}><Text style={s.name}>{item.productName}</Text><Text style={s.muted}>{item.quantity} {item.unit} × {formatCurrency(item.sellingPricePaise)}</Text><View style={s.actions}><Pressable accessibilityRole="button" accessibilityLabel={`Edit ${item.productName}`} onPress={() => void openItem(item.productId, true)} style={s.action}><Pencil size={15} color={C.primary}/><Text style={s.link}>Edit</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.productName}`} onPress={() => Alert.alert('Remove item?', item.productName, [{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>cart.removeProduct(item.productId)}])} style={s.action}><Trash2 size={15} color={C.error}/><Text style={s.danger}>Remove</Text></Pressable></View></View><Text style={s.name}>{formatCurrency(item.lineTotalPaise)}</Text></View>}
        ListEmptyComponent={<Text style={s.empty}>Add products to start a sale.</Text>}/>
      <View style={s.footer}><View style={s.grow}><Text style={s.muted}>Subtotal</Text><Text style={s.total}>{formatCurrency(cart.totalPaise)}</Text></View><Pressable accessibilityRole="button" disabled={!cart.state.items.length} accessibilityState={{disabled: !cart.state.items.length}} onPress={() => router.push('/sales/checkout')} style={[s.primary, !cart.state.items.length && s.disabled]}><Text style={s.primaryText}>Checkout</Text></Pressable></View>
      <Modal visible={selected !== null} transparent animationType="slide" onRequestClose={() => { if (!saving) setSelected(null); }}>
        <View style={s.overlay}><SafeAreaView edges={['bottom']} style={s.sheet} accessibilityViewIsModal>
          <Text style={s.heading}>{selected?.name}</Text><Text style={s.muted}>{selected?.stock_quantity} {selected?.unit_symbol} available</Text>
          <Text style={s.label}>Quantity ({selected?.unit_symbol})</Text><TextInput accessibilityLabel="Quantity" style={s.input} keyboardType="decimal-pad" value={quantity} onChangeText={v => { setQuantity(v); setItemError(''); }} editable={!saving}/>
          <Text style={s.muted}>{valid && selected ? formatCurrency(Math.round(amount * selected.selling_price)) : 'Enter a valid available quantity.'}</Text>
          {!!itemError && <Text accessibilityLiveRegion="polite" style={s.danger}>{itemError}</Text>}
          <Pressable accessibilityRole="button" disabled={!valid || saving} accessibilityState={{disabled: !valid || saving}} style={[s.primary, (!valid || saving) && s.disabled]} onPress={() => void saveItem()}><Text style={s.primaryText}>{editing ? 'Update item' : 'Add to sale'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setSelected(null)} style={s.action}><Text style={s.link}>Cancel</Text></Pressable>
        </SafeAreaView></View>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen:{flex:1,backgroundColor:C.white},content:{padding:16,gap:12},section:{gap:12},label:{fontSize:13,fontWeight:'600',color:C.text},input:{minHeight:48,borderWidth:1,borderColor:C.border,borderRadius:9,paddingHorizontal:12,color:C.text,fontSize:15},search:{flexDirection:'row',alignItems:'center',gap:9,paddingHorizontal:12,borderWidth:1,borderColor:C.border,borderRadius:9,backgroundColor:C.surface},searchInput:{flex:1,minHeight:48,color:C.text,fontSize:14},heading:{fontSize:17,fontWeight:'700',color:C.text},cards:{gap:10,paddingVertical:2},card:{width:160,borderWidth:1,borderColor:C.border,borderRadius:12,padding:12,gap:8,justifyContent:'space-between'},name:{fontSize:14,fontWeight:'600',color:C.text},muted:{fontSize:12,color:C.muted},add:{minHeight:44,backgroundColor:C.soft,borderRadius:8,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},link:{color:C.primary,fontWeight:'600',fontSize:13},danger:{color:C.error,fontSize:13},disabled:{opacity:0.45},between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:8},item:{flexDirection:'row',gap:12,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:C.border},grow:{flex:1,gap:5},actions:{flexDirection:'row',gap:16},action:{minHeight:44,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:5},empty:{color:C.muted,textAlign:'center',paddingVertical:32},footer:{flexDirection:'row',alignItems:'center',gap:16,padding:16,borderTopWidth:1,borderColor:C.border},total:{fontSize:23,fontWeight:'700',color:C.text},primary:{minHeight:48,backgroundColor:C.primary,borderRadius:9,paddingHorizontal:24,alignItems:'center',justifyContent:'center'},primaryText:{color:C.white,fontWeight:'600',fontSize:15},overlay:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(0,0,0,0.35)'},sheet:{backgroundColor:C.white,borderTopLeftRadius:20,borderTopRightRadius:20,padding:20,gap:12}
});
