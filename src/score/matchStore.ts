/** Device-first store of the match being scored: every change is saved here before anything is sent. */
import { useLiveQuery } from 'dexie-react-hooks';
import { nanoid } from 'nanoid';
import { ApiError, NetworkError, type ScoreApi } from '@/api/client';
import type { ScoreSnapshot } from '@/api/contract';
import { autoStops, isOvertime, newPeriod, pause, remaining, start } from '@/domain/clock';
import { activePlays, canConfirm, currentPeriod, ordBetween } from '@/domain/play';
import type { ClockState, ID, LiveState, Play } from '@/domain/types';
import { db, isUnsent, rowsOf, sameJson, surrender, toRow, withSendLock } from './db';
import type { LocalMatch, LocalPlay } from './db';

export type { LocalMatch, LocalPlay } from './db';

const WRITER_KEY = 'flagt.writer';

function browserWriterId(): ID {
  const stored = localStorage.getItem(WRITER_KEY);
  if (stored) return stored;
  const id = nanoid();
  localStorage.setItem(WRITER_KEY, id);
  return id;
}

export type OpenResult = 'write' | 'taken' | 'closed' | 'offline-new' | 'not-found';

const TABLES = () => [db.matches, db.plays, db.orphans];

function freshMatch(token: string, writerId: ID, snap: ScoreSnapshot, mode: LocalMatch['mode']): LocalMatch {
  const { ctx, status, live } = snap;
  return { token, writerId, ctx, status, live, rev: 0, sentRev: 0, mode, pending: null, problem: null };
}

/** Takes the server's plays, status and clock in place of everything stored here (orphans stay). */
async function adopt(match: LocalMatch, snap: ScoreSnapshot): Promise<void> {
  const { token } = match;
  await db.plays.where('token').equals(token).delete();
  await db.plays.bulkPut(snap.plays.map((row) => ({ ...toRow(row), token, rev: 0, sentRev: 0 })));
  const { ctx, status, live } = snap;
  await db.matches.put({ ...match, ctx, status, live, sentRev: match.rev, pending: null, problem: null });
}

const regain = (match: LocalMatch, snap: ScoreSnapshot): Promise<void> =>
  adopt({ ...match, mode: 'write' }, snap);

/** Adds what the server has to what is stored here, never over something not yet sent. */
async function merge(match: LocalMatch, snap: ScoreSnapshot): Promise<void> {
  const { token } = match;
  const local = new Map((await rowsOf(db.plays, token)).map((row) => [row.id, row]));
  for (const row of snap.plays) {
    const mine = local.get(row.id);
    local.delete(row.id);
    if (mine && isUnsent(mine)) continue;
    const rev = mine?.rev ?? 0;
    await db.plays.put({ ...toRow(row), token, rev, sentRev: rev });
  }
  // Sent earlier and gone from the server: it was removed there.
  for (const row of local.values()) if (!isUnsent(row)) await db.plays.delete([token, row.id]);

  // A match reopened after this device stopped writing takes the server's status, not an old unsent one.
  const reopened = match.mode !== 'write';
  if (reopened) {
    // Unsent rows are live again and will be sent, so they are no longer something to enter by hand.
    for (const orphan of await rowsOf(db.orphans, token)) {
      const row = await db.plays.get([token, orphan.id]);
      if (row && isUnsent(row) && sameJson(toRow(row), toRow(orphan))) {
        await db.orphans.delete([token, orphan.id]);
      }
    }
  }
  const keep = !reopened && isUnsent(match);
  await db.matches.put({
    ...match,
    ctx: snap.ctx,
    status: keep ? match.status : snap.status,
    live: keep ? match.live : snap.live,
    sentRev: keep ? match.sentRev : match.rev,
    mode: 'write',
    problem: keep ? match.problem : null,
  });
}

async function peekOrNull(api: ScoreApi, token: string, writerId: ID) {
  try {
    return { snap: await api.peek(token, writerId), error: null };
  } catch (error) {
    return { snap: null, error };
  }
}

const isRefusal = (err: unknown, status: number, code: string): boolean =>
  err instanceof ApiError && err.status === status && err.code === code;

/**
 * Opens the match behind a scorer link, taking the right to write when it is free (or `force`). With no
 * network the copy on this device is used.
 */
