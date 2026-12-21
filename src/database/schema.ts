export const DATABASE_NAME = 'retail.db';

export const DATABASE_VERSION = 15;

export const SCHEMA_V1 = `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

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
    name TEXT NOT NULL,
    sku TEXT UNIQUE,
    barcode TEXT UNIQUE,
    category_id INTEGER REFERENCES categories(id),
    unit_id INTEGER NOT NULL REFERENCES units(id),
    purchase_price INTEGER NOT NULL DEFAULT 0
      CHECK (purchase_price >= 0),
    selling_price INTEGER NOT NULL DEFAULT 0
      CHECK (selling_price >= 0),
    reorder_level REAL NOT NULL DEFAULT 0
      CHECK (reorder_level >= 0),
    is_active INTEGER NOT NULL DEFAULT 1
      CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    address TEXT,
    gstin TEXT,
    notes TEXT,
    is_active INTEGER NOT NULL DEFAULT 1
      CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    address TEXT,
    gstin TEXT,
    notes TEXT,
    is_active INTEGER NOT NULL DEFAULT 1
      CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_id INTEGER REFERENCES customers(id),
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    discount INTEGER NOT NULL DEFAULT 0
      CHECK (discount >= 0),
    tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total INTEGER NOT NULL CHECK (total >= 0),
    status TEXT NOT NULL DEFAULT 'completed'
      CHECK (status IN ('completed', 'cancelled')),
    notes TEXT,
    sale_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (discount <= subtotal),
    CHECK (total = subtotal - discount + tax)
  );

  CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    unit_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    discount INTEGER NOT NULL DEFAULT 0
      CHECK (discount >= 0),
    tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total INTEGER NOT NULL CHECK (total >= 0)
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_number TEXT NOT NULL UNIQUE,
    supplier_invoice_number TEXT,
    supplier_id INTEGER REFERENCES suppliers(id),
    subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
    discount INTEGER NOT NULL DEFAULT 0
      CHECK (discount >= 0),
    tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total INTEGER NOT NULL CHECK (total >= 0),
    status TEXT NOT NULL DEFAULT 'completed'
      CHECK (status IN ('completed', 'cancelled')),
    notes TEXT,
    purchase_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (discount <= subtotal),
    CHECK (total = subtotal - discount + tax)
  );

  CREATE TABLE IF NOT EXISTS purchase_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    unit_name TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    discount INTEGER NOT NULL DEFAULT 0
      CHECK (discount >= 0),
    tax INTEGER NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total INTEGER NOT NULL CHECK (total >= 0)
  );

  CREATE TABLE IF NOT EXISTS sale_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL
      CHECK (payment_method IN (
        'cash', 'upi', 'card', 'bank_transfer', 'other'
      )),
    reference_number TEXT,
    notes TEXT,
    payment_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS purchase_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    purchase_id INTEGER NOT NULL REFERENCES purchases(id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    payment_method TEXT NOT NULL
      CHECK (payment_method IN (
        'cash', 'upi', 'card', 'bank_transfer', 'other'
      )),
    reference_number TEXT,
    notes TEXT,
    payment_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id),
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
    unit_cost INTEGER CHECK (unit_cost IS NULL OR unit_cost >= 0),
    reason TEXT,
    notes TEXT,
    reference_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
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

  CREATE TABLE IF NOT EXISTS expense_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL
      REFERENCES expense_categories(id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    description TEXT,
    payment_method TEXT NOT NULL DEFAULT 'cash'
      CHECK (payment_method IN (
        'cash', 'upi', 'card', 'bank_transfer', 'other'
      )),
    expense_date TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_products_name
    ON products(name COLLATE NOCASE);

  CREATE INDEX IF NOT EXISTS idx_products_category
    ON products(category_id);

  CREATE INDEX IF NOT EXISTS idx_products_unit
    ON products(unit_id);

  CREATE INDEX idx_customers_name
    ON customers(name COLLATE NOCASE);

  CREATE INDEX idx_customers_active_name
    ON customers(is_active, name COLLATE NOCASE, id);

  CREATE INDEX idx_suppliers_name
    ON suppliers(name COLLATE NOCASE);

  CREATE INDEX idx_sales_date
    ON sales(sale_date);

  CREATE INDEX idx_sales_customer
    ON sales(customer_id);

  CREATE INDEX idx_sale_payments_method_sale
    ON sale_payments(payment_method, sale_id);

  CREATE INDEX idx_sale_items_sale
    ON sale_items(sale_id);

  CREATE INDEX idx_sale_items_product
    ON sale_items(product_id);

  CREATE INDEX idx_purchases_date
    ON purchases(purchase_date);

  CREATE INDEX idx_purchases_supplier
    ON purchases(supplier_id);

  CREATE INDEX idx_purchase_items_purchase
    ON purchase_items(purchase_id);

  CREATE INDEX idx_purchase_items_product
    ON purchase_items(product_id);

  CREATE INDEX idx_sale_payments_sale
    ON sale_payments(sale_id);

  CREATE INDEX idx_purchase_payments_purchase
    ON purchase_payments(purchase_id);

  CREATE INDEX IF NOT EXISTS idx_stock_movements_product
    ON stock_movements(product_id, created_at);

  CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_opening
    ON stock_movements(product_id)
    WHERE type = 'opening';

  CREATE VIEW IF NOT EXISTS product_stock AS
  SELECT
    product_id,
    SUM(quantity) AS quantity
  FROM stock_movements
  GROUP BY product_id;

  CREATE INDEX idx_expenses_date
    ON expenses(expense_date);

  CREATE INDEX idx_expenses_category
    ON expenses(category_id);

  INSERT OR IGNORE INTO units (name, symbol) VALUES
    ('Piece', 'pcs'),
    ('Kilogram', 'kg'),
    ('Gram', 'g'),
    ('Litre', 'L'),
    ('Millilitre', 'mL'),
    ('Metre', 'm'),
    ('Centimetre', 'cm'),
    ('Foot', 'ft'),
    ('Bag', 'bag'),
    ('Box', 'box'),
    ('Pack', 'pack'),
    ('Roll', 'roll'),
    ('Pair', 'pair'),
    ('Dozen', 'doz');

  INSERT OR IGNORE INTO expense_categories (name) VALUES
    ('Rent'),
    ('Electricity'),
    ('Salary'),
    ('Transport'),
    ('Maintenance'),
    ('Other');

  INSERT OR IGNORE INTO settings (key, value) VALUES
    ('shop_name', ''),
    ('shop_phone', ''),
    ('shop_address', ''),
    ('currency', 'INR'),
    ('invoice_prefix', 'INV'),
    ('purchase_prefix', 'PUR');
`;
