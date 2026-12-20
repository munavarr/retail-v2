import type { DashboardPeriod, DateRange } from './dashboard.types';

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatCurrency(amount: number): string {
  return currencyFormatter.format(amount);
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function formatTransactionDate(value: string): string {
  return new Date(value).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getDateRange(period: DashboardPeriod): DateRange {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  switch (period) {
    case 'yesterday':
      start.setDate(start.getDate() - 1);
      end.setDate(end.getDate() - 1);
      break;

    case 'week': {
      const offset = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - offset);
      break;
    }

    case 'month':
      start.setDate(1);
      break;
  }

  return {
    start: start.toISOString(),
    end: end.toISOString(),
  };
}
