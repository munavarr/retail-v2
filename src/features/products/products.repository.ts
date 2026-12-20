import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  Category,
  Unit,
  Product,
  ProductInput,
  CreateProductInput,
  UpdateProductInput,
  ProductFilters,
  ProductSummary,
} from './products.types';

const PRODUCT_STOCK = 'COALESCE((SELECT SUM(sm.quantity) FROM stock_movements sm WHERE sm.product_id = p.id), 0)';

const PRODUCT_SELECT = `
  SELECT
    p.*,
    c.name AS category_name,
    u.name AS unit_name,
    u.symbol AS unit_symbol,
    su.name AS secondary_unit_name,
    su.symbol AS secondary_unit_symbol,
    ${PRODUCT_STOCK} AS stock_quantity
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  INNER JOIN units u ON u.id = p.unit_id
  LEFT JOIN units su ON su.id = p.secondary_unit_id
`;

function validateProduct(input: ProductInput): void {
  if (!input.name.trim()) {
    throw new Error('Product name is required.');
  }

  if (!Number.isSafeInteger(input.unitId) || input.unitId <= 0) {
    throw new Error('A valid unit is required.');
  }

  if (!Number.isSafeInteger(input.purchasePrice) || input.purchasePrice < 0) {
    throw new Error('Invalid purchase price.');
  }

  if (!Number.isSafeInteger(input.sellingPrice) || input.sellingPrice < 0) {
    throw new Error('Invalid selling price.');
  }
  if (input.secondaryUnitId != null && input.secondaryUnitId === input.unitId) throw new Error('Secondary unit must differ from primary unit.');
  if (input.conversionRate != null && (!Number.isFinite(input.conversionRate) || input.conversionRate <= 0)) throw new Error('Invalid conversion rate.');
  if (input.secondarySellingPrice != null && (!Number.isSafeInteger(input.secondarySellingPrice) || input.secondarySellingPrice < 0)) throw new Error('Invalid secondary selling price.');
  if (input.conversionRate != null && input.secondarySellingPrice == null && !Number.isSafeInteger(Math.round(input.sellingPrice * input.conversionRate))) throw new Error('Calculated secondary selling price is too large.');

  const reorderLevel = input.reorderLevel ?? 0;

  if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
    throw new Error('Invalid reorder level.');
  }
}

function optionalText(value?: string | null): string | null {
  return value?.trim() || null;
}

async function validateUnitConfiguration(db: SQLiteDatabase, input: ProductInput): Promise<void> {
  if (input.secondaryUnitId == null) {
    if (input.conversionRate != null || input.secondarySellingPrice != null) throw new Error('Secondary pricing requires a secondary unit.');
    return;
  }
  if (!(await db.getFirstAsync('SELECT id FROM units WHERE id = ?', [input.secondaryUnitId]))) throw new Error('A valid secondary unit is required.');
  if (input.conversionRate == null) throw new Error('Conversion rate is required.');
}

