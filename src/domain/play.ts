import type { ClockConfig, LiveState, Play, PlayRow, Side, Stage, Who } from './types';

export const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');

/** Match order: by `ord`, ties by id. */
export const byOrd = (a: PlayRow, b: PlayRow): number =>
  a.ord - b.ord || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function activePlays(rows: PlayRow[]): Play[] {
  return rows
    .filter((row) => !row.deleted)
    .sort(byOrd)
    .map((row) => row.data);
}

function addPoints(score: Record<Side, number>, p: Play): void {
  switch (p.type) {
    case 'td':
      score[p.side] += 6;
      break;
    case 'xp':
      score[p.side] += p.points;
      break;
    case 'safety':
      score[other(p.side)] += 2;
      break;
    case 'dtd':
      score[other(p.side)] += 6;
      break;
    case 'adjust':
      score[p.side] += p.delta;
      break;
  }
}

export function scoreOf(plays: Play[]): Record<Side, number> {
  const score = { home: 0, away: 0 };
  for (const p of plays) addPoints(score, p);
  return score;
}

/** Index 0 is period 1. Goes up to the highest period seen on any play. */
export function scoreByPeriod(plays: Play[]): Record<Side, number>[] {
  const last = plays.reduce((max, p) => Math.max(max, p.period), 0);
  return Array.from({ length: last }, (_, i) => scoreOf(plays.filter((p) => p.period === i + 1)));
}

/** The latest play that says anything about the ball; timeout, qb and adjust do not. */
function lastBallPlay(plays: Play[]): Play | undefined {
  for (let i = plays.length - 1; i >= 0; i--) {
    const p = plays[i];
    if (p && p.type !== 'timeout' && p.type !== 'qb' && p.type !== 'adjust') return p;
  }
  return undefined;
}

export function pendingXp(plays: Play[]): Side | null {
  const last = lastBallPlay(plays);
  if (last?.type === 'td') return last.side;
  if (last?.type === 'dtd') return other(last.side);
  return null;
}

export function possession(plays: Play[], first: Side | null): Side | null {
  const last = lastBallPlay(plays);
  if (!last) return first;
  switch (last.type) {
    case 'int':
    case 'xp':
    case 'safety':
      return other(last.side);
    default:
      // Includes td awaiting its xp (scorer keeps it) and dtd (the side that was scored on).
      return last.side;
  }
}

export function currentPeriod(plays: Play[]): number {
  return 1 + plays.filter((p) => p.type === 'period').length;
}

export function currentQb(plays: Play[], live: LiveState, side: Side): Who {
  let qb = live.startQb[side];
  for (const p of plays) {
    if (p.type === 'qb' && p.side === side) qb = p.r;
  }
  return qb;
}

/** Timeouts remaining in the current period. */
export function timeoutsLeft(plays: Play[], cfg: ClockConfig, side: Side): number {
  const period = currentPeriod(plays);
  const used = plays.filter((p) => p.type === 'timeout' && p.side === side && p.period === period).length;
  return Math.max(0, cfg.timeouts - used);
}

/** Odd periods start with `first`, even periods with the other side. */
export function nextPeriodSide(period: number, first: Side | null): Side {
  if (first === null) return 'home';
  return period % 2 === 1 ? first : other(first);
}

export function ordBetween(before: number | null, after: number | null): number {
  if (before === null) return after === null ? 1 : after - 1;
  return after === null ? before + 1 : (before + after) / 2;
}

export function canConfirm(stage: Stage, plays: Play[]): boolean {
  if (stage === 'rr') return true;
  const score = scoreOf(plays);
  return score.home !== score.away;
}
