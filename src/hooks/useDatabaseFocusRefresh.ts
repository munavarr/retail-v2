import { useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getDatabaseRevision } from '../database/revision';

// Keep screen data and scroll position on unchanged focus/foreground events.
// A failed or interrupted load is never considered fresh.
export function useDatabaseFocusRefresh(
  db: SQLiteDatabase,
  load: () => Promise<boolean>,
  canReuse?: () => boolean,
) {
  const previous = useRef<{
    db: SQLiteDatabase;
    load: typeof load;
    revision: string;
  } | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      let checking = false;
      let pending = false;
      async function check() {
        if (checking) {
          pending = true;
          return;
        }
        checking = true;
        try {
          // If revision detection fails, fall back to loading; never serve an
          // indefinitely cached result because of a failed freshness check.
          const revision = await getDatabaseRevision(db).catch(() => null);
          if (!active) return;
          const last = previous.current;
          if (
            revision !== null &&
            last?.db === db &&
            last.load === load &&
            last.revision === revision &&
            (canReuse?.() ?? true)
          )
            return;
          previous.current = null;
          if ((await load()) && active && revision !== null) {
            previous.current = { db, load, revision };
          }
        } catch {
          previous.current = null;
        } finally {
          checking = false;
          if (active && pending) {
            pending = false;
            void check();
          }
        }
      }
      void check();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void check();
      });
      return () => {
        active = false;
        subscription.remove();
      };
    }, [canReuse, db, load]),
  );

  // Manual refresh always reaches the repository and invalidates old results.
  return useCallback(async () => {
    previous.current = null;
    const revision = await getDatabaseRevision(db).catch(() => null);
    const loaded = await load();
    if (loaded && revision !== null) {
      previous.current = { db, load, revision };
    }
    return loaded;
  }, [db, load]);
}