export async function createProduct(
  db: SQLiteDatabase,
  input: CreateProductInput,
): Promise<number> {
  validateProduct(input);
  await validateUnitConfiguration(db, input);

  const openingStock = input.openingStock ?? 0;
  if (input.trackInventory === false && openingStock !== 0) throw new Error('Opening stock is not allowed for untracked products.');
  const secondaryPrice = input.secondarySellingPrice ?? (input.conversionRate ? Math.round(input.sellingPrice * input.conversionRate) : null);

  if (!Number.isFinite(openingStock) || openingStock < 0) {
    throw new Error('Invalid opening stock.');
  }

  let productId = 0;

  await db.withExclusiveTransactionAsync(async (tx) => {
    const result = await tx.runAsync(
      `
        INSERT INTO products (
          name,
          sku,
          barcode,
          category_id,
          unit_id,
          purchase_price,
          selling_price,
          secondary_unit_id,
          conversion_rate,
          secondary_selling_price,
          track_inventory,
          reorder_level
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        input.name.trim(),
        optionalText(input.sku),
        optionalText(input.barcode),
        input.categoryId ?? null,
        input.unitId,
        input.purchasePrice,
        input.sellingPrice,
        input.secondaryUnitId ?? null,
        input.conversionRate ?? null,
        secondaryPrice,
        input.trackInventory === false ? 0 : 1,
        input.reorderLevel ?? 0,
      ],
    );

    productId = result.lastInsertRowId;

    if (openingStock > 0) {
      await tx.runAsync(
        `
          INSERT INTO stock_movements (
            product_id,
            type,
            quantity,
            unit_cost,
            reason
          )
          VALUES (?, 'opening', ?, ?, ?)
        `,
        [productId, openingStock, input.purchasePrice, 'Opening stock'],
      );
    }
  });

  return productId;
}

export async function updateProduct(
  db: SQLiteDatabase,
  id: number,
  input: UpdateProductInput,
): Promise<void> {
  validateProduct(input);
  await validateUnitConfiguration(db, input);

  await db.withExclusiveTransactionAsync(async (tx) => {
    const existing = await tx.getFirstAsync<{ unit_id: number; secondary_unit_id: number | null; conversion_rate: number | null }>(
      `
        SELECT unit_id, secondary_unit_id, conversion_rate
        FROM products
        WHERE id = ? AND is_active = 1
      `,
      [id],
    );

    if (!existing) {
      throw new Error('Product not found.');
    }

    if (existing.unit_id !== input.unitId || existing.secondary_unit_id !== (input.secondaryUnitId ?? null) || existing.conversion_rate !== (input.conversionRate ?? null)) {
      const movement = await tx.getFirstAsync<{ id: number }>(
        `
          SELECT id
          FROM stock_movements
          WHERE product_id = ?
          LIMIT 1
        `,
        [id],
      );

      if (movement) {
        throw new Error(
          'The unit cannot be changed after stock movements exist.',
        );
      }

      const sale = await tx.getFirstAsync<{ id: number }>(
        'SELECT id FROM sale_items WHERE product_id = ? LIMIT 1',
        [id],
      );
      if (sale) throw new Error('The unit cannot be changed after sales exist.');
    }

    const current = await tx.getFirstAsync<{ track_inventory: 0 | 1 }>('SELECT track_inventory FROM products WHERE id = ?', [id]);
    if (current && current.track_inventory !== (input.trackInventory === false ? 0 : 1)) {
      const activity = await tx.getFirstAsync<{ id: number }>('SELECT id FROM stock_movements WHERE product_id = ? UNION ALL SELECT id FROM sale_items WHERE product_id = ? LIMIT 1', [id, id]);
      if (activity) throw new Error('Inventory tracking cannot be changed after transactions exist.');
    }

    const secondaryPrice = input.secondarySellingPrice ?? (input.conversionRate ? Math.round(input.sellingPrice * input.conversionRate) : null);
    await tx.runAsync(
      `
        UPDATE products
        SET
          name = ?,
          sku = ?,
          barcode = ?,
          category_id = ?,
          unit_id = ?,
          purchase_price = ?,
          selling_price = ?,
          secondary_unit_id = ?, conversion_rate = ?, secondary_selling_price = ?, track_inventory = ?,
          reorder_level = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      [
        input.name.trim(),
        optionalText(input.sku),
        optionalText(input.barcode),
        input.categoryId ?? null,
        input.unitId,
        input.purchasePrice,
        input.sellingPrice,
        input.secondaryUnitId ?? null, input.conversionRate ?? null, secondaryPrice,
        input.trackInventory === false ? 0 : 1,
        input.reorderLevel ?? 0,
        id,
      ],
    );
  });
}

export async function getProductById(
  db: SQLiteDatabase,
  id: number,
): Promise<Product | null> {
  return db.getFirstAsync<Product>(`${PRODUCT_SELECT} WHERE p.id = ?`, [id]);
}

