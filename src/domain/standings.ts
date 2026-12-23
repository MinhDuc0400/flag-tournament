import type { StandingPoints } from './setup';
import type { ID } from './types';

export interface Result {
  homeId: ID;
  awayId: ID;
  home: number;
  away: number;
}
export interface StandingRow {
  teamId: ID;
  rank: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  pf: number;
  pa: number;
  diff: number;
  pts: number;
}
type Totals = Omit<StandingRow, 'rank'>;

function totalsFor(teamId: ID, results: Result[], pts: StandingPoints): Totals {
  const t = { teamId, played: 0, won: 0, drawn: 0, lost: 0, pf: 0, pa: 0, diff: 0, pts: 0 };
  for (const r of results) {
    if (r.homeId !== teamId && r.awayId !== teamId) continue;
    const [own, their] = r.homeId === teamId ? [r.home, r.away] : [r.away, r.home];
    t.played += 1;
    t.pf += own;
    t.pa += their;
    if (own > their) t.won += 1;
    else if (own < their) t.lost += 1;
    else t.drawn += 1;
  }
  t.diff = t.pf - t.pa;
  t.pts = t.won * pts.win + t.drawn * pts.draw + t.lost * pts.loss;
  return t;
}

/** Groups of equal value, highest value first; the order inside a group is kept. */
function split(group: Totals[], value: (t: Totals) => number): Totals[][] {
  const byValue = new Map<number, Totals[]>();
  for (const t of group) {
    const v = value(t);
    byValue.set(v, [...(byValue.get(v) ?? []), t]);
  }
  return [...byValue].sort(([a], [b]) => b - a).map(([, teams]) => teams);
}

/** Splits teams level on points into ordered blocks; a block of several is a tie. */
function breakTie(group: Totals[], results: Result[], pts: StandingPoints): Totals[][] {
  if (group.length < 2) return [group];
  const ids = new Set(group.map((t) => t.teamId));
  const between = results.filter((r) => ids.has(r.homeId) && ids.has(r.awayId));
  const criteria: ((t: Totals) => number)[] = [
    (t) => totalsFor(t.teamId, between, pts).pts,
    (t) => t.diff,
    (t) => t.pf,
  ];
  for (const criterion of criteria) {
    const parts = split(group, criterion);
    // Each smaller group starts again from head to head.
    if (parts.length > 1) return parts.flatMap((part) => breakTie(part, results, pts));
  }
  return [group];
}

const isSameSet = (pick: ID[], block: Totals[]): boolean =>
  pick.length === block.length && block.every((t) => pick.includes(t.teamId));

/** `picks` are the organiser's orders for ties that the criteria cannot break. */
export function standings(
  teamIds: ID[],
  results: Result[],
  pts: StandingPoints,
  picks: ID[][],
): { rows: StandingRow[]; unresolved: ID[][] } {
  const totals = teamIds.map((id) => totalsFor(id, results, pts));
  const blocks = split(totals, (t) => t.pts).flatMap((group) => breakTie(group, results, pts));

  const rows: StandingRow[] = [];
  const unresolved: ID[][] = [];
  for (const block of blocks) {
    // The latest pick for the same teams wins.
    const pick = [...picks].reverse().find((p) => isSameSet(p, block));
    if (block.length > 1 && pick) {
      const order = [...block].sort((a, b) => pick.indexOf(a.teamId) - pick.indexOf(b.teamId));
      for (const t of order) rows.push({ ...t, rank: rows.length + 1 });
    } else {
      const rank = rows.length + 1;
      for (const t of block) rows.push({ ...t, rank });
      if (block.length > 1) unresolved.push(block.map((t) => t.teamId));
    }
  }
  return { rows, unresolved };
}
