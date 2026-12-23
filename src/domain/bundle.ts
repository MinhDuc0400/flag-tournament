/** Everything the client and server compute from one tournament's data. */
import { t } from '../i18n/vi';
import type { BracketMatch } from './bracket';
import { activePlays, scoreOf } from './play';
import type { SlotRef } from './schedule';
import type { Setup } from './setup';
import { standings, type Result } from './standings';
import { leaderboards, type Board, type StatMatch } from './stats';
import type {
  ClockConfig,
  ID,
  LiveState,
  MatchStatus,
  Play,
  PlayRow,
  Side,
  Stage,
  StatFlags,
  Who,
} from './types';

export interface MatchView {
  id: ID;
  key: string;
  stage: Stage;
  round: number;
  field: 1 | 2;
  ord: number;
  startTime: string;
  home: SlotRef;
  away: SlotRef;
  homeId: ID | null;
  awayId: ID | null;
  refMainId: ID | null;
  refSideId: ID | null;
  status: MatchStatus;
  statsOverride: StatFlags | null;
  clockOverride: ClockConfig | null;
  live: LiveState | null;
  manual: { home: number; away: number } | null;
  plays: PlayRow[];
  lastPushAt: string | null;
}
export interface Bundle {
  id: ID;
  rev: number;
  setup: Setup;
  picks: ID[][];
  matches: MatchView[];
}

export function matchScore(m: MatchView): Record<Side, number> {
  return m.manual ?? scoreOf(activePlays(m.plays));
}

/** Ids of players who have plays or started a match as quarterback: they can no longer be removed. */
export function usedPlayers(matches: Pick<MatchView, 'plays' | 'live'>[]): Set<ID> {
  const used = new Set<ID>();
  for (const play of matches.flatMap((m) => activePlays(m.plays))) {
    for (const key of ['r', 'd', 'passer'] as const) {
      const who = (play as Partial<Record<typeof key, string | null>>)[key];
      if (who) used.add(who);
    }
  }
  for (const m of matches) {
    for (const qb of Object.values(m.live?.startQb ?? {})) {
      if (qb) used.add(qb);
    }
  }
  return used;
}

/** What the scorer started with wins over the match override, which wins over the setup. */
export function effectiveFlags(b: Bundle, m: MatchView): StatFlags {
  return m.live?.stats ?? m.statsOverride ?? b.setup.stats;
}

export function effectiveClock(b: Bundle, m: MatchView): ClockConfig {
  return m.live?.clock ?? m.clockOverride ?? b.setup.clock;
}

/** Finished matches whose two teams are both known and still in the tournament. */
function finished(b: Bundle): { match: MatchView; teamIds: [ID, ID] }[] {
  const known = new Set(b.setup.teams.map((team) => team.id));
  return b.matches.flatMap((match) => {
    const { status, homeId, awayId } = match;
    if (status !== 'final' || !homeId || !awayId || !known.has(homeId) || !known.has(awayId)) return [];
    return [{ match, teamIds: [homeId, awayId] as [ID, ID] }];
  });
}

export function tableOf(b: Bundle): ReturnType<typeof standings> {
  const results: Result[] = finished(b)
    .filter(({ match }) => match.stage === 'rr')
    .map(({ match, teamIds: [homeId, awayId] }) => ({ homeId, awayId, ...matchScore(match) }));
  return standings(
    b.setup.teams.map((team) => team.id),
    results,
    b.setup.standingPoints,
    b.picks,
  );
}

export function bracketOf(b: Bundle): BracketMatch[] {
  return b.matches.map((m) => ({
    id: m.id,
    key: m.key,
    stage: m.stage,
    status: m.status,
    home: m.home,
    away: m.away,
    homeId: m.homeId,
    awayId: m.awayId,
    score: m.status === 'final' ? matchScore(m) : null,
  }));
}

export function matchLabel(m: MatchView): string {
  return m.stage === 'rr' ? t.match.label(m.round, m.field) : t.match[m.stage];
}

/** Replaces players who are no longer on a roster with "unknown". */
function withKnownPlayers(p: Play, known: (id: ID) => boolean): Play {
  const keep = <T extends Who>(who: T): T | null =>
    who === null || who === 'out' || who === 'none' || known(who) ? who : null;
  const copy = { ...p };
  if ('r' in copy && copy.type !== 'qb') copy.r = keep(copy.r);
  if ('d' in copy) copy.d = keep(copy.d);
  if ('passer' in copy) copy.passer = keep(copy.passer);
  return copy;
}

export function boardsOf(b: Bundle): Board[] {
  const teamByPlayer = new Map<ID, ID>(
    b.setup.teams.flatMap((team) => team.players.map((p) => [p.id, team.id] as const)),
  );
  const known = (id: ID): boolean => teamByPlayer.has(id);
  const matches: StatMatch[] = finished(b).map(({ match, teamIds }) => ({
    id: match.id,
    label: matchLabel(match),
    teamIds,
    flags: effectiveFlags(b, match),
    manual: match.manual !== null,
    plays: activePlays(match.plays).map((p) => withKnownPlayers(p, known)),
  }));
  return leaderboards(
    matches,
    // Only known players reach the boards.
    (id) => teamByPlayer.get(id) ?? '',
    b.setup.stats,
    b.setup.mvp,
  );
}
