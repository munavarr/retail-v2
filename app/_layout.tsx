import { useReducedMotion } from '../src/hooks/useReducedMotion';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';

import { DATABASE_NAME, migrateDatabase } from '../src/database';

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <Stack
        screenOptions={{
          headerShown: false,
          animation: reducedMotion ? 'none' : 'default',
        }}
      />
    </SQLiteProvider>
  );
}
