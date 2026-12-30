import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type Queryable = {
  query: <T>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

const cache = globalThis as unknown as {
  dbPool?: pg.Pool;
  dbLocal?: Promise<PGlite>;
};

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const client = await getClient();
  return (await client.query<T>(text, params)).rows;
}

export async function withTransaction<T>(fn: (q: typeof sql) => Promise<T>): Promise<T> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await cache.dbPool.connect();
    const q = (async <R>(text: string, params: unknown[] = []) =>
      (await client.query(text, params)).rows as R[]) as typeof sql;
    try {
      await client.query("begin");
      const result = await fn(q);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  const db = await startLocal();
  return db.transaction(async (tx) => {
    const q = (async <R>(text: string, params: unknown[] = []) =>
      (await tx.query<R>(text, params)).rows) as typeof sql;
    return fn(q);
  });
}

async function getClient(): Promise<Queryable> {
  if (databaseUrl !== "") {
    cache.dbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return cache.dbPool;
  }
  const building =
    process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  return startLocal();
}

async function startLocal(): Promise<PGlite> {
  cache.dbLocal ??= openLocal().catch((error: unknown) => {
    cache.dbLocal = undefined;
    throw error;
  });
  return cache.dbLocal;
}

async function openLocal(): Promise<PGlite> {
  const db = new PGlite(process.env.NODE_ENV === "production" ? undefined : ".pglite");
  try {
    await db.exec("create table if not exists schema_migrations (name text primary key)");
    const done = new Set(
      (await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name),
    );
    const files = (await readdir("migrations").catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files.filter((f) => !done.has(f))) {
      const migration = await readFile(`migrations/${file}`, "utf8");
      await db.transaction(async (tx) => {
        await tx.exec(migration);
        await tx.query("insert into schema_migrations (name) values ($1)", [file]);
      });
    }
    const { seedDemoLogins } = await import("../../scripts/seed-demo-logins.mjs");
    const { lockProductionDemo, productionLockEnabled } = await import("../../scripts/production-lock.mjs");
    const query = async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows;
    if (!productionLockEnabled()) {
      await seedDemoLogins(query, { printGenerated: process.env.NODE_ENV !== "production" });
    }
    await lockProductionDemo(query);
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}
