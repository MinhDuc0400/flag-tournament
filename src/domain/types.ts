export type ID = string;
export type Side = 'home' | 'away';
/** `offense`: who caught or ran the ball. `incomplete`: incompletions, recorded only with `offense`. */
export type StatKind = 'pull' | 'int' | 'sack' | 'offense' | 'incomplete' | 'pbu';
export type StatFlags = Record<StatKind, boolean>;
export type StatLevel = 'points' | 'light' | 'basic' | 'full';
export interface ClockConfig {
  periods: 1 | 2 | 3 | 4;
  periodMin: number;
  breakMin: number;
  mode: 'running' | 'stopLate' | 'stopEvery';
  lateMin: number;
  timeouts: number;
}
export interface ClockState {
  runningSince: number | null;
  remainingMs: number;
}

/** Roster member id; null = player not known. */
export type Who = ID | null;

/**
 * `side` depends on the play type:
 * - pull, td, int, sack, catch, incomplete, run, safety, dtd: the side on offense during the play
 * - xp: the side kicking the extra point (after `dtd`, the defense that just scored)
 * - possession, period: the side that gets the ball afterwards
 * - adjust, timeout, qb: the side being referred to
 */
interface Base {
  side: Side;
  period: number;
}
export type Play = Base &
  (
    | { type: 'pull'; d: Who }
    | { type: 'td'; r: Who; passer: Who | 'none' } // 'none' = rushing TD
    | { type: 'xp'; points: 0 | 1 | 2; r: Who }
    | { type: 'int'; d: Who; passer: Who }
    | { type: 'sack'; d: Who }
    | { type: 'catch'; r: Who; d: Who | 'out'; passer: Who }
    | { type: 'incomplete'; d: Who | 'none'; passer: Who }
    | { type: 'run'; r: Who; d: Who | 'out' }
    | { type: 'safety'; d: Who }
    | { type: 'dtd'; d: Who; fromInt: boolean; passer: Who }
    | { type: 'adjust'; delta: number; reason: string }
    | { type: 'possession' }
    | { type: 'timeout' }
    | { type: 'qb'; r: ID }
    | { type: 'period' }
  );
export interface PlayRow {
  id: ID;
  ord: number;
  deleted: boolean;
  data: Play;
}
export interface LiveState {
  first: Side | null;
  startQb: Record<Side, Who>;
  stats: StatFlags;
  clock: ClockConfig;
  clockState: ClockState;
  breakUntil: number | null; // when the break between periods ends
}
export type MatchStatus = 'scheduled' | 'live' | 'review' | 'final';
export type Stage = 'rr' | 'semi' | 'third' | 'final';
