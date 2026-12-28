import "server-only";
import { Pool, types, type PoolClient } from "pg";
import { activeChain, isMainnet } from "@/lib/config";
import { SCHEMA, SCHEMA_VERSION } from "./schema";

// int8 as bigint: money never passes through a float.
types.setTypeParser(20, (v) => BigInt(v));

export type Db = PoolClient;
const g = globalThis as unknown as { __soreyaPool?: Pool; __soreyaSchema?: Promise<void> };

export const dbConfigured = () => !!process.env.DATABASE_URL;

function pool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  if (!g.__soreyaPool) {
    const url = process.env.DATABASE_URL.replace(/sslmode=(prefer|require|verify-ca)\b/, "sslmode=verify-full"); // what pg already does today; its next major version would check less
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    g.__soreyaPool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 8_000, query_timeout: 12_000, ssl: local ? undefined : { rejectUnauthorized: true } });
    g.__soreyaPool.on("error", () => {});
  }
  return g.__soreyaPool;
}

/**
 * Creates tables once per schema version. A cold start on a current database only reads one row, so it never
 * takes table locks that could collide with a deposit or a charge in flight.
 */
async function ensureSchema() {
  g.__soreyaSchema ??= (async () => {
    const c = await pool().connect();
    try {
      if ((await current(c)) && (await boundHere(c))) return;
      await c.query("begin");
      await c.query("select pg_advisory_xact_lock(774411)");
      if (!(await current(c))) await c.query(SCHEMA);
      await bindNetwork(c);
      await c.query("commit");
    } catch (e) {
      await c.query("rollback").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  })().catch((e) => {
    g.__soreyaSchema = undefined;
    throw e;
  });
  return g.__soreyaSchema;
}

export class DbNetworkError extends Error {}
async function boundHere(c: Db): Promise<boolean> {
  const r = (await c.query("select chain_id from db_network")).rows[0] as { chain_id: number } | undefined;
  if (r && r.chain_id !== activeChain.id) throw new DbNetworkError(`This database serves chain ${r.chain_id}; this site runs on ${activeChain.id} and needs its own database.`);
  return !!r;
}
/**
 * Records which network this database serves, once, and refuses any other afterwards. It binds only a database that
 * holds nothing from another chain (for mainnet, nothing at all), so an older network's records stay where they are,
 * untouched, and are never read as this network's. Inside the schema lock.
 */
async function bindNetwork(c: Db) {
  if (await boundHere(c)) return;
  const used = (await c.query("select exists(select 1 from accounts where $1 or chain_id <> $2) or exists(select 1 from deposits where $1 or chain_id <> $2) or exists(select 1 from idx_targets where $1 or chain_id <> $2) or ($1 and exists(select 1 from entries)) as used", [isMainnet, activeChain.id])).rows[0] as { used: boolean };
  if (used.used) throw new DbNetworkError(`${activeChain.name} needs a database of its own: this one already holds data from another network.`);
  await c.query("insert into db_network(chain_id) values ($1)", [activeChain.id]);
}

async function current(c: Db): Promise<boolean> {
  const t = (await c.query("select to_regclass('schema_version') is not null as ok")).rows[0] as { ok: boolean };
  if (!t.ok) return false;
  const v = (await c.query("select version from schema_version")).rows[0] as { version: number } | undefined;
  return !!v && v.version >= SCHEMA_VERSION;
}

export async function query<T = Record<string, unknown>>(sql: string, args: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  return (await pool().query(sql, args)).rows as T[];
}

/** One transaction. Any throw rolls everything back. */
export async function tx<T>(fn: (c: Db) => Promise<T>): Promise<T> {
  await ensureSchema();
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("set local statement_timeout = 10000"); // per transaction: connection poolers refuse it as a startup setting
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
