
// import { useFocusEffect, useRouter } from 'expo-router';
// import { useSQLiteContext } from 'expo-sqlite';
// import {
//     Building2,
//     ChevronRight,
//     Plus,
//     Search,
//     X,
// } from 'lucide-react-native';
// import { useCallback, useEffect, useRef, useState } from 'react';
// import {
//     ActivityIndicator,
//     FlatList,
//     Pressable,
//     RefreshControl,
//     StyleSheet,
//     Text,
//     TextInput,
//     View,
// } from 'react-native';
// import { SafeAreaView } from 'react-native-safe-area-context';

// import { colors } from '../../src/features/dashboard/dashboard.styles';
// import { getSuppliers } from '../../src/features/suppliers/suppliers.repository';
// import type { Supplier } from '../../src/features/suppliers/suppliers.types';

// const PAGE_SIZE = 50;
// const SEARCH_DELAY = 250;

// type Filter = 'active' | 'archived';
// type LoadMode = 'initial' | 'refresh' | 'more';

// interface LoadError {
//     message: string;
//     mode: LoadMode;
// }

// export default function SuppliersScreen() {
//     const db = useSQLiteContext();
//     const router = useRouter();

//     const [search, setSearch] = useState('');
//     const [query, setQuery] = useState('');
//     const [filter, setFilter] = useState<Filter>('active');
//     const [rows, setRows] = useState<Supplier[]>([]);
//     const [mode, setMode] = useState<LoadMode | null>('initial');
//     const [error, setError] = useState<LoadError | null>(null);

//     const focused = useRef(false);
//     const generation = useRef(0);
//     const offset = useRef(0);
//     const hasMore = useRef(false);
//     const pending = useRef<LoadMode | null>(null);
//     const failed = useRef(false);

//     useEffect(() => {
//         const timer = setTimeout(
//             () => setQuery(search.trim()),
//             SEARCH_DELAY,
//         );

//         return () => clearTimeout(timer);
//     }, [search]);

//     const load = useCallback(
//         async (nextMode: LoadMode) => {
//             if (!focused.current || pending.current) return;

//             const append = nextMode === 'more';

//             if (append && !hasMore.current) return;

//             const token = ++generation.current;
//             const start = append ? offset.current : 0;

//             pending.current = nextMode;
//             failed.current = false;

//             setMode(nextMode);
//             setError(null);

//             try {
//                 const result = await getSuppliers(db, {
//                     search: query,
//                     isActive: filter === 'active',
//                     limit: PAGE_SIZE,
//                     offset: start,
//                 });

//                 if (!focused.current || token !== generation.current) {
//                     return;
//                 }

//                 offset.current = start + result.length;
//                 hasMore.current = result.length === PAGE_SIZE;

//                 setRows((current) => {
//                     if (!append) return result;

//                     const existingIds = new Set(
//                         current.map((supplier) => supplier.id),
//                     );

//                     return [
//                         ...current,
//                         ...result.filter(
//                             (supplier) => !existingIds.has(supplier.id),
//                         ),
//                     ];
//                 });
//             } catch {
//                 if (!focused.current || token !== generation.current) {
//                     return;
//                 }

//                 failed.current = true;

//                 setError({
//                     message: 'Unable to load suppliers. Please try again.',
//                     mode: nextMode,
//                 });
//             } finally {
//                 if (focused.current && token === generation.current) {
//                     pending.current = null;
//                     setMode(null);
//                 }
//             }
//         },
//         [db, filter, query],
//     );

//     useFocusEffect(
//         useCallback(() => {
//             focused.current = true;
//             pending.current = null;
//             offset.current = 0;
//             hasMore.current = false;
//             failed.current = false;

//             setRows([]);

//             void load('initial');

//             return () => {
//                 focused.current = false;
//                 generation.current += 1;
//                 pending.current = null;
//             };
//         }, [load]),
//     );

//     const loadMore = () => {
//         if (!failed.current) {
//             void load('more');
//         }
//     };

//     const retry = () => {
//         if (error) {
//             void load(error.mode);
//         }
//     };

//     const renderError = () => (
//         <View style={styles.state}>
//             <Text style={styles.error}>{error?.message}</Text>

//             <Pressable
//                 accessibilityRole="button"
//                 onPress={retry}
//                 style={styles.retry}
//             >
//                 <Text style={styles.selectedText}>Retry</Text>
//             </Pressable>
//         </View>
//     );

