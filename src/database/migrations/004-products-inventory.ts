import type { SQLiteDatabase } from 'expo-sqlite';

export async function migrateProductsInventory(
  db: SQLiteDatabase,
): Promise<void> {
  await db.execAsync(`
    DROP VIEW IF EXISTS product_stock;

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      symbol TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      name TEXT NOT NULL
        CHECK (length(trim(name)) > 0),

      sku TEXT COLLATE NOCASE UNIQUE,
      barcode TEXT UNIQUE,

      category_id INTEGER,
      unit_id INTEGER NOT NULL,

      purchase_price INTEGER NOT NULL DEFAULT 0
        CHECK (purchase_price >= 0),

      selling_price INTEGER NOT NULL
        CHECK (selling_price >= 0),

      reorder_level REAL NOT NULL DEFAULT 0
        CHECK (reorder_level >= 0),

      is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON DELETE RESTRICT,

      FOREIGN KEY (unit_id)
        REFERENCES units(id)
        ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,

      product_id INTEGER NOT NULL,

      type TEXT NOT NULL CHECK (
        type IN (
          'opening',
          'purchase',
          'sale',
          'sale_return',
          'purchase_return',
          'adjustment'
        )
      ),

      quantity REAL NOT NULL
        CHECK (quantity != 0),

      unit_cost INTEGER
        CHECK (unit_cost IS NULL OR unit_cost >= 0),

      reason TEXT,
      notes TEXT,
      reference_id TEXT,

      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (product_id)
        REFERENCES products(id)
        ON DELETE RESTRICT,

      CHECK (
        (type IN ('opening', 'purchase', 'sale_return')
          AND quantity > 0)
        OR
        (type IN ('sale', 'purchase_return')
          AND quantity < 0)
        OR
        (type = 'adjustment'
          AND reason IS NOT NULL
          AND length(trim(reason)) > 0)
      )
    );

    CREATE INDEX IF NOT EXISTS idx_products_name
      ON products(name COLLATE NOCASE);

    CREATE INDEX IF NOT EXISTS idx_products_category
      ON products(category_id);

    CREATE INDEX IF NOT EXISTS idx_products_unit
      ON products(unit_id);

    CREATE INDEX IF NOT EXISTS idx_stock_movements_product
      ON stock_movements(product_id, created_at DESC);

    CREATE TRIGGER IF NOT EXISTS prevent_negative_stock
    BEFORE INSERT ON stock_movements
    WHEN (
      COALESCE(
        (
          SELECT SUM(quantity)
          FROM stock_movements
          WHERE product_id = NEW.product_id
        ),
        0
      ) + NEW.quantity
    ) < 0
    BEGIN
      SELECT RAISE(ABORT, 'Insufficient stock');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_stock_movement_update
    BEFORE UPDATE ON stock_movements
    BEGIN
      SELECT RAISE(ABORT, 'Stock movements cannot be modified');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_stock_movement_delete
    BEFORE DELETE ON stock_movements
    BEGIN
      SELECT RAISE(ABORT, 'Stock movements cannot be deleted');
    END;
  `);

  const unitColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(units)',
  );

  if (!unitColumns.some((column) => column.name === 'created_at')) {
    await db.execAsync(`
      ALTER TABLE units
      ADD COLUMN created_at TEXT;
    `);

    await db.execAsync(`
      UPDATE units
      SET created_at = CURRENT_TIMESTAMP
      WHERE created_at IS NULL;
    `);
  }

  const productColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(products)',
  );

  if (!productColumns.some((column) => column.name === 'reorder_level')) {
    await db.execAsync(`
      ALTER TABLE products
      ADD COLUMN reorder_level REAL NOT NULL DEFAULT 0
      CHECK (reorder_level >= 0);
    `);

    if (
      productColumns.some((column) => column.name === 'low_stock_threshold')
    ) {
      await db.execAsync(`
        UPDATE products
        SET reorder_level = low_stock_threshold
        WHERE low_stock_threshold IS NOT NULL;
      `);
    }
  }

  const movementColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(stock_movements)',
  );
  const requiredMovementColumns = [
    'id',
    'product_id',
    'type',
    'quantity',
    'unit_cost',
    'reason',
    'notes',
    'reference_id',
    'created_at',
  ];
  const hasCanonicalMovementColumns = requiredMovementColumns.every((name) =>
    movementColumns.some((column) => column.name === name),
  );

  if (!hasCanonicalMovementColumns) {
    const saleItemId = movementColumns.some(
      (column) => column.name === 'sale_item_id',
    )
      ? 'sale_item_id'
      : 'NULL';
    const purchaseItemId = movementColumns.some(
      (column) => column.name === 'purchase_item_id',
    )
      ? 'purchase_item_id'
      : 'NULL';
    const unitCost = movementColumns.some(
      (column) => column.name === 'unit_cost',
    )
      ? 'unit_cost'
      : 'NULL';
    const reason = movementColumns.some((column) => column.name === 'reason')
      ? 'reason'
      : "CASE WHEN type = 'adjustment' THEN COALESCE(notes, 'Adjustment') ELSE NULL END";
    const notes = movementColumns.some((column) => column.name === 'notes')
      ? 'notes'
      : 'NULL';
    const referenceId = movementColumns.some(
      (column) => column.name === 'reference_id',
    )
      ? 'reference_id'
      : 'NULL';

    await db.execAsync(`
      DROP TRIGGER IF EXISTS prevent_negative_stock;
      DROP TRIGGER IF EXISTS prevent_stock_movement_update;
      DROP TRIGGER IF EXISTS prevent_stock_movement_delete;
      DROP TABLE IF EXISTS stock_movements_v2;

      CREATE TABLE stock_movements_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL,
        sale_item_id INTEGER REFERENCES sale_items(id),
        purchase_item_id INTEGER REFERENCES purchase_items(id),
        type TEXT NOT NULL CHECK (type IN (
          'opening',
          'purchase',
          'sale',
          'sale_return',
          'purchase_return',
          'adjustment'
        )),
        quantity REAL NOT NULL CHECK (quantity != 0),
        unit_cost INTEGER CHECK (
          unit_cost IS NULL OR unit_cost >= 0
        ),
        reason TEXT,
        notes TEXT,
        reference_id TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (product_id)
          REFERENCES products(id)
          ON DELETE RESTRICT,
        CHECK (
          sale_item_id IS NULL OR purchase_item_id IS NULL
        ),
        CHECK (
          (type IN ('opening', 'purchase', 'sale_return')
            AND quantity > 0)
          OR
          (type IN ('sale', 'purchase_return')
            AND quantity < 0)
          OR
          (type = 'adjustment'
            AND reason IS NOT NULL
            AND length(trim(reason)) > 0)
        )
      );

      INSERT INTO stock_movements_v2 (
        id,
        product_id,
        sale_item_id,
        purchase_item_id,
        type,
        quantity,
        unit_cost,
        reason,
        notes,
        reference_id,
        created_at
      )
      SELECT
        id,
        product_id,
        ${saleItemId},
        ${purchaseItemId},
        CASE type
          WHEN 'opening' THEN 'opening'
          WHEN 'purchase' THEN 'purchase'
          WHEN 'sale' THEN 'sale'
          WHEN 'sale_reversal' THEN 'sale_return'
          WHEN 'sale_return' THEN 'sale_return'
          WHEN 'purchase_reversal' THEN 'purchase_return'
          WHEN 'purchase_return' THEN 'purchase_return'
          WHEN 'adjustment' THEN 'adjustment'
          ELSE 'adjustment'
        END,
        CASE type
          WHEN 'opening' THEN ABS(quantity)
          WHEN 'purchase' THEN ABS(quantity)
          WHEN 'sale' THEN
            CASE WHEN quantity > 0 THEN -quantity ELSE quantity END
          WHEN 'sale_reversal' THEN ABS(quantity)
          WHEN 'sale_return' THEN ABS(quantity)
          WHEN 'purchase_reversal' THEN
            CASE WHEN quantity > 0 THEN -quantity ELSE quantity END
          WHEN 'purchase_return' THEN
            CASE WHEN quantity > 0 THEN -quantity ELSE quantity END
          WHEN 'adjustment' THEN quantity
          ELSE quantity
        END,
        ${unitCost},
        ${reason},
        ${notes},
        ${referenceId},
        created_at
      FROM stock_movements;

      DROP TABLE stock_movements;
      ALTER TABLE stock_movements_v2
        RENAME TO stock_movements;

      CREATE INDEX IF NOT EXISTS idx_stock_movements_product
        ON stock_movements(product_id, created_at DESC);

      DROP TRIGGER IF EXISTS prevent_negative_stock;
      DROP TRIGGER IF EXISTS prevent_stock_movement_update;
      DROP TRIGGER IF EXISTS prevent_stock_movement_delete;
    `);
  }

  await db.execAsync(`
    CREATE VIEW IF NOT EXISTS product_stock AS
    SELECT
      product_id,
      SUM(quantity) AS quantity
    FROM stock_movements
    GROUP BY product_id;

    CREATE TRIGGER IF NOT EXISTS prevent_negative_stock
    BEFORE INSERT ON stock_movements
    WHEN (
      COALESCE(
        (
          SELECT SUM(quantity)
          FROM stock_movements
          WHERE product_id = NEW.product_id
        ),
        0
      ) + NEW.quantity
    ) < 0
    BEGIN
      SELECT RAISE(ABORT, 'Insufficient stock');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_stock_movement_update
    BEFORE UPDATE ON stock_movements
    BEGIN
      SELECT RAISE(ABORT, 'Stock movements cannot be modified');
    END;

    CREATE TRIGGER IF NOT EXISTS prevent_stock_movement_delete
    BEFORE DELETE ON stock_movements
    BEGIN
      SELECT RAISE(ABORT, 'Stock movements cannot be deleted');
    END;
  `);
}
