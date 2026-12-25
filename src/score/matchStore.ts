/** Device-first store of the match being scored: every change is saved here before anything is sent. */
import { useLiveQuery } from 'dexie-react-hooks';
import { nanoid } from 'nanoid';
import { ApiError, NetworkError, type ScoreApi } from '@/api/client';
import type { ScoreSnapshot } from '@/api/contract';
import { autoStops, isOvertime, newPeriod, pause, remaining, start } from '@/domain/clock';
import { activePlays, canConfirm, currentPeriod, ordBetween } from '@/domain/play';
import type { ClockState, ID, LiveState, Play } from '@/domain/types';
import { adopt, db, isUnsent, rowsOf, sameJson, serverCopy, settleLoss, surrender, toRow } from './db';
import { withSendLock } from './db';
import type { LocalMatch, LocalPlay, Orphan } from './db';

export type { LocalMatch, LocalPlay } from './db';

const WRITER_KEY = 'flagt.writer';

/** The id this browser writes under; the server tells one device from another by it. */
export function browserWriterId(): ID {
  const stored = localStorage.getItem(WRITER_KEY);
  if (stored) return stored;
  const id = nanoid();
  localStorage.setItem(WRITER_KEY, id);
  return id;
}

export type OpenResult = 'write' | 'taken' | 'closed' | 'offline-new' | 'not-found' | 'gone';

const TABLES = () => [db.matches, db.plays, db.orphans];

function freshMatch(token: string, writerId: ID, snap: ScoreSnapshot, mode: LocalMatch['mode']): LocalMatch {
  const { ctx, status, live } = snap;
  const counters = { rev: 0, sentRev: 0, seq: 0 };
  return {
    token,
    writerId,
    ctx,
    status,
    live,
    manual: snap.manual ?? null,
    ...counters,
    mode,
    pending: null,
    unsettled: false,
    problem: null,
  };
}

/** Adds what the server has to what is stored here, never over something not yet sent. */
async function merge(match: LocalMatch, snap: ScoreSnapshot): Promise<void> {
  const { token } = match;
  const local = new Map((await rowsOf(db.plays, token)).map((row) => [row.id, row]));
  for (const row of snap.plays) {
    const mine = local.get(row.id);
    local.delete(row.id);
    if (mine && isUnsent(mine)) continue;
    const rev = mine?.rev ?? 0;
    await db.plays.put({ ...mine, ...toRow(row), token, rev, sentRev: rev });
  }
  // Sent earlier and gone from the server: it was removed there.
  for (const row of local.values()) if (!isUnsent(row)) await db.plays.delete([token, row.id]);

  const keep = isUnsent(match);
  await db.matches.put({
    ...match,
    ctx: snap.ctx,
    manual: snap.manual ?? null,
    status: keep ? match.status : snap.status,
    live: keep ? match.live : snap.live,
    sentRev: keep ? match.sentRev : match.rev,
    problem: keep ? match.problem : null,
  });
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
        if (!force && match.mode === 'write') return merge(match, snap);
        // After being taken over or closed, what is stored here is never mixed back in: it is set aside and
        // the server's copy is taken.
        const stored = await surrender(match, snap, match.mode === 'closed' ? 'closed' : 'taken');
        await adopt({ ...stored, mode: 'write' }, snap);
      });
      return 'write';
    } catch (err) {
      const taken = isRefusal(err, 409, 'taken');
      if (taken || isRefusal(err, 409, 'closed')) {
        const mode = taken ? 'taken' : 'closed';
        // With nothing stored, a taken match is shown by the page itself.
        if (!known && taken) return mode;
        const server = await serverCopy(api, token, writerId);
        return db.transaction('rw', TABLES(), async (): Promise<OpenResult> => {
          const match = await db.matches.get(token);
          if (match) {
            if (server) await settleLoss(match, server.snap, mode);
            // Nothing is set aside until the server's copy has been seen.
            else
              await db.matches.put({ ...match, mode, unsettled: match.unsettled || match.mode === 'write' });
            return mode;
          }
          // Nothing to show: the result could not be fetched.
          if (!server) return 'offline-new';
          if (!server.snap) return 'not-found';
          await adopt(freshMatch(token, writerId, server.snap, mode), server.snap);
          return mode;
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
      // A deleted tournament can be restored: what is stored here stays exactly as it is. A device that may
      // write carries on; any other is told why the server will not answer.
      const gone = isRefusal(err, 410, 'gone');
      if (known) return gone && known.mode !== 'write' ? 'gone' : known.mode;
      return gone ? 'gone' : 'offline-new';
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

async function addRow(token: string, ord: number, data: Play, clockBefore?: ClockState): Promise<void> {
  const row = { token, id: nanoid(), ord, deleted: false, data, rev: 1, sentRev: 0 };
  await db.plays.add({ ...row, ...(clockBefore && { clockBefore }) });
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
    const clockBefore = play.type === 'period' ? pause(live.clockState, now, cfg) : undefined;
    await addRow(token, ordBetween(last?.ord ?? null, null), data, clockBefore);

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
    const clockState = row.clockBefore ?? pause(live.clockState, Date.now(), live.clock);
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
  orphans: Orphan[];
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