export function openMatch(token: string, api: ScoreApi, force = false): Promise<OpenResult> {
  return withSendLock(token, async () => {
    const known = await db.matches.get(token);
    const writerId = known?.writerId ?? browserWriterId();
    try {
      const snap = await api.claim(token, writerId, force);
      await db.transaction('rw', TABLES(), async () => {
        const match = await db.matches.get(token);
        if (!match) return adopt(freshMatch(token, writerId, snap, 'write'), snap);
        // Plays of a device that was taken over are never mixed back in; they are already in `orphans`.
        // It can find itself the writer again if the answer to a forced claim was lost.
        if (!force) return match.mode === 'taken' ? regain(match, snap) : merge(match, snap);
        await regain(await surrender(match, snap, 'taken'), snap);
      });
      return 'write';
    } catch (err) {
      if (isRefusal(err, 409, 'taken')) {
        if (known) {
          const { snap } = await peekOrNull(api, token, writerId);
          await db.transaction('rw', TABLES(), async () => {
            const match = await db.matches.get(token);
            if (match) await surrender(match, snap, 'taken', { move: true });
          });
        }
        return 'taken';
      }
      if (isRefusal(err, 409, 'closed')) {
        const { snap, error } = await peekOrNull(api, token, writerId);
        return db.transaction('rw', TABLES(), async (): Promise<OpenResult> => {
          const match = await db.matches.get(token);
          if (snap) {
            const stored = match
              ? await surrender(match, snap, 'closed')
              : freshMatch(token, writerId, snap, 'closed');
            await adopt(stored, snap);
            return 'closed';
          }
          if (match) {
            await surrender(match, null, 'closed');
            return 'closed';
          }
          // Nothing to show: the result could not be fetched.
          return isRefusal(error, 404, 'not-found') ? 'not-found' : 'offline-new';
        });
      }
      if (isRefusal(err, 404, 'not-found')) {
        // The organizer replaced the link.
        return db.transaction('rw', TABLES(), async (): Promise<OpenResult> => {
          const match = await db.matches.get(token);
          if (!match) return 'not-found';
          await surrender(match, null, 'closed');
          return 'closed';
        });
      }
      // Anything else is a fault on this device, not a server that cannot be reached.
      if (!(err instanceof ApiError) && !(err instanceof NetworkError)) throw err;
      return known ? known.mode : 'offline-new';
    }
  });
}

interface Writing {
  match: LocalMatch;
  /** Every row, tombstones included, in match order. */
  rows: LocalPlay[];
}

/** One transaction over the newest stored state, refused when this device may not write. */
function write(token: string, run: (state: Writing) => Promise<void>): Promise<void> {
  return db.transaction('rw', db.matches, db.plays, async () => {
    const match = await db.matches.get(token);
    if (!match) throw new Error('match is not open on this device');
    if (match.mode !== 'write') throw new Error(`match is ${match.mode} on this device`);
    if (match.status === 'final') throw new Error('match is final');
    await run({ match, rows: await rowsOf(db.plays, token) });
  });
}

function requireStarted({ status }: LocalMatch): void {
  if (status !== 'live' && status !== 'review') throw new Error(`match is ${status}`);
}

/** Saves the match, counting a change only when status or clock really differ. */
async function saveMatch(before: LocalMatch, change: Partial<Pick<LocalMatch, 'status' | 'live'>>) {
  const next = { ...before, ...change };
  if (next.status === before.status && sameJson(next.live, before.live)) return;
  await db.matches.put({ ...next, rev: before.rev + 1 });
}

function liveOf(match: LocalMatch): LiveState {
  if (!match.live) throw new Error('match has not started');
  return match.live;
}

async function addRow(token: string, ord: number, data: Play): Promise<void> {
  await db.plays.add({ token, id: nanoid(), ord, deleted: false, data, rev: 1, sentRev: 0 });
}

async function changeRow(row: LocalPlay, change: Partial<Pick<LocalPlay, 'data' | 'deleted'>>) {
  await db.plays.put({ ...row, ...change, rev: row.rev + 1 });
}

function activeRow(rows: LocalPlay[], id: ID): LocalPlay {
  const row = rows.find((r) => r.id === id && !r.deleted);
  if (!row) throw new Error(`no play ${id}`);
  return row;
}

export function beginMatch(token: string, live: LiveState, now: number): Promise<void> {
  // Ask the browser not to evict the plays; scoring does not depend on the answer.
  navigator.storage?.persist?.().catch((err: unknown) => console.warn('persistent storage not granted', err));
  return write(token, async ({ match }) => {
    if (match.status !== 'scheduled') throw new Error('match has already started');
    if (!match.ctx.home || !match.ctx.away) throw new Error('teams are not known yet');
    await saveMatch(match, {
      status: 'live',
      live: { ...live, clockState: start(live.clockState, now, live.clock), breakUntil: null },
    });
  });
}

