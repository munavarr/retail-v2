import assert from 'node:assert/strict';
import test from 'node:test';

const { EMPTY_SALE_CART, sellingUnits, addCartItem, updateCartItem, removeCartItem, getCartTotalPaise } = await import('../src/features/sales/sales.cart.ts');
const product = { id: 1, name: 'Rice', unit_id: 1, unit_name: 'Kilogram', unit_symbol: 'kg', selling_price: 1000, secondary_unit_id: 2, secondary_unit_symbol: 'bag', conversion_rate: 5, secondary_selling_price: 0, track_inventory: 1, stock_quantity: 10 };

test('cart supports mixed units and preserves zero prices', () => {
  const [primary, secondary] = sellingUnits(product);
  let state = addCartItem(EMPTY_SALE_CART, product, primary, 2);
  state = addCartItem(state, product, secondary, 1);
  assert.equal(state.items.length, 2);
  assert.equal(state.items[1].sellingPricePaise, 0);
  assert.equal(state.items[1].primaryQuantity, 5);
  assert.equal(getCartTotalPaise(state), 2000);
});

test('cart validates combined stock, decimals, edits and removal', () => {
  const [primary, secondary] = sellingUnits(product);
  let state = addCartItem(EMPTY_SALE_CART, product, primary, 5.123456);
  assert.throws(() => addCartItem(state, product, secondary, 1.000001), /inventory/);
  state = updateCartItem(state, product, primary, 2.5, state.items[0]);
  assert.equal(state.items[0].quantity, 2.5);
  assert.equal(removeCartItem(state, state.items[0]).items.length, 0);
  assert.throws(() => addCartItem(EMPTY_SALE_CART, product, primary, 1.1234567), /6 decimal/);
});

test('untracked products ignore stock limits', () => {
  const [primary] = sellingUnits({ ...product, track_inventory: 0, stock_quantity: 0 });
  const state = addCartItem(EMPTY_SALE_CART, { ...product, track_inventory: 0, stock_quantity: 0 }, primary, 100.5);
  assert.equal(state.items[0].quantity, 100.5);
});

test('editing a secondary-unit line preserves the other line and its identity', () => {
  const [primary, secondary] = sellingUnits(product);
  let state = addCartItem(EMPTY_SALE_CART, product, primary, 2);
  state = addCartItem(state, product, secondary, 1);
  const primaryItem = state.items[0];
  state = updateCartItem(state, product, secondary, 0.5, state.items[1]);
  assert.equal(state.items[0], primaryItem);
  assert.equal(state.items[1].sellingUnitId, secondary.id);
  assert.equal(state.items[1].primaryQuantity, 2.5);
  assert.equal(getCartTotalPaise(state), 2000);
});
