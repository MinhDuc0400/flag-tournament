import { Pool, neonConfig } from '@neondatabase/serverless';
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

/**
 * Drizzle database; the same type serves Neon and PGlite (and transactions). This module is in the Vercel
 * bundle, so it must never import PGlite: createPgliteDb lives in ./pglite (tests and the local dev API).
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Pool over WebSocket: unlike neon-http it supports transactions. */
export function createNeonPool(url: string): Pool {
  if (typeof globalThis.WebSocket !== 'undefined') {
    neonConfig.webSocketConstructor ??=
      globalThis.WebSocket as unknown as typeof neonConfig.webSocketConstructor;
  }
  return new Pool({ connectionString: url });
}

export function createNeonDb(url: string): Db {
  return drizzleNeon(createNeonPool(url), { schema }) as unknown as Db;
}

/** Rows of an `execute()` result, for both drivers. */
export function rowsOf<T>(res: unknown): T[] {
  return (Array.isArray(res) ? res : (res as { rows: T[] }).rows) as T[];
}
