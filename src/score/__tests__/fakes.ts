/** An in-memory stand-in for the scoring server, following server/score/{claim,push}.ts. */
import { ApiError, NetworkError, type ScoreApi } from '@/api/client';
import type { PushBody, ScoreContext, ScoreSnapshot, ScoreTeam } from '@/api/contract';
import { DEFAULT_CLOCK, newPeriod } from '@/domain/clock';
import { LEVELS } from '@/domain/statLevels';
import type { LiveState, MatchStatus, Play, PlayRow, Side, Who } from '@/domain/types';
import { db } from '../db';

const team = (id: string): ScoreTeam => ({
  id,
  name: id,
  color: '#000',
  players: [1, 2].map((n) => ({ id: `${id}${n}`, name: `${id}${n}`, jersey: String(n), isQb: n === 1 })),
});

export const context = (stage: ScoreContext['stage'] = 'rr'): ScoreContext => ({
  tournamentName: 'Giải',
  matchId: 'm1',
  label: 'Lượt 1',
  stage,
  field: 1,
  startTime: '08:00',
  home: team('h'),
  away: team('a'),
  refMain: null,
  refSide: null,
  defaults: { stats: LEVELS.basic, clock: DEFAULT_CLOCK },
});

export const liveState = (over: Partial<LiveState> = {}): LiveState => ({
  first: 'home',
  startQb: { home: 'h1', away: 'a1' },
  stats: LEVELS.basic,
  clock: DEFAULT_CLOCK,
  clockState: newPeriod(DEFAULT_CLOCK),
  breakUntil: null,
  ...over,
});

export const td = (r: Who = null, side: Side = 'home'): Play => ({
  type: 'td',
  side,
  period: 1,
  r,
  passer: null,
});

type Fault = 'offline' | 'lose-reply' | ApiError;

export class FakeServer implements ScoreApi {
  writer: string | null = null;
  status: MatchStatus = 'scheduled';
  live: LiveState | null = null;
  manual: Record<Side, number> | null = null;
  ctx = context();
  plays = new Map<string, PlayRow>();
  lastPushId: string | null = null;
  lastPushSeq: number | null = null;
  /** `peek` fails as if the network dropped. */
  peekOffline = false;
  /** Token replaced: every call is 404. */
  gone = false;
  offline = false;
  /** Tournament deleted: every call is 410. */
  deleted = false;
  /** Every body that reached `push`, delivered or not. */
  pushes: PushBody[] = [];
  /** Bodies that were stored. */
  writes: PushBody[] = [];
  faults: Fault[] = [];
  /** Runs while a push is in flight. */
  during: (() => Promise<unknown>) | null = null;

  private reach(): void {
    if (this.offline) throw new NetworkError();
    if (this.gone) throw new ApiError('not-found', 404);
    if (this.deleted) throw new ApiError('gone', 410);
  }

  private snapshot(): ScoreSnapshot {
    const { ctx, status, live, manual } = this;
    const plays = [...this.plays.values()];
    return structuredClone({ ctx, status, live, plays, lastPushAt: null, manual });
  }

  seed(status: MatchStatus, plays: PlayRow[], live: LiveState | null = liveState()): void {
    this.status = status;
    this.live = live;
    this.plays = new Map(plays.map((row) => [row.id, row]));
  }

  async peek(_token: string, writerId: string) {
    if (this.peekOffline) throw new NetworkError();
    this.reach();
    const writer = this.writer === null ? 'none' : this.writer === writerId ? 'you' : 'other';
    return { ...this.snapshot(), writer } as const;
  }

  async claim(_token: string, writerId: string, force: boolean) {
    this.reach();
    if (this.status === 'final') throw new ApiError('closed', 409);
    if (this.writer !== null && this.writer !== writerId && !force) throw new ApiError('taken', 409);
    if (this.writer !== writerId) this.lastPushSeq = null;
    this.writer = writerId;
    return this.snapshot();
  }

  async push(_token: string, body: PushBody) {
    this.pushes.push(structuredClone(body));
    await this.during?.();
    const fault = this.faults.shift();
    if (fault === 'offline') throw new NetworkError();
    if (fault instanceof ApiError) throw fault;
    this.reach();
    if (body.pushId !== this.lastPushId) {
      if (this.status === 'final') throw new ApiError('closed', 409);
      if (this.writer !== body.writerId) throw new ApiError('taken', 409);
      // An older push arriving late writes nothing.
      if (this.lastPushSeq !== null && body.seq <= this.lastPushSeq)
        return { ctx: structuredClone(this.ctx) };
      const changes =
        body.plays.length > 0 ||
        body.status !== this.status ||
        JSON.stringify(body.live) !== JSON.stringify(this.live);
      if (changes) {
        const stored = structuredClone(body);
        for (const row of stored.plays) this.plays.set(row.id, row);
        this.status = stored.status;
        this.live = stored.live;
        this.lastPushId = stored.pushId;
        this.lastPushSeq = stored.seq;
        this.writes.push(stored);
      }
    }
    if (fault === 'lose-reply') throw new NetworkError();
    return { ctx: structuredClone(this.ctx) };
  }
}

export async function resetDb(): Promise<void> {
  await db.delete();
  await db.open();
  localStorage.clear();
}
