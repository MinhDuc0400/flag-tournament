import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CLOCK,
  autoStops,
  formatClock,
  isOvertime,
  newPeriod,
  pause,
  remaining,
  setRemaining,
  start,
} from '../clock';
import type { ClockConfig, Play } from '../types';

const MIN = 60_000;
const FULL = 15 * MIN;
const every: ClockConfig = { ...DEFAULT_CLOCK, mode: 'stopEvery' };
const late: ClockConfig = { ...DEFAULT_CLOCK, mode: 'stopLate' };

const base = { side: 'home', period: 1 } as const;
const pull: Play = { ...base, type: 'pull', d: null };
const xp: Play = { ...base, type: 'xp', points: 0, r: null };
const timeout: Play = { ...base, type: 'timeout' };
const qbChange: Play = { ...base, type: 'qb', r: 'p1' };
const adjust: Play = { ...base, type: 'adjust', delta: 1, reason: 'x' };
const possessionPlay: Play = { ...base, type: 'possession' };
const periodPlay: Play = { ...base, type: 'period' };

describe('clock', () => {
  const c = start(newPeriod(DEFAULT_CLOCK), 1_000, DEFAULT_CLOCK);

  it('defaults to two 15-minute halves of running clock', () => {
    expect(DEFAULT_CLOCK).toEqual({
      periods: 2,
      periodMin: 15,
      breakMin: 5,
      mode: 'running',
      lateMin: 2,
      timeouts: 1,
    });
  });

  it('starts a period stopped with full time', () => {
    expect(newPeriod(DEFAULT_CLOCK)).toEqual({ runningSince: null, remainingMs: FULL });
  });

  it('counts down from real time, clamped to the period', () => {
    expect(remaining(c, 61_000, DEFAULT_CLOCK)).toBe(14 * MIN);
    expect(remaining(c, 1_000 + 3_600_000, DEFAULT_CLOCK)).toBe(0);
    expect(remaining(c, -500_000, DEFAULT_CLOCK)).toBe(FULL);
  });

  it('survives a page reload', () => {
    const restored = JSON.parse(JSON.stringify(c));
    expect(remaining(restored, 61_000, DEFAULT_CLOCK)).toBe(14 * MIN);
  });

  it('never gains time when the device clock is set back', () => {
    const resumed = start({ runningSince: null, remainingMs: 10 * MIN }, 1_000_000, DEFAULT_CLOCK);
    expect(remaining(resumed, 0, DEFAULT_CLOCK)).toBe(10 * MIN);
  });

  it('pauses, keeping the remaining time', () => {
    const p = pause(c, 61_000, DEFAULT_CLOCK);
    expect(p).toEqual({ runningSince: null, remainingMs: 14 * MIN });
    expect(remaining(p, 999_000, DEFAULT_CLOCK)).toBe(14 * MIN);
    expect(pause(c, 3_601_000, DEFAULT_CLOCK).remainingMs).toBe(0);
  });

  it('ignores start when running and pause when paused', () => {
    expect(start(c, 61_000, DEFAULT_CLOCK)).toEqual(c);
    const p = pause(c, 61_000, DEFAULT_CLOCK);
    expect(pause(p, 500_000, DEFAULT_CLOCK)).toEqual(p);
  });

  it('sets the remaining time without changing running state', () => {
    expect(setRemaining(newPeriod(DEFAULT_CLOCK), 5 * MIN, 0, DEFAULT_CLOCK)).toEqual({
      runningSince: null,
      remainingMs: 5 * MIN,
    });
    const running = setRemaining(c, 5 * MIN, 100_000, DEFAULT_CLOCK);
    expect(running.runningSince).toBe(100_000);
    expect(remaining(running, 160_000, DEFAULT_CLOCK)).toBe(4 * MIN);
    expect(setRemaining(c, -1, 0, DEFAULT_CLOCK).remainingMs).toBe(0);
    expect(setRemaining(c, 99 * MIN, 0, DEFAULT_CLOCK).remainingMs).toBe(FULL);
  });

  it('never stops a running clock on a play, but a timeout always stops', () => {
    expect(autoStops(DEFAULT_CLOCK, pull, 1, MIN)).toBe(false);
    expect(autoStops(DEFAULT_CLOCK, timeout, 1, 10 * MIN)).toBe(true);
  });

  it('stops after every play in stopEvery, including the extra point', () => {
    expect(autoStops(every, pull, 1, 10 * MIN)).toBe(true);
    expect(autoStops(every, xp, 1, 10 * MIN)).toBe(true);
  });

  it('stops late in the last period only in stopLate', () => {
    expect(autoStops(late, pull, 1, MIN)).toBe(false);
    expect(autoStops(late, pull, 2, 2 * MIN)).toBe(true);
    expect(autoStops(late, pull, 2, 2 * MIN + 1)).toBe(false);
    expect(autoStops(late, xp, 2, MIN)).toBe(true);
  });

  it('never stops on a neutral play', () => {
    for (const play of [qbChange, adjust, possessionPlay, periodPlay]) {
      expect(autoStops(every, play, 1, 10 * MIN)).toBe(false);
      expect(autoStops(late, play, 2, MIN)).toBe(false);
    }
  });

  it('has no clock to stop in overtime', () => {
    expect(isOvertime(DEFAULT_CLOCK, 2)).toBe(false);
    expect(isOvertime(DEFAULT_CLOCK, 3)).toBe(true);
    for (const cfg of [DEFAULT_CLOCK, every, late]) {
      expect(autoStops(cfg, pull, 3, 0)).toBe(false);
      expect(autoStops(cfg, timeout, 3, 0)).toBe(false);
    }
  });

  it('formats rounding up to whole seconds', () => {
    expect(formatClock(522_000)).toBe('8:42');
    expect(formatClock(521_001)).toBe('8:42');
    expect(formatClock(5_000)).toBe('0:05');
    expect(formatClock(FULL)).toBe('15:00');
    expect(formatClock(0)).toBe('0:00');
  });
});
