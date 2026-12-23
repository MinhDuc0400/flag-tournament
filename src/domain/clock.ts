import type { ClockConfig, ClockState, Play } from './types';

export const DEFAULT_CLOCK: ClockConfig = {
  periods: 2,
  periodMin: 15,
  breakMin: 5,
  mode: 'running',
  lateMin: 2,
  timeouts: 1,
};

const MINUTE = 60_000;

const clamp = (ms: number, cfg: ClockConfig): number => Math.min(Math.max(ms, 0), cfg.periodMin * MINUTE);

export function newPeriod(cfg: ClockConfig): ClockState {
  return { runningSince: null, remainingMs: cfg.periodMin * MINUTE };
}

/** Derived from wall-clock time, so it stays right after a screen lock or page reload. */
export function remaining(c: ClockState, now: number, cfg: ClockConfig): number {
  // A device clock set backwards must not add time.
  const elapsed = c.runningSince === null ? 0 : Math.max(now - c.runningSince, 0);
  return clamp(c.remainingMs - elapsed, cfg);
}

export function start(c: ClockState, now: number, cfg: ClockConfig): ClockState {
  if (c.runningSince !== null) return c;
  return { runningSince: now, remainingMs: clamp(c.remainingMs, cfg) };
}

export function pause(c: ClockState, now: number, cfg: ClockConfig): ClockState {
  if (c.runningSince === null) return c;
  return { runningSince: null, remainingMs: remaining(c, now, cfg) };
}

export function setRemaining(c: ClockState, ms: number, now: number, cfg: ClockConfig): ClockState {
  return { runningSince: c.runningSince === null ? null : now, remainingMs: clamp(ms, cfg) };
}

export function isOvertime(cfg: ClockConfig, period: number): boolean {
  return period > cfg.periods;
}

/** Whether recording this play should stop the clock. */
export function autoStops(cfg: ClockConfig, play: Play, period: number, remainingMs: number): boolean {
  if (isOvertime(cfg, period)) return false;
  switch (play.type) {
    case 'timeout':
      return true;
    case 'qb':
    case 'adjust':
    case 'possession':
    case 'period':
      return false;
  }
  switch (cfg.mode) {
    case 'running':
      return false;
    case 'stopEvery':
      return true;
    case 'stopLate':
      return period === cfg.periods && remainingMs <= cfg.lateMin * MINUTE;
  }
}

/** Rounds up to the next second, so 0:00 shows only when time is really out. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(ms, 0) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
