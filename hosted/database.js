import { createClient } from '@libsql/client/web';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { SignupSchema, LoginSchema } from '../shared/accounts.js';
const scrypt = promisify(crypto.scrypt);
export const fail = (status, message) => Object.assign(new Error(message), { status });
export const digest = value => crypto.createHash('sha256').update(value).digest('hex');
export const sessionAge = 12 * 60 * 60 * 1000;
const publicUser = row => ({ uid: row.id, name: row.name, email: row.email });
const tables = [
  `CREATE TABLE IF NOT EXISTS hosted_accounts (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS hosted_sessions (token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS hosted_session_expiry ON hosted_sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS hosted_records (kind TEXT NOT NULL, id TEXT NOT NULL, owner_id TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(kind, id))`,
  `CREATE INDEX IF NOT EXISTS hosted_record_owner ON hosted_records(owner_id, kind, created_at)`,
  `CREATE TABLE IF NOT EXISTS hosted_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
];
export class HostedDatabase {
  constructor(client) {
    this.client = client;
    this.ready = client.batch(tables, 'write');
  }
  async query(sql, args = []) { await this.ready; return this.client.execute({ sql, args }); }
  async signup(input) {
    const data = SignupSchema.parse(input);
    const salt = crypto.randomBytes(16).toString('base64');
    const hash = await scrypt(data.password, Buffer.from(salt, 'base64'), 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    const id = `usr_${crypto.randomUUID()}`;
    try { await this.query('INSERT INTO hosted_accounts VALUES (?, ?, ?, ?, ?)', [id, data.name, data.email, salt, hash.toString('base64')]); }
    catch (err) {
      if (String(err.code).includes('CONSTRAINT')) throw fail(409, 'An account with this email already exists. Log in instead.');
      throw err;
    }
    return { uid: id, name: data.name, email: data.email };
  }
  async login(input) {
    const data = LoginSchema.parse(input);
    const row = (await this.query('SELECT * FROM hosted_accounts WHERE email = ?', [data.email])).rows[0];
    const actual = await scrypt(data.password, row ? Buffer.from(row.salt, 'base64') : Buffer.alloc(16), 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
    if (!row || !crypto.timingSafeEqual(actual, Buffer.from(row.hash, 'base64'))) throw fail(401, 'Email or password is incorrect.');
    return publicUser(row);
  }
  async session(token) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token || '')) return null;
    const row = (await this.query('SELECT a.* FROM hosted_sessions s JOIN hosted_accounts a ON a.id = s.owner_id WHERE s.token_hash = ? AND s.expires_at > ?', [digest(token), Date.now()])).rows[0];
    return row ? publicUser(row) : null;
  }
  async newSession(user) {
    const token = crypto.randomBytes(32).toString('base64url');
    await this.query('DELETE FROM hosted_sessions WHERE expires_at <= ?', [Date.now()]);
    await this.query('INSERT INTO hosted_sessions VALUES (?, ?, ?)', [digest(token), user.uid, Date.now() + sessionAge]);
    return token;
  }
  async revokeAllSessions() { await this.query('DELETE FROM hosted_sessions'); }
  async revoke(token) { if (token) await this.query('DELETE FROM hosted_sessions WHERE token_hash = ?', [digest(token)]); }
  async limit(key, maximum = 20, interval = 15 * 60 * 1000) {
    const now = Date.now();
    const result = await this.query(`INSERT INTO hosted_limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN expires_at <= ? THEN 1 ELSE count + 1 END, expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END RETURNING count`, [digest(key), now + interval, now, now]);
    if (Number(result.rows[0].count) > maximum) throw fail(429, 'Rate limit reached. Please try again later.');
  }
  async nextScanNumber(owner) {
    const result = await this.query('INSERT INTO hosted_limits VALUES (?, 1, 0) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count', [digest(`scan-number:${owner}`)]);
    return Number(result.rows[0].count);
  }
  async withLease(key, action) {
    const leaseKey = digest(`lease:${key}`), now = Date.now(), until = now + 45000;
    const lease = await this.query('INSERT INTO hosted_limits VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET expires_at = excluded.expires_at WHERE expires_at <= ? RETURNING key', [leaseKey, until, now]);
    if (!lease.rows.length) throw fail(409, 'AI assistance is already running for this scan. Wait for it to finish.');
    try { return await action(); }
    finally { await this.query('DELETE FROM hosted_limits WHERE key = ? AND expires_at = ?', [leaseKey, until]); }
  }
  async get(kind, id, owner, { includeDeleted = false } = {}) {
    const row = (await this.query('SELECT payload FROM hosted_records WHERE kind = ? AND id = ? AND owner_id = ?', [kind, id, owner])).rows[0];
    if (!row) throw fail(404, 'Record not found.');
    const value = JSON.parse(row.payload);
    if (!includeDeleted && kind === 'scans' && value.deletedAt) throw fail(404, 'Record not found.');
    if (!includeDeleted && kind === 'results') await this.get('scans', id, owner);
    return value;
  }
  async list(kind, owner, { includeDeleted = false } = {}) {
    const rows = (await this.query(`SELECT payload FROM hosted_records WHERE kind = ? AND owner_id = ? ${kind === 'scans' && !includeDeleted ? "AND json_extract(payload, '$.deletedAt') IS NULL" : ''} ORDER BY created_at DESC LIMIT 100`, [kind, owner])).rows;
    return rows.map(r => JSON.parse(r.payload));
  }
  async put(kind, value, owner) {
    await this.query('INSERT INTO hosted_records VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind,id) DO UPDATE SET payload = excluded.payload WHERE hosted_records.owner_id = excluded.owner_id', [kind, value.id, owner, JSON.stringify(value), value.startedAt || value.createdAt || new Date().toISOString()]);
    return value;
  }
}
export function configuredDatabase(env = process.env) {
  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) throw fail(503, 'Hosted storage is not configured. Add TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel, then redeploy. See DEPLOYMENT.md.');
  return new HostedDatabase(createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN }));
}