/** Appends a play and lets the clock rules act on it. */
export function record(token: string, play: Play, now: number): Promise<void> {
  return write(token, async ({ match, rows }) => {
    if (match.status !== 'live') throw new Error(`match is ${match.status}`);
    const live = liveOf(match);
    const cfg = live.clock;
    const period = currentPeriod(activePlays(rows));
    const last = rows[rows.length - 1];
    const data: Play = play.type === 'period' ? { ...play, period } : play;
    await addRow(token, ordBetween(last?.ord ?? null, null), data);

    let next = live;
    if (play.type === 'period') {
      const breakUntil = isOvertime(cfg, period + 1) ? null : now + cfg.breakMin * 60_000;
      next = { ...live, clockState: newPeriod(cfg), breakUntil };
    } else if (autoStops(cfg, play, period, remaining(live.clockState, now, cfg))) {
      next = { ...live, clockState: pause(live.clockState, now, cfg) };
    }
    await saveMatch(match, { live: next });
  });
}

/** Removes the latest play still in effect. */
export function undo(token: string): Promise<void> {
  return write(token, async ({ match, rows }) => {
    requireStarted(match);
    const row = rows.filter((r) => !r.deleted).pop();
    if (!row) return;
    await changeRow(row, { deleted: true });
    if (row.data.type !== 'period') return;
    const live = liveOf(match);
    const clockState = pause(live.clockState, Date.now(), live.clock);
    await saveMatch(match, { live: { ...live, clockState, breakUntil: null } });
  });
}

export function editPlay(token: string, id: ID, play: Play): Promise<void> {
  return write(token, async ({ match, rows }) => {
    requireStarted(match);
    await changeRow(activeRow(rows, id), { data: play });
  });
}

export function removePlay(token: string, id: ID): Promise<void> {
  return write(token, async ({ match, rows }) => {
    requireStarted(match);
    await changeRow(activeRow(rows, id), { deleted: true });
  });
}

/** Adds a missed play right after `afterId`, or first when it is null. */
export function insertPlay(token: string, afterId: ID | null, play: Play): Promise<void> {
  return write(token, async ({ match, rows }) => {
    requireStarted(match);
    const at = afterId === null ? -1 : rows.findIndex((r) => r.id === afterId);
    if (afterId !== null && at < 0) throw new Error(`no play ${afterId}`);
    await addRow(token, ordBetween(rows[at]?.ord ?? null, rows[at + 1]?.ord ?? null), play);
  });
}

export function setClock(token: string, next: ClockState): Promise<void> {
  return write(token, async ({ match }) => {
    requireStarted(match);
    const live = liveOf(match);
    const breakUntil = next.runningSince === null ? live.breakUntil : null;
    await saveMatch(match, { live: { ...live, clockState: next, breakUntil } });
  });
}

export function setStatus(token: string, status: 'live' | 'review' | 'final'): Promise<void> {
  return write(token, async ({ match, rows }) => {
    requireStarted(match);
    if (status === 'final' && !canConfirm(match.ctx.stage, activePlays(rows))) {
      throw new Error('a knockout match cannot end level');
    }
    await saveMatch({ ...match, problem: null }, { status });
  });
}

export interface MatchState {
  match: LocalMatch;
  /** Every row in match order, tombstones included. */
  plays: LocalPlay[];
  /** Plays the server has not confirmed. */
  unsent: number;
  /** Status or clock not confirmed yet; "all sent" needs this false and `unsent` 0. */
  matchUnsent: boolean;
  orphans: LocalPlay[];
}

export function readMatch(token: string): Promise<MatchState | undefined> {
  return db.transaction('r', TABLES(), async () => {
    const match = await db.matches.get(token);
    if (!match) return undefined;
    const plays = await rowsOf(db.plays, token);
    return {
      match,
      plays,
      unsent: plays.filter(isUnsent).length,
      matchUnsent: isUnsent(match),
      orphans: await rowsOf(db.orphans, token),
    };
  });
}

export function useMatch(token: string): MatchState | undefined {
  const state = useLiveQuery(() => readMatch(token), [token]);
  // The previous token's answer is still held right after the token changes.
  return state?.match.token === token ? state : undefined;
}
