import type { SQLiteDatabase } from 'expo-sqlite';

// data_version sees commits on other connections (including exclusive
// transactions); total_changes sees writes made on this connection.
export async function getDatabaseRevision(db: SQLiteDatabase): Promise<string> {
  const row = await db.getFirstAsync<{ changes: number; data_version: number }>(
    'SELECT total_changes() AS changes, data_version FROM pragma_data_version',
  );
  if (!row) throw new Error('Unable to read database revision.');
  return `${row.changes}:${row.data_version}`;
}
