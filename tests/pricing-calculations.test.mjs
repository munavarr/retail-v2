import assert from 'node:assert/strict';
import test from 'node:test';

const {
  calculateMarkup,
  calculateProfit,
  calculateSellingPrice,
  formatCalculatedValue,
} = await import('../src/features/products/product-form.utils.ts');

test('calculates markup and profit from purchase and selling prices', () => {
  assert.equal(calculateMarkup('100', '150'), 50);
  assert.equal(calculateProfit('100', '150'), 50);
});

test('calculates selling price from positive and negative markup', () => {
  assert.equal(calculateSellingPrice('100', '50'), 150);
  assert.equal(calculateSellingPrice('100', '-25.5'), 74.5);
  assert.equal(formatCalculatedValue(calculateSellingPrice('125.50', '12.5')), '141.19');
});

test('handles empty values and zero purchase prices safely', () => {
  assert.equal(calculateMarkup('0', '10'), null);
  assert.equal(calculateMarkup('', '10'), null);
  assert.equal(calculateSellingPrice('0', '-25'), 0);
  assert.equal(calculateSellingPrice('', '25'), null);
  assert.equal(calculateProfit('0', '10'), 10);
});
