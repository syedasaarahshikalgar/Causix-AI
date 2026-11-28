// Development/test adapter only. Vercel uses remote libSQL, never an ephemeral file.
import { DatabaseSync } from 'node:sqlite';
export function localSqlClient(file = ':memory:') {
  const db = new DatabaseSync(file);
  return {
    async batch(statements) {
      db.exec('BEGIN');
      try { for (const sql of statements) db.exec(sql); db.exec('COMMIT'); }
      catch (err) { db.exec('ROLLBACK'); throw err; }
    },
    async execute({ sql, args = [] }) {
      const statement = db.prepare(sql);
      return statement.columns().length ? { rows: statement.all(...args) } : { rows: [], ...statement.run(...args) };
    },
    close() { db.close(); },
  };
}
