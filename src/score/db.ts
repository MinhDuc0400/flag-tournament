/** What this device keeps of the matches it scores, and the rules shared by the store and the sync loop. */
import Dexie, { type Table } from 'dexie';
import { nanoid } from 'nanoid';
import { ApiError, NetworkError, type ScoreApi } from '@/api/client';
import type { ApiErrorCode, PushBody, ScoreContext, ScoreSnapshot } from '@/api/contract';
import { activePlays, byOrd } from '@/domain/play';
import { readFlags } from '@/domain/statLevels';
import type { ClockState, ID, LiveState, MatchStatus, PlayRow, Side } from '@/domain/types';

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
  /** The organizer's typed result; it replaces the score from the plays. */
  manual: Record<Side, number> | null;
  /** Goes up on every change of `live` or `status`. */
  rev: number;
  sentRev: number;
  mode: 'write' | 'taken' | 'closed';
  pending: PendingPush | null;
  /** The `seq` of the last push built here. */
  seq: number;
  /** This device lost the right to write but has not yet seen what the server holds. */
  unsettled: boolean;
  /** Why the server last refused what was sent, for the UI. */
  problem: ApiErrorCode | 'unknown' | null;
}

export interface LocalPlay extends PlayRow {
  token: string;
  rev: number;
  sentRev: number;
  /** On a 'period' play, never sent: the clock as it stood before it. */
  clockBefore?: ClockState;
}

/** A set-aside version of a play; one play may have several. */
export interface Orphan extends LocalPlay {
  key?: number;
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
  orphans!: Table<Orphan, number>;
  leases!: Table<Lease, string>;

  constructor() {
    super('flagt');
    this.version(1).stores({
      matches: 'token',
      plays: '[token+id], token',
      orphans: '++key, token, [token+id]',
      leases: 'token',
    });
  }
}

/** Rows stored before `incomplete` had its own flag or `manual` was kept. `pending` stays as it is: it is resent verbatim. */
function upgraded(match: LocalMatch | undefined): LocalMatch | undefined {
  // `get` of a row that is not there runs the hook too.
  if (!match) return match;
  const { ctx, live } = match;
  return {
    ...match,
    manual: match.manual ?? null,
    ctx: { ...ctx, defaults: { ...ctx.defaults, stats: readFlags(ctx.defaults.stats) } },
    live: live && { ...live, stats: readFlags(live.stats) },
  };
}

export const db = new ScoreDb();
db.matches.hook('reading', upgraded);

export const isUnsent = (row: { rev: number; sentRev: number }): boolean => row.rev > row.sentRev;

export async function rowsOf<T extends LocalPlay, K>(table: Table<T, K>, token: string): Promise<T[]> {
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

const sameRow = (a: PlayRow, b: PlayRow): boolean => sameJson(toRow(a), toRow(b));

async function setAside(row: LocalPlay): Promise<void> {
  const versions = await db.orphans.where('[token+id]').equals([row.token, row.id]).toArray();
  if (!versions.some((version) => sameRow(version, row))) await db.orphans.add({ ...row });
}

/**
 * Stops this device writing the match and puts aside, in `orphans`, what the server does not have. Call
 * inside a transaction over matches, plays and orphans. `server` is null only when there is no copy to be had
 * (the link was replaced); when the server merely cannot be reached, wait and settle later.
 */
export async function surrender(
  match: LocalMatch,
  server: ScoreSnapshot | null,
  mode: 'taken' | 'closed',
  { move = false } = {},
): Promise<LocalMatch> {
  const { token } = match;
  const rows = await rowsOf(db.plays, token);
  const held = new Map((server?.plays ?? []).map((row) => [row.id, row]));
  // A confirmed result that the server has too: there is nothing left to hand over.
  const done =
    match.status === 'final' &&
    server?.status === 'final' &&
    sameJson(activePlays(rows), activePlays(server.plays));
  for (const row of rows.filter(isUnsent)) {
    const there = held.get(row.id);
    if (done || (there && sameRow(there, row))) {
      await db.plays.put({ ...row, sentRev: row.rev });
      continue;
    }
    // Undone before it ever arrived: nothing to enter again.
    if (server && !there && row.deleted) continue;
    await setAside(row);
    if (move) await db.plays.delete([token, row.id]);
  }
  // Set aside earlier and on the server after all: not something to enter again.
  for (const orphan of await rowsOf(db.orphans, token)) {
    const there = held.get(orphan.id);
    if (done || (there && sameRow(there, orphan))) await db.orphans.delete(orphan.key!);
  }
  const next: LocalMatch = {
    ...match,
    mode,
    pending: null,
    unsettled: false,
    sentRev: done ? match.rev : match.sentRev,
  };
  await db.matches.put(next);
  return next;
}

/** Takes the server's plays, status and clock in place of everything stored here (orphans stay). */
export async function adopt(match: LocalMatch, snap: ScoreSnapshot): Promise<void> {
  const { token } = match;
  await db.plays.where('token').equals(token).delete();
  await db.plays.bulkPut(snap.plays.map((row) => ({ ...toRow(row), token, rev: 0, sentRev: 0 })));
  const { ctx, status, live } = snap;
  const { rev } = match;
  await db.matches.put({
    ...match,
    ctx,
    status,
    live,
    // An older server does not send it.
    manual: snap.manual ?? null,
    sentRev: rev,
    pending: null,
    unsettled: false,
    problem: null,
  });
}

/** What the server holds: a copy, `snap: null` if the link is gone for good, or null if it cannot say now. */
export async function serverCopy(
  api: ScoreApi,
  token: string,
  writerId: ID,
): Promise<{ snap: ScoreSnapshot | null } | null> {
  try {
    return { snap: await api.peek(token, writerId) };
  } catch (err) {
    if (err instanceof ApiError && err.status === 404 && err.code === 'not-found') return { snap: null };
    if (err instanceof ApiError || err instanceof NetworkError) return null;
    throw err;
  }
}

/**
 * Hands over after a refused claim. A closed match then shows the server's result. A device that was not
 * writing already takes the server's copy too: a typed result since cleared would otherwise stay on screen
 * once another device holds the match.
 */
export async function settleLoss(
  match: LocalMatch,
  snap: ScoreSnapshot | null,
  mode: 'taken' | 'closed',
): Promise<void> {
  const stored = await surrender(match, snap, mode, { move: mode === 'taken' });
  if (snap && (mode === 'closed' || match.mode !== 'write')) await adopt(stored, snap);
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
