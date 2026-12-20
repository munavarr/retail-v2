import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

import { getDashboardData } from './dashboard.repository';
import { getDateRange } from './dashboard.utils';

import type { DashboardData, DashboardPeriod } from './dashboard.types';

export function useDashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>('today');

  const [data, setData] = useState<DashboardData | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestId = useRef(0);

  const load = useCallback(
    async (refresh = false) => {
      const currentRequest = ++requestId.current;

      setIsLoading(!refresh);
      setIsRefreshing(refresh);
      setError(null);

      try {
        const range = getDateRange(period);
        const result = await getDashboardData(range);

        if (currentRequest === requestId.current) {
          setData(result);
        }
      } catch {
        if (currentRequest === requestId.current) {
          setError('Unable to load dashboard data.');
        }
      } finally {
        if (currentRequest === requestId.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [period],
  );

  useFocusEffect(
    useCallback(() => {
      void load();

      return () => {
        requestId.current += 1;
      };
    }, [load]),
  );

  const refresh = useCallback(() => {
    void load(true);
  }, [load]);

  const retry = useCallback(() => {
    void load();
  }, [load]);

  return {
    data,
    period,
    setPeriod,
    isLoading,
    isRefreshing,
    error,
    refresh,
    retry,
  };
}