export async function getProducts(
  db: SQLiteDatabase,
  filters: ProductFilters = {},
): Promise<Product[]> {
  const conditions = ['p.is_active = 1'];
  const params: (string | number)[] = [];

  if (filters.search?.trim()) {
    const search = `%${filters.search.trim()}%`;

    conditions.push(`
      (
        p.name LIKE ?
        OR p.sku LIKE ?
        OR p.barcode LIKE ?
      )
    `);

    params.push(search, search, search);
  }

  if (filters.categoryId !== undefined) {
    conditions.push('p.category_id = ?');
    params.push(filters.categoryId);
  }

  switch (filters.stock) {
    case 'in-stock':
      conditions.push(`p.track_inventory = 1 AND ${PRODUCT_STOCK} > 0`);
      break;

    case 'low-stock':
      conditions.push(`
        p.track_inventory = 1 AND ${PRODUCT_STOCK} <= p.reorder_level
        AND ${PRODUCT_STOCK} > 0
      `);
      break;

    case 'out-of-stock':
      conditions.push(`p.track_inventory = 1 AND ${PRODUCT_STOCK} = 0`);
      break;
  }

  const limit = filters.limit ?? 50;
  const offset = filters.offset ?? 0;

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    throw new Error('Invalid pagination parameters.');
  }

  return db.getAllAsync<Product>(
    `
      ${PRODUCT_SELECT}
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.name COLLATE NOCASE, p.id
      LIMIT ? OFFSET ?
    `,
    [...params, limit, offset],
  );
}

export async function getProductSummary(
  db: SQLiteDatabase,
): Promise<ProductSummary> {
  const result = await db.getFirstAsync<ProductSummary>(`
    SELECT
      COUNT(*) AS total_products,

      COALESCE(SUM(
        CASE
          WHEN p.track_inventory = 1 AND COALESCE(s.quantity, 0) > 0
            AND COALESCE(s.quantity, 0) <= p.reorder_level
          THEN 1 ELSE 0
        END
      ), 0) AS low_stock,

      COALESCE(SUM(
        CASE
          WHEN p.track_inventory = 1 AND COALESCE(s.quantity, 0) = 0
          THEN 1 ELSE 0
        END
      ), 0) AS out_of_stock

    FROM products p
    LEFT JOIN product_stock s ON s.product_id = p.id
    WHERE p.is_active = 1
  `);

  return (
    result ?? {
      total_products: 0,
      low_stock: 0,
      out_of_stock: 0,
    }
  );
}

export async function archiveProduct(
  db: SQLiteDatabase,
  id: number,
): Promise<void> {
  await db.withExclusiveTransactionAsync(async (tx) => {
    const product = await getProductById(tx, id);

    if (!product) {
      throw new Error('Product not found.');
    }

    if (product.stock_quantity !== 0) {
      throw new Error('Only products with zero stock can be archived.');
    }

    await tx.runAsync(
      `
        UPDATE products
        SET
          is_active = 0,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      [id],
    );
  });
}

export async function getCategories(db: SQLiteDatabase): Promise<Category[]> {
  return db.getAllAsync<Category>(`
    SELECT *
    FROM categories
    ORDER BY name COLLATE NOCASE
  `);
}

export async function createCategory(
  db: SQLiteDatabase,
  name: string,
): Promise<number> {
  if (!name.trim()) {
    throw new Error('Category name is required.');
  }

  const result = await db.runAsync('INSERT INTO categories (name) VALUES (?)', [
    name.trim(),
  ]);

  return result.lastInsertRowId;
}

export async function getUnits(db: SQLiteDatabase): Promise<Unit[]> {
  return db.getAllAsync<Unit>(`
    SELECT *
    FROM units
    ORDER BY name COLLATE NOCASE
  `);
}

export async function productHasTransactions(
  db: SQLiteDatabase,
  productId: number,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM stock_movements WHERE product_id = ?
     UNION ALL
     SELECT id FROM sale_items WHERE product_id = ?
     LIMIT 1`,
    [productId, productId],
  );
  return Boolean(row);
}

export async function createUnit(
  db: SQLiteDatabase,
  name: string,
  symbol: string,
): Promise<number> {
  if (!name.trim() || !symbol.trim()) {
    throw new Error('Unit name and symbol are required.');
  }

  const result = await db.runAsync(
    `
      INSERT INTO units (name, symbol)
      VALUES (?, ?)
    `,
    [name.trim(), symbol.trim()],
  );

  return result.lastInsertRowId;
}
