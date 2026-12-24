import { describe, expect, it } from 'vitest';
import {
  activePlays,
  canConfirm,
  currentPeriod,
  currentQb,
  nextPeriodSide,
  ordBetween,
  other,
  pendingXp,
  possession,
  scoreByPeriod,
  scoreOf,
  timeoutsLeft,
} from '../play';
import type { ClockConfig, LiveState, Play, PlayRow, Side } from '../types';

type Extra<T extends Play['type']> = Omit<Extract<Play, { type: T }>, 'type' | 'side' | 'period'>;
function mk<T extends Play['type']>(type: T, side: Side, extra: Extra<T>, period = 1): Play {
  return { type, side, period, ...extra } as unknown as Play;
}

const cfg: ClockConfig = {
  periods: 2,
  periodMin: 15,
  breakMin: 5,
  mode: 'running',
  lateMin: 2,
  timeouts: 1,
};
const live: LiveState = {
  first: 'home',
  startQb: { home: 'q1', away: null },
  stats: { pull: true, int: true, sack: true, offense: false, incomplete: false, pbu: false },
  clock: cfg,
  clockState: { runningSince: null, remainingMs: 900_000 },
  breakUntil: null,
};

const td = mk('td', 'home', { r: 'a', passer: 'q' });
const int = mk('int', 'home', { d: 'x', passer: 'q' });
const pullAway = mk('pull', 'away', { d: 'x' });

describe('other / activePlays', () => {
  it('flips the side', () => {
    expect([other('home'), other('away')]).toEqual(['away', 'home']);
  });

  it('drops deleted rows and sorts by ord then id without mutating the input', () => {
    const rows: PlayRow[] = [
      { id: 'c', ord: 2, deleted: false, data: pullAway },
      { id: 'b', ord: 1, deleted: false, data: int },
      { id: 'd', ord: 0, deleted: true, data: td },
      { id: 'a', ord: 1, deleted: false, data: td },
    ];
    expect(activePlays(rows)).toEqual([td, int, pullAway]);
    expect(rows.map((r) => r.id)).toEqual(['c', 'b', 'd', 'a']);
  });
});

describe('score', () => {
  it('adds td and xp for the given side', () => {
    expect(scoreOf([td, mk('xp', 'home', { points: 2, r: 'b' })])).toEqual({ home: 8, away: 0 });
  });

  it('gives defensive scores to the other side', () => {
    expect(scoreOf([mk('dtd', 'home', { d: 'x', fromInt: true, passer: 'q' })])).toEqual({
      home: 0,
      away: 6,
    });
    expect(scoreOf([mk('safety', 'home', { d: 'x' })])).toEqual({ home: 0, away: 2 });
  });

  it('applies adjustments', () => {
    expect(scoreOf([mk('adjust', 'away', { delta: -1, reason: 'nhầm' })])).toEqual({
      home: 0,
      away: -1,
    });
  });

  it('splits by play.period, not by order, with no holes', () => {
    const plays = [
      mk('td', 'away', { r: 'a', passer: 'q' }, 3),
      mk('td', 'home', { r: 'a', passer: 'q' }, 1),
    ];
    expect(scoreByPeriod(plays)).toEqual([
      { home: 6, away: 0 },
      { home: 0, away: 0 },
      { home: 0, away: 6 },
    ]);
    expect(scoreByPeriod([])).toEqual([]);
    expect(scoreByPeriod([mk('pull', 'home', { d: 'x' }, 2)])).toHaveLength(2);
  });
});

describe('possession', () => {
  it('starts with first', () => {
    expect(possession([], 'home')).toBe('home');
    expect(possession([], null)).toBeNull();
  });

  it('follows the latest play that affects it', () => {
    expect(possession([int], 'home')).toBe('away');
    expect(possession([mk('xp', 'home', { points: 1, r: 'a' })], 'home')).toBe('away');
    expect(possession([mk('safety', 'home', { d: 'x' })], 'home')).toBe('away');
    expect(possession([td], 'away')).toBe('home');
    expect(possession([pullAway], 'home')).toBe('away');
    expect(possession([mk('possession', 'away', {})], 'home')).toBe('away');
    expect(possession([mk('period', 'away', {})], 'home')).toBe('away');
  });

  it('gives the ball to dtd.side, before and after its xp', () => {
    const dtd = mk('dtd', 'home', { d: 'x', fromInt: false, passer: 'q' });
    expect(possession([dtd], 'away')).toBe('home');
    expect(possession([dtd, mk('xp', 'away', { points: 0, r: null })], 'home')).toBe('home');
  });

  it('ignores timeout, qb and adjust', () => {
    const neutral = [
      mk('timeout', 'home', {}),
      mk('qb', 'home', { r: 'q2' }),
      mk('adjust', 'home', { delta: 1, reason: '' }),
    ];
    expect(possession([int, ...neutral], 'home')).toBe('away');
    expect(possession(neutral, 'home')).toBe('home');
  });

  it('does not change when an older play is deleted or retyped', () => {
    const rest = [pullAway, pullAway];
    expect(possession([int, ...rest], 'home')).toBe('away');
    expect(possession(rest, 'home')).toBe('away');
    expect(possession([mk('sack', 'home', { d: 'x' }), ...rest], 'home')).toBe('away');
  });
});