//     return (
//         <SafeAreaView
//             style={styles.page}
//             edges={['top', 'left', 'right']}
//         >
//             <View style={styles.header}>
//                 <View style={styles.titleRow}>
//                     <Text
//                         accessibilityRole="header"
//                         style={styles.title}
//                     >
//                         Suppliers
//                     </Text>

//                     <Pressable
//                         accessibilityRole="button"
//                         accessibilityLabel="Add supplier"
//                         onPress={() => router.push('/suppliers/create')}
//                         style={({ pressed }) => [
//                             styles.add,
//                             pressed && styles.pressed,
//                         ]}
//                     >
//                         <Plus size={18} color={colors.surface} />
//                         <Text style={styles.addText}>Add Supplier</Text>
//                     </Pressable>
//                 </View>

//                 <View style={styles.search}>
//                     <Search size={19} color={colors.secondary} />

//                     <TextInput
//                         accessibilityLabel="Search suppliers"
//                         style={styles.input}
//                         placeholder="Search suppliers..."
//                         placeholderTextColor={colors.secondary}
//                         value={search}
//                         onChangeText={setSearch}
//                         autoCorrect={false}
//                         autoCapitalize="none"
//                         returnKeyType="search"
//                     />

//                     {search.length > 0 && (
//                         <Pressable
//                             accessibilityRole="button"
//                             accessibilityLabel="Clear search"
//                             onPress={() => setSearch('')}
//                             style={styles.clearButton}
//                         >
//                             <X size={17} color={colors.secondary} />
//                         </Pressable>
//                     )}
//                 </View>

//                 <View style={styles.filters}>
//                     {(['active', 'archived'] as const).map((value) => (
//                         <Pressable
//                             key={value}
//                             accessibilityRole="button"
//                             accessibilityState={{
//                                 selected: filter === value,
//                             }}
//                             onPress={() => setFilter(value)}
//                             style={[
//                                 styles.filter,
//                                 filter === value && styles.selected,
//                             ]}
//                         >
//                             <Text
//                                 style={[
//                                     styles.filterText,
//                                     filter === value && styles.selectedText,
//                                 ]}
//                             >
//                                 {value === 'active' ? 'Active' : 'Archived'}
//                             </Text>
//                         </Pressable>
//                     ))}
//                 </View>
//             </View>

//             <FlatList
//                 data={rows}
//                 keyExtractor={(item) => String(item.id)}
//                 showsVerticalScrollIndicator={false}
//                 keyboardShouldPersistTaps="handled"
//                 keyboardDismissMode="on-drag"
//                 refreshControl={
//                     <RefreshControl
//                         refreshing={mode === 'refresh'}
//                         onRefresh={() => void load('refresh')}
//                         tintColor={colors.primary}
//                         colors={[colors.primary]}
//                     />
//                 }
//                 onEndReached={loadMore}
//                 onEndReachedThreshold={0.35}
//                 renderItem={({ item }) => (
//                     <Pressable
//                         accessibilityRole="button"
//                         accessibilityLabel={`Open supplier ${item.name}`}
//                         onPress={() =>
//                             router.push({
//                                 pathname: '/suppliers/[id]',
//                                 params: { id: String(item.id) },
//                             })
//                         }
//                         style={({ pressed }) => [
//                             styles.row,
//                             pressed && styles.pressed,
//                         ]}
//                     >
//                         <View style={styles.icon}>
//                             <Building2 size={20} color={colors.primary} />
//                         </View>

//                         <View style={styles.details}>
//                             <Text style={styles.name} numberOfLines={1}>
//                                 {item.name}
//                             </Text>

//                             {item.phone ? (
//                                 <Text style={styles.phone} numberOfLines={1}>
//                                     {item.phone}
//                                 </Text>
//                             ) : null}
//                         </View>

//                         <ChevronRight
//                             size={19}
//                             color={colors.secondary}
//                         />
//                     </Pressable>
//                 )}
//                 ItemSeparatorComponent={() => (
//                     <View style={styles.separator} />
//                 )}
//                 ListEmptyComponent={
//                     mode ? (
//                         <View style={styles.state}>
//                             <ActivityIndicator color={colors.primary} />
//                             <Text style={styles.muted}>
//                                 Loading suppliers...
//                             </Text>
//                         </View>
//                     ) : error ? (
//                         renderError()
//                     ) : (
//                         <View style={styles.state}>
//                             <Building2 size={28} color={colors.secondary} />

