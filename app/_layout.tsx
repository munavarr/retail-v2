import { colors as appColors } from '../src/features/dashboard/dashboard.styles';
import { Stack } from 'expo-router';
import { useReducedMotion } from '../src/hooks/useReducedMotion';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'react-native';
import { useColorScheme } from 'react-native';

import { DATABASE_NAME, migrateDatabase } from '../src/database';

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  const colorScheme = useColorScheme();
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
      <StatusBar
        barStyle={colorScheme === 'dark' ? 'light-content' : 'dark-content'}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: appColors.background },
          animation: reducedMotion ? 'none' : 'fade',
          animationDuration: 120,
        }}
      >
        <Stack.Screen
          name="products/create"
          options={{ animationDuration: reducedMotion ? 0 : 180 }}
        />
        <Stack.Screen
          name="products/add"
          options={{ animationDuration: reducedMotion ? 0 : 180 }}
        />
      </Stack>
    </SQLiteProvider>
  );
}
