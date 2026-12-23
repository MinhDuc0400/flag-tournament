/** What this device keeps of the matches it scores, and the rules shared by the store and the sync loop. */
import Dexie, { type Table } from 'dexie';
import { nanoid } from 'nanoid';
import type { ApiErrorCode, PushBody, ScoreContext, ScoreSnapshot } from '@/api/contract';
import { activePlays } from '@/domain/play';
import type { ID, LiveState, MatchStatus, PlayRow } from '@/domain/types';

/** A push that has had no clear answer. It is resent exactly as it is until it gets one. */
export interface PendingPush {
  pushId: ID;
  body: PushBody;
  /** The revisions the body carries; they become `sentRev` when it is accepted. */
  matchRev: number;
  playRevs: Record<ID, number>;
}

export interface LocalMatch {
  token: string;
  writerId: ID;
  ctx: ScoreContext;
  status: MatchStatus;
  live: LiveState | null;
  /** Goes up on every change of `live` or `status`. */
  rev: number;
  sentRev: number;
  mode: 'write' | 'taken' | 'closed';
  pending: PendingPush | null;
  /** Why the server last refused what was sent, for the UI. */
  problem: ApiErrorCode | 'unknown' | null;
}

export interface LocalPlay extends PlayRow {
  token: string;
  rev: number;
  sentRev: number;
}

interface Lease {
  token: string;
  owner: string;
  until: number;
}

export class ScoreDb extends Dexie {
  matches!: Table<LocalMatch, string>;
  plays!: Table<LocalPlay, [string, string]>;
  /** Plays that could not be sent because this device lost the right to write. */
  orphans!: Table<LocalPlay, [string, string]>;
  leases!: Table<Lease, string>;

  constructor() {
    super('flagt');
    this.version(1).stores({
      matches: 'token',
      plays: '[token+id], token',
      orphans: '[token+id], token',
      leases: 'token',
    });
  }
}

export const db = new ScoreDb();

export const isUnsent = (row: { rev: number; sentRev: number }): boolean => row.rev > row.sentRev;

export const byOrd = (a: PlayRow, b: PlayRow): number =>
  a.ord - b.ord || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export async function rowsOf(table: Table<LocalPlay, [string, string]>, token: string): Promise<LocalPlay[]> {
  return (await table.where('token').equals(token).toArray()).sort(byOrd);
}

export const toRow = ({ id, ord, deleted, data }: PlayRow): PlayRow => ({ id, ord, deleted, data });

/** Equality of JSON values whatever their key order (Postgres reorders keys). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((k) => sameJson(left[k], right[k]));
}

/**
 * Stops this device writing the match and puts aside, in `orphans`, what the server does not have. Call
 * inside a transaction over matches, plays and orphans. `server` is null when it could not be asked.
 */
export async function surrender(
  match: LocalMatch,
  server: ScoreSnapshot | null,
  mode: 'taken' | 'closed',
  { move = false } = {},
): Promise<LocalMatch> {
  const rows = await rowsOf(db.plays, match.token);
  const held = new Map((server?.plays ?? []).map((row) => [row.id, row]));
  // A confirmed result that the server has too: there is nothing left to hand over.
  const done =
    match.status === 'final' &&
    server?.status === 'final' &&
    sameJson(activePlays(rows), activePlays(server.plays));
  for (const row of rows.filter(isUnsent)) {
    const there = held.get(row.id);
    if (done || (there && sameJson(toRow(there), toRow(row)))) {
      await db.plays.put({ ...row, sentRev: row.rev });
      continue;
    }
    // Undone before it ever arrived: nothing to enter again.
    if (server && !there && row.deleted) continue;
    await db.orphans.put(row);
    if (move) await db.plays.delete([row.token, row.id]);
  }
  const next: LocalMatch = {
    ...match,
    mode,
    pending: null,
    sentRev: done ? match.rev : match.sentRev,
  };
  await db.matches.put(next);
  return next;
}

const LEASE_MS = 5000;
const RENEW_MS = 1000;

/** Web Locks for browsers without them: a short lease in IndexedDB, which a closed tab lets expire. */
async function withLease<T>(token: string, run: () => Promise<T>): Promise<T> {
  const owner = nanoid();
  const take = () =>
    db.transaction('rw', db.leases, async () => {
      const held = await db.leases.get(token);
      if (held && held.owner !== owner && held.until > Date.now()) return false;
      await db.leases.put({ token, owner, until: Date.now() + LEASE_MS });
      return true;
    });
  while (!(await take())) await new Promise((resolve) => setTimeout(resolve, 100));
  const renew = setInterval(() => {
    take().catch((err: unknown) => console.error('could not renew the send lease', err));
  }, RENEW_MS);
  try {
    return await run();
  } finally {
    clearInterval(renew);
    await db.transaction('rw', db.leases, async () => {
      if ((await db.leases.get(token))?.owner === owner) await db.leases.delete(token);
    });
  }
}

/**
 * One exchange with the server per match at a time, across tabs. Without this a slower tab could deliver an
 * older body after a newer one.
 */
export function withSendLock<T>(token: string, run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : (navigator.locks as LockManager | undefined);
  if (!locks) return withLease(token, run);
  return locks.request(`flagt.send.${token}`, run) as Promise<T>;
}
