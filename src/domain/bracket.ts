import type { SlotRef } from './schedule';
import type { standings } from './standings';
import type { ID, MatchStatus, Side, Stage } from './types';

export interface BracketMatch {
  id: ID;
  key: string;
  stage: Stage;
  status: MatchStatus;
  home: SlotRef;
  away: SlotRef;
  homeId: ID | null;
  awayId: ID | null;
  score: Record<Side, number> | null; // set when 'final'
}
type Table = ReturnType<typeof standings>;
type Pair = { homeId: ID | null; awayId: ID | null };

const RR_MATCHES = 6;

function roundRobinDone(ms: BracketMatch[]): boolean {
  const rr = ms.filter((m) => m.stage === 'rr');
  return rr.length === RR_MATCHES && rr.every((m) => m.status === 'final');
}

/** Null until the match is final with a winner. */
function outcome(m: BracketMatch | undefined): { winner: ID | null; loser: ID | null } | null {
  if (!m || m.status !== 'final' || !m.score || m.score.home === m.score.away) return null;
  return m.score.home > m.score.away
    ? { winner: m.homeId, loser: m.awayId }
    : { winner: m.awayId, loser: m.homeId };
}

/**
 * Whether the teams filling `ranks` are the same however the ties are broken:
 * every tied group must be wholly inside or wholly outside those positions.
 */
function ranksDetermined(ranks: number[], table: Table): boolean {
  return ranks.every((rank) => {
    const shared = table.rows[rank - 1]?.rank;
    return table.rows.every((row, i) => row.rank !== shared || ranks.includes(i + 1));
  });
}

/** The teams that should be playing `match`, as far as results settle it. */
function expectedPair(match: BracketMatch, ms: BracketMatch[], table: Table): Pair {
  const ranks = [match.home, match.away].flatMap((s) => (s.kind === 'rank' ? [s.rank] : []));
  const ranked = roundRobinDone(ms) && ranksDetermined(ranks, table);
  const teamIn = (slot: SlotRef): ID | null => {
    switch (slot.kind) {
      case 'team':
        return slot.teamId;
      case 'rank':
        return ranked ? (table.rows[slot.rank - 1]?.teamId ?? null) : null;
      default:
        return outcome(ms.find((m) => m.key === slot.matchKey))?.[slot.kind] ?? null;
    }
  };
  return { homeId: teamIn(match.home), awayId: teamIn(match.away) };
}

/** New pairings for the matches that have not started and need one. */
export function resolvePairings(ms: BracketMatch[], table: Table): ({ id: ID } & Pair)[] {
  return ms.flatMap((m) => {
    if (m.status !== 'scheduled') return [];
    const { homeId, awayId } = expectedPair(m, ms, table);
    return homeId === m.homeId && awayId === m.awayId ? [] : [{ id: m.id, homeId, awayId }];
  });
}

/** Started matches whose teams are no longer the right ones. Home/away order is ignored. */
export function pairingConflicts(ms: BracketMatch[], table: Table): ID[] {
  return ms
    .filter((m) => {
      if (m.status === 'scheduled') return false;
      const { homeId, awayId } = expectedPair(m, ms, table);
      const same =
        (homeId === m.homeId && awayId === m.awayId) || (homeId === m.awayId && awayId === m.homeId);
      return !same;
    })
    .map((m) => m.id);
}

/** Null while the tournament is unfinished. */
export function finalRanking(
  ms: BracketMatch[],
  table: Table,
  teamIds: ID[],
): { teamId: ID; rank: number }[] | null {
  if (ms.length === 0 || ms.some((m) => m.status !== 'final')) return null;
  const final = ms.find((m) => m.stage === 'final');
  if (!final) {
    return roundRobinDone(ms) ? table.rows.map(({ teamId, rank }) => ({ teamId, rank })) : null;
  }

  const ranking: { teamId: ID; rank: number }[] = [];
  const place = (match: BracketMatch, rank: number): boolean => {
    const result = outcome(match);
    if (!result || result.winner === null || result.loser === null) return false;
    ranking.push({ teamId: result.winner, rank }, { teamId: result.loser, rank: rank + 1 });
    return true;
  };
  if (!place(final, 1)) return null;

  const third = ms.find((m) => m.stage === 'third');
  if (third) return place(third, 3) ? ranking : null;

  const rest = table.rows.filter(
    (row) => teamIds.includes(row.teamId) && !ranking.some((r) => r.teamId === row.teamId),
  );
  // Semi final losers share third; after a round robin the table separates them.
  const semis = ms.some((m) => m.stage === 'semi');
  for (const row of rest) {
    const better = semis ? 0 : rest.filter((other) => other.rank < row.rank).length;
    ranking.push({ teamId: row.teamId, rank: 3 + better });
  }
  return ranking;
}
