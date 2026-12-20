import type { SQLiteDatabase } from 'expo-sqlite';

import { getProducts } from '../products/products.repository';
import type { Product } from '../products/products.types';

export interface SaleProductPage {
  products: Product[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export async function searchSaleProducts(
  db: SQLiteDatabase,
  search: string,
  page = 0,
  pageSize = 20,
): Promise<SaleProductPage> {
  if (!Number.isSafeInteger(page) || page < 0) {
    throw new Error('Invalid page.');
  }

  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 200) {
    throw new Error('Invalid page size.');
  }

  const products = await getProducts(db, {
    search,
    stock: 'in-stock',
    limit: pageSize + 1,
    offset: page * pageSize,
  });

  return {
    products: products.slice(0, pageSize),
    page,
    pageSize,
    hasMore: products.length > pageSize,
  };
}
