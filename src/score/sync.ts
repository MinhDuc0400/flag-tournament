/** Sends what this device has recorded, one request at a time, until the server has all of it. */
import { liveQuery } from 'dexie';
import { nanoid } from 'nanoid';
import { ApiError, NetworkError, type ScoreApi } from '@/api/client';
import { UnknownPlayersSchema } from '@/api/contract';
import type { ID, Play } from '@/domain/types';
import { adopt, db, isUnsent, rowsOf, serverCopy, settleLoss, surrender, toRow, withSendLock } from './db';
import type { LocalMatch, LocalPlay, PendingPush } from './db';

const COALESCE_MS = 300;
const HEARTBEAT_MS = 15_000;

export type Outcome = 'idle' | 'sent' | 'more' | 'retry' | 'refused';

/** 1, 2, 4… seconds up to 15 while unreachable; slower, up to a minute, while the server says no. */
export function backoffDelay(kind: 'retry' | 'refused', failures: number): number {
  const [first, most] = kind === 'retry' ? [1000, 15_000] : [5000, 60_000];
  return Math.min(first * 2 ** (failures - 1), most);
}

/** The push to send now: the unanswered one if there is one, otherwise a new one of what is unsent. */
function nextPush(token: string): Promise<PendingPush | null> {
  return db.transaction('rw', db.matches, db.plays, async () => {
    const match = await db.matches.get(token);
    if (!match || match.mode !== 'write') return null;
    if (match.pending) return match.pending;
    const unsent = (await rowsOf(db.plays, token)).filter(isUnsent);
    // The server refuses anything after the result, heartbeats included.
    if (match.status === 'final' && unsent.length === 0 && !isUnsent(match)) return null;
    const pushId = nanoid();
    const { writerId, status, live, rev } = match;
    // Seeded from the clock so that it still goes up if this database is lost and the writer id is not.
    const seq = Math.max(match.seq + 1, Math.floor(Date.now() / 1000));
    const pending: PendingPush = {
      pushId,
      body: { writerId, pushId, seq, status, live, plays: unsent.map(toRow) },
      matchRev: rev,
      playRevs: Object.fromEntries(unsent.map((row) => [row.id, row.rev])),
    };
    await db.matches.put({ ...match, pending, seq });
    return pending;
  });
}

/** Runs `run` only if `push` is still the one in flight; a late answer to anything else changes nothing. */
function settle(
  token: string,
  push: PendingPush,
  run: (match: LocalMatch) => Promise<Outcome>,
): Promise<Outcome> {
  return db.transaction('rw', db.matches, db.plays, db.orphans, async () => {
    const match = await db.matches.get(token);
    if (!match || match.pending?.pushId !== push.pushId) return 'more';
    return run(match);
  });
}

function accepted(token: string, push: PendingPush, ctx: LocalMatch['ctx']): Promise<Outcome> {
  return settle(token, push, async (match) => {
    for (const [id, rev] of Object.entries(push.playRevs)) {
      const row = await db.plays.get([token, id]);
      if (row) await db.plays.put({ ...row, sentRev: Math.max(row.sentRev, rev) });
    }
    const sentRev = Math.max(match.sentRev, push.matchRev);
    // A refused result stays flagged until the scorer changes the status.
    const problem = match.problem === 'tie' ? 'tie' : null;
    await db.matches.put({ ...match, ctx, sentRev, problem, pending: null });
    const unsent = (await rowsOf(db.plays, token)).some(isUnsent);
    return unsent || match.rev > sentRev ? 'more' : 'sent';
  });
}

/** The row without the players the server does not know, or null if it names none of them. */
function withoutPlayers(row: LocalPlay, unknown: Set<ID>): LocalPlay | null {
  const play = row.data;
  if (play.type === 'qb') {
    if (!unknown.has(play.r)) return null;
    // A QB change needs a player, so it goes; its tombstone must not name him either.
    const data: Play = { type: 'possession', side: play.side, period: play.period };
    return { ...row, data, deleted: true, rev: row.rev + 1 };
  }
  const data: Record<string, unknown> = { ...play };
  let changed = false;
  for (const field of ['r', 'd', 'passer']) {
    const who = data[field];
    if (typeof who === 'string' && unknown.has(who)) {
      data[field] = null;
      changed = true;
    }
  }
  return changed ? { ...row, data: data as unknown as Play, rev: row.rev + 1 } : null;
}

/** Removes players who have left the teams from what is waiting to be sent. False if there was none. */
async function forget(match: LocalMatch, unknown: Set<ID>): Promise<boolean> {
  let changed = false;
  for (const row of (await rowsOf(db.plays, match.token)).filter(isUnsent)) {
    const next = withoutPlayers(row, unknown);
    if (!next) continue;
    await db.plays.put(next);
    changed = true;
  }
  const { live } = match;
  const startQb = live && { ...live.startQb };
  let liveChanged = false;
  for (const side of ['home', 'away'] as const) {
    const qb = startQb?.[side];
    if (startQb && qb && unknown.has(qb)) {
      startQb[side] = null;
      liveChanged = true;
    }
  }
  if (!changed && !liveChanged) return false;
  await db.matches.put({
    ...match,
    live: live && startQb ? { ...live, startQb } : live,
    rev: liveChanged ? match.rev + 1 : match.rev,
    pending: null,
  });
  return true;
}

/** Another device holds the match, the result is closed, or the link was replaced. */
async function lost(
  token: string,
  api: ScoreApi,
  push: PendingPush,
  mode: 'taken' | 'closed',
): Promise<Outcome> {
  const server = await serverCopy(api, token, push.body.writerId);
  // Setting plays aside without seeing the server's copy would list some that it already has.
  if (!server) return 'retry';
  return settle(token, push, async (match) => {
    const stored = await surrender(match, server.snap, mode);
    // A typed result replaces the plays' score, so show what the server holds; what it lacks is set aside.
    if (mode === 'closed' && server.snap?.manual) await adopt(stored, server.snap);
    return 'idle';
  });
}