describe('pendingXp', () => {
  it('names the side that still has to try the extra point', () => {
    expect(pendingXp([td])).toBe('home');
    expect(pendingXp([mk('dtd', 'home', { d: 'x', fromInt: false, passer: 'q' })])).toBe('away');
    expect(pendingXp([td, mk('xp', 'home', { points: 1, r: 'b' })])).toBeNull();
    expect(pendingXp([])).toBeNull();
  });

  it('ignores neutral plays', () => {
    expect(pendingXp([td, mk('timeout', 'away', {})])).toBe('home');
    expect(pendingXp([td, mk('qb', 'away', { r: 'z' })])).toBe('home');
    expect(pendingXp([td, mk('adjust', 'away', { delta: 1, reason: '' })])).toBe('home');
  });

  it('is null once a later non-neutral play exists, also for a missed td inserted earlier', () => {
    expect(pendingXp([td, pullAway])).toBeNull();
    expect(pendingXp([int, td, pullAway, pullAway])).toBeNull();
    expect(pendingXp([td, mk('period', 'away', {})])).toBeNull();
  });
});

describe('periods, qb, timeouts', () => {
  const half = mk('period', 'away', {});

  it('counts period plays', () => {
    expect(currentPeriod([])).toBe(1);
    expect(currentPeriod([td, half])).toBe(2);
  });

  it('uses the latest qb change, else the starting qb', () => {
    expect(currentQb([], live, 'home')).toBe('q1');
    expect(currentQb([], live, 'away')).toBeNull();
    const plays = [mk('qb', 'home', { r: 'q2' }), mk('qb', 'home', { r: 'q3' })];
    expect(currentQb(plays, live, 'home')).toBe('q3');
    expect(currentQb(plays, live, 'away')).toBeNull();
  });

  it('counts timeouts per side in the current period, never below zero', () => {
    const used = mk('timeout', 'home', {});
    expect(timeoutsLeft([], cfg, 'home')).toBe(1);
    expect(timeoutsLeft([used], cfg, 'home')).toBe(0);
    expect(timeoutsLeft([used], cfg, 'away')).toBe(1);
    expect(timeoutsLeft([used, used], cfg, 'home')).toBe(0);
    expect(timeoutsLeft([used, half], cfg, 'home')).toBe(1);
  });

  it('counts timeouts again from full in period 2', () => {
    const two = { ...cfg, timeouts: 2 };
    const first = mk('timeout', 'home', {});
    const second = mk('timeout', 'home', {}, 2);
    expect(timeoutsLeft([first, first, half], two, 'home')).toBe(2);
    expect(timeoutsLeft([first, first, half, second], two, 'home')).toBe(1);
  });

  it('alternates the side starting each period', () => {
    expect(nextPeriodSide(1, 'away')).toBe('away');
    expect(nextPeriodSide(2, 'away')).toBe('home');
    expect(nextPeriodSide(3, 'away')).toBe('away');
    expect(nextPeriodSide(2, null)).toBe('home');
    expect(nextPeriodSide(1, null)).toBe('home');
  });
});

describe('ordBetween / canConfirm', () => {
  it('places a play between neighbours', () => {
    expect(ordBetween(null, null)).toBe(1);
    expect(ordBetween(1, null)).toBe(2);
    expect(ordBetween(1, 2)).toBe(1.5);
    expect(ordBetween(null, 1)).toBe(0);
  });

  it('allows a tie only in the round robin', () => {
    expect(canConfirm('rr', [])).toBe(true);
    expect(canConfirm('semi', [])).toBe(false);
    expect(canConfirm('third', [])).toBe(false);
    expect(canConfirm('final', [])).toBe(false);
    expect(canConfirm('final', [td])).toBe(true);
  });
});
