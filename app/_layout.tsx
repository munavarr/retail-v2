import { colors as appColors } from '../src/features/dashboard/dashboard.styles';
import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';

import { DATABASE_NAME, migrateDatabase } from '../src/database';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: appColors.background },
          animation: 'none',
        }}
      />
    </SQLiteProvider>
  );
}