/** Finishes a hand-over that `openMatch` could not, because the server did not answer. */
async function settleLater(token: string, api: ScoreApi, match: LocalMatch): Promise<Outcome> {
  const server = await serverCopy(api, token, match.writerId);
  if (!server) return 'retry';
  await db.transaction('rw', db.matches, db.plays, db.orphans, async () => {
    const now = await db.matches.get(token);
    if (now?.unsettled && now.mode !== 'write') await settleLoss(now, server.snap, now.mode);
  });
  return 'idle';
}

async function failed(token: string, api: ScoreApi, push: PendingPush, err: unknown): Promise<Outcome> {
  // No clear answer: the push may or may not have arrived, so it stays as it is.
  if (err instanceof NetworkError) return 'retry';
  if (!(err instanceof ApiError)) throw err;
  const { status, code } = err;
  if (status >= 500 || status === 408 || status === 429) return 'retry';
  if (status === 409 && code === 'taken') return lost(token, api, push, 'taken');
  if ((status === 409 && code === 'closed') || (status === 404 && code === 'not-found')) {
    return lost(token, api, push, 'closed');
  }
  // Not the API speaking (a proxy or a portal): treat like no answer.
  if (code === 'unknown') return 'retry';

  // The tournament is deleted and may be restored. An earlier try of this push may have been stored, so it
  // stays as it is: a result the server already has is then recognised instead of refused as closed.
  if (status === 410 && code === 'gone') {
    return settle(token, push, async (match) => {
      await db.matches.put({ ...match, problem: code });
      return 'refused';
    });
  }

  // A clear refusal: nothing was stored, so the next attempt is a new push of the same data.
  const unknown = UnknownPlayersSchema.safeParse(err.details);
  return settle(token, push, async (match) => {
    if (code === 'invalid' && unknown.success) {
      if (await forget(match, new Set(unknown.data.unknownPlayers))) return 'more';
    }
    // A result the server will not take must not stay locked on this device.
    const reopen = code === 'tie' && match.status === 'final';
    await db.matches.put({
      ...match,
      ...(reopen && { status: 'review' as const, rev: match.rev + 1 }),
      problem: code,
      pending: null,
    });
    return 'refused';
  });
}

/** One exchange with the server. */
export function flush(token: string, api: ScoreApi): Promise<Outcome> {
  return withSendLock(token, async () => {
    const match = await db.matches.get(token);
    if (match?.unsettled) return settleLater(token, api, match);
    const push = await nextPush(token);
    if (!push) return 'idle';
    let ctx: LocalMatch['ctx'];
    try {
      ({ ctx } = await api.push(token, push.body));
    } catch (err) {
      return failed(token, api, push, err);
    }
    return accepted(token, push, ctx);
  });
}

/** Changes of this value mean there is something new to send; the loop's own bookkeeping does not. */
async function changeMark(token: string): Promise<string> {
  const match = await db.matches.get(token);
  const rows = await db.plays.where('token').equals(token).toArray();
  return `${match?.mode}:${match?.rev}:${rows.length}:${rows.reduce((sum, row) => sum + row.rev, 0)}`;
}

/**
 * Sends changes as they happen, on reconnect, on return to the page and every `heartbeatMs`. Returns a
 * function that stops it.
 */
export function startSync(token: string, api: ScoreApi, opts: { heartbeatMs?: number } = {}): () => void {
  const heartbeatMs = opts.heartbeatMs ?? HEARTBEAT_MS;
  let stopped = false;
  let busy = false;
  let woken = false;
  let reconnected = false;
  let waiting: 'retry' | 'refused' | null = null;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const plan = (ms: number): void => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => void tick(), ms);
  };

  const tick = async (): Promise<void> => {
    if (busy) {
      woken = true;
      return;
    }
    busy = true;
    woken = false;
    reconnected = false;
    let outcome: Outcome;
    try {
      outcome = await flush(token, api);
    } catch (err) {
      console.error('sync failed', err);
      outcome = 'retry';
    }
    busy = false;
    if (outcome === 'retry' || outcome === 'refused') {
      waiting = outcome;
      failures += 1;
      // New data may be what gets past a refusal; it does not help an unreachable server.
      const soon = woken && outcome === 'refused' ? COALESCE_MS : backoffDelay(outcome, failures);
      plan(reconnected ? 0 : soon);
    } else {
      waiting = null;
      failures = 0;
      plan(outcome === 'more' ? 0 : woken ? COALESCE_MS : heartbeatMs);
    }
  };

  const changed = (): void => {
    if (busy) woken = true;
    else if (waiting !== 'retry') plan(COALESCE_MS);
  };

  const wake = (): void => {
    failures = 0;
    waiting = null;
    if (busy) reconnected = woken = true;
    else plan(0);
  };
  const shown = (): void => {
    if (document.visibilityState === 'visible') wake();
  };

  let mark: string | null = null;
  const subscription = liveQuery(() => changeMark(token)).subscribe({
    next: (value) => {
      if (mark !== null && value !== mark) changed();
      mark = value;
    },
    error: (err: unknown) => console.error('sync cannot watch the match', err),
  });
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', shown);
  plan(0);

  return () => {
    stopped = true;
    clearTimeout(timer);
    subscription.unsubscribe();
    window.removeEventListener('online', wake);
    document.removeEventListener('visibilitychange', shown);
  };
}
