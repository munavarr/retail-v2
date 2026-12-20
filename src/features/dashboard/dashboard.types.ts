export type DashboardPeriod = 'today' | 'yesterday' | 'week' | 'month';

export interface DateRange {
  start: string;
  end: string;
}

export interface BusinessOverview {
  totalSales: number;
  grossProfit: number;
  expenses: number;
  transactionCount: number;
}

export interface OutstandingBalances {
  receivable: number;
  payable: number;
}

export interface InventoryAlerts {
  lowStockCount: number;
  outOfStockCount: number;
}

export interface DashboardTransaction {
  id: string;
  reference: string;
  type: 'sale' | 'purchase' | 'expense';
  amount: number;
  createdAt: string;
}

export interface DashboardData {
  overview: BusinessOverview;
  balances: OutstandingBalances;
  inventory: InventoryAlerts;
  recentTransactions: DashboardTransaction[];
}