//                             <Text style={styles.name}>
//                                 {query
//                                     ? 'No matching suppliers'
//                                     : filter === 'archived'
//                                         ? 'No archived suppliers'
//                                         : 'No suppliers yet'}
//                             </Text>

//                             {!query && filter === 'active' && (
//                                 <Text style={styles.muted}>
//                                     Add a supplier to get started.
//                                 </Text>
//                             )}
//                         </View>
//                     )
//                 }
//                 ListFooterComponent={
//                     rows.length > 0 && error ? (
//                         renderError()
//                     ) : mode === 'more' ? (
//                         <ActivityIndicator
//                             style={styles.footer}
//                             color={colors.primary}
//                         />
//                     ) : undefined
//                 }
//             />
//         </SafeAreaView>
//     );
// }

// const styles = StyleSheet.create({
//     page: {
//         flex: 1,
//         backgroundColor: colors.surface,
//     },
//     header: {
//         padding: 16,
//         paddingBottom: 12,
//         gap: 12,
//     },
//     titleRow: {
//         flexDirection: 'row',
//         alignItems: 'center',
//         justifyContent: 'space-between',
//         gap: 12,
//     },
//     title: {
//         flexShrink: 1,
//         fontSize: 24,
//         fontWeight: '700',
//         color: colors.text,
//     },
//     add: {
//         flexDirection: 'row',
//         alignItems: 'center',
//         justifyContent: 'center',
//         gap: 6,
//         minHeight: 44,
//         paddingHorizontal: 12,
//         backgroundColor: colors.primary,
//         borderRadius: 8,
//     },
//     addText: {
//         color: colors.surface,
//         fontWeight: '600',
//         fontSize: 13,
//     },
//     search: {
//         flexDirection: 'row',
//         alignItems: 'center',
//         gap: 8,
//         minHeight: 44,
//         paddingLeft: 12,
//         paddingRight: 4,
//         backgroundColor: colors.background,
//         borderWidth: 1,
//         borderColor: colors.border,
//         borderRadius: 8,
//     },
//     input: {
//         flex: 1,
//         minHeight: 44,
//         color: colors.text,
//         fontSize: 14,
//     },
//     clearButton: {
//         width: 44,
//         height: 44,
//         alignItems: 'center',
//         justifyContent: 'center',
//     },
//     filters: {
//         flexDirection: 'row',
//         gap: 8,
//     },
//     filter: {
//         minHeight: 44,
//         paddingHorizontal: 14,
//         justifyContent: 'center',
//         backgroundColor: colors.background,
//         borderWidth: 1,
//         borderColor: colors.border,
//         borderRadius: 8,
//     },
//     selected: {
//         backgroundColor: colors.primaryLight,
//         borderColor: colors.primary,
//     },
//     filterText: {
//         color: colors.secondary,
//         fontSize: 13,
//         fontWeight: '500',
//     },
//     selectedText: {
//         color: colors.primary,
//         fontWeight: '600',
//         fontSize: 13,
//     },
//     row: {
//         flexDirection: 'row',
//         alignItems: 'center',
//         paddingHorizontal: 16,
//         paddingVertical: 12,
//         minHeight: 64,
//         gap: 12,
//     },
//     icon: {
//         width: 40,
//         height: 40,
//         borderRadius: 10,
//         backgroundColor: colors.primaryLight,
//         alignItems: 'center',
//         justifyContent: 'center',
//     },
//     details: {
//         flex: 1,
//         minWidth: 0,
//         gap: 3,
//     },
//     name: {
//         color: colors.text,
//         fontSize: 15,
//         fontWeight: '600',
//     },
//     phone: {
//         color: colors.secondary,
//         fontSize: 13,
//     },
//     separator: {
//         height: StyleSheet.hairlineWidth,
//         backgroundColor: colors.border,
//         marginLeft: 68,
//     },
//     state: {
//         alignItems: 'center',
//         padding: 24,
//         gap: 10,
//     },
//     muted: {
//         color: colors.secondary,
//         fontSize: 13,
//         textAlign: 'center',
//     },
//     error: {
//         color: colors.danger,
//         fontSize: 13,
//         textAlign: 'center',
//     },
//     retry: {
//         minHeight: 44,
//         paddingHorizontal: 20,
//         justifyContent: 'center',
//         borderWidth: 1,
//         borderColor: colors.border,
//         borderRadius: 8,
//     },
//     footer: {
//         padding: 16,
//     },
//     pressed: {
//         opacity: 0.65,
//     },
// });
