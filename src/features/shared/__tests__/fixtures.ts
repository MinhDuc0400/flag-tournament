/** A four team tournament with its schedule, for the screen tests. */
import type { MatchView, OrganizerBundle } from '@/api/contract';
import { buildSchedule } from '@/domain/schedule';
import { defaultSetup, type Format, type Setup } from '@/domain/setup';
import { LEVELS } from '@/domain/statLevels';
import { DEFAULT_CLOCK, newPeriod } from '@/domain/clock';
import type { LiveState, Play, PlayRow } from '@/domain/types';

export const NAMES = ['Cá Mập', 'Sao Đỏ', 'Đại Bàng', 'Rồng Xanh'];

export function makeSetup(format: Format = 'rrFinal'): Setup {
  let n = 0;
  const base = defaultSetup(() => `t${++n}`, '2026-12-24');
  return {
    ...base,
    name: 'Giải mùa đông',
    format,
    thirdPlace: false,
    teams: base.teams.map((team, i) => ({
      ...team,
      name: NAMES[i]!,
      players: Array.from({ length: 5 }, (_, k) => ({
        id: `${team.id}-${k + 1}`,
        personId: null,
        name: `Người ${i + 1}${k + 1}`,
        jersey: String(k + 1),
        isQb: k === 0,
      })),
    })),
    referees: [
      { id: 'ref1', name: 'Anh Tài' },
      { id: 'ref2', name: 'Chị Lan' },
    ],
  };
}

export function makeBundle(format: Format = 'rrFinal'): OrganizerBundle {
  const setup = makeSetup(format);
  const matches: MatchView[] = buildSchedule(setup).map((seed) => ({
    ...seed,
    id: seed.key,
    homeId: seed.home.kind === 'team' ? seed.home.teamId : null,
    awayId: seed.away.kind === 'team' ? seed.away.teamId : null,
    refMainId: null,
    refSideId: null,
    status: 'scheduled',
    statsOverride: null,
    clockOverride: null,
    live: null,
    manual: null,
    plays: [],
    lastPushAt: null,
  }));
  return {
    id: 'x',
    rev: 1,
    setup,
    picks: [],
    matches,
    state: 'active',
    viewSlug: 'view-slug',
    tokens: Object.fromEntries(matches.map((m) => [m.id, `tok-${m.id}`])),
    held: [],
  };
}

export const rows = (...plays: Play[]): PlayRow[] =>
  plays.map((data, i) => ({ id: `p${i + 1}`, ord: i + 1, deleted: false, data }));

export const live: LiveState = {
  first: 'home',
  startQb: { home: 't1-1', away: 't2-1' },
  stats: LEVELS.basic,
  clock: DEFAULT_CLOCK,
  clockState: newPeriod(DEFAULT_CLOCK),
  breakUntil: null,
};

/** `bundle` with the match `id` changed. */
export function withMatch<B extends OrganizerBundle>(bundle: B, id: string, over: Partial<MatchView>): B {
  return { ...bundle, matches: bundle.matches.map((m) => (m.id === id ? { ...m, ...over } : m)) };
}

/** Every round robin match final with the given scores, in schedule order. */
export function playRoundRobin(bundle: OrganizerBundle, scores: [number, number][]): OrganizerBundle {
  return scores.reduce(
    (b, [home, away], i) => withMatch(b, `rr${i + 1}`, { status: 'final', manual: { home, away } }),
    bundle,
  );
}
