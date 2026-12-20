import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

// Match Metro's extensionless TypeScript imports without a test dependency.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts')) {
      for (const suffix of ['.ts', '/index.ts']) {
        const url = new URL(specifier + suffix, context.parentURL);
        if (existsSync(url)) return nextResolve(url.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

export function createDatabase(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const statements = [];
  const db = {
    sqlite,
    statements,
    async execAsync(sql) {
      statements.push(sql);
      sqlite.exec(sql);
    },
    async getFirstAsync(sql, params = []) {
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    async getAllAsync(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },
    async runAsync(sql, params = []) {
      const result = sqlite.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    async withExclusiveTransactionAsync(callback) {
      sqlite.exec('BEGIN EXCLUSIVE');
      try {
        await callback(db);
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return db;
}

export async function snapshot(db) {
  const schema = await db.getAllAsync(
    "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const data = {};
  for (const { name } of schema.filter((row) => row.type === 'table')) {
    data[name] = await db.getAllAsync(`SELECT * FROM "${name}" ORDER BY rowid`);
  }
  return { schema, data };
}
