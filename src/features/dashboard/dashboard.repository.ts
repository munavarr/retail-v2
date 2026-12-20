import type { DashboardData, DateRange } from './dashboard.types';

export async function getDashboardData(
  _range: DateRange,
): Promise<DashboardData> {
  return {
    overview: {
      totalSales: 0,
      grossProfit: 0,
      expenses: 0,
      transactionCount: 0,
    },

    balances: {
      receivable: 0,
      payable: 0,
    },

    inventory: {
      lowStockCount: 0,
      outOfStockCount: 0,
    },

    recentTransactions: [],
  };
}
