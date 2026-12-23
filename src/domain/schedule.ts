import type { Setup } from './setup';
import type { ID, Stage } from './types';

export type SlotRef =
  | { kind: 'team'; teamId: ID }
  | { kind: 'rank'; rank: 1 | 2 | 3 | 4 }
  | { kind: 'winner' | 'loser'; matchKey: string };

export interface MatchSeed {
  key: string;
  stage: Stage;
  round: number;
  field: 1 | 2;
  ord: number;
  startTime: string;
  home: SlotRef;
  away: SlotRef;
}

type Pairing = Pick<MatchSeed, 'key' | 'stage' | 'home' | 'away'>;

// Seed indexes; consecutive pairs can be played at the same time.
const ROUND_ROBIN: [number, number][] = [
  [0, 1],
  [2, 3],
  [0, 2],
  [1, 3],
  [0, 3],
  [1, 2],
];
const SEMIS: [number, number][] = [
  [0, 3],
  [1, 2],
];

function teamPairings(s: Setup, pairs: [number, number][], key: string, stage: Stage): Pairing[] {
  const slot = (seed: number): SlotRef => {
    const team = s.teams[seed];
    if (!team) throw new Error(`A schedule needs 4 teams, got ${s.teams.length}`);
    return { kind: 'team', teamId: team.id };
  };
  return pairs.map(([home, away], i) => ({
    key: `${key}${i + 1}`,
    stage,
    home: slot(home),
    away: slot(away),
  }));
}

/** The final and, when played, the third place match; final first. */
function deciders(s: Setup): Pairing[] {
  const semi = s.format === 'semiFinal';
  const final: Pairing = {
    key: 'final',
    stage: 'final',
    home: semi ? { kind: 'winner', matchKey: 'sf1' } : { kind: 'rank', rank: 1 },
    away: semi ? { kind: 'winner', matchKey: 'sf2' } : { kind: 'rank', rank: 2 },
  };
  const third: Pairing = {
    key: 'third',
    stage: 'third',
    home: semi ? { kind: 'loser', matchKey: 'sf1' } : { kind: 'rank', rank: 3 },
    away: semi ? { kind: 'loser', matchKey: 'sf2' } : { kind: 'rank', rank: 4 },
  };
  if (!s.thirdPlace) return [final];
  // On one field the final closes the day.
  return s.fields === 1 ? [third, final] : [final, third];
}

function timeAfter(start: string, minutes: number): string {
  const [h = 0, m = 0] = start.split(':').map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function buildSchedule(s: Setup): MatchSeed[] {
  const first =
    s.format === 'semiFinal'
      ? teamPairings(s, SEMIS, 'sf', 'semi')
      : teamPairings(s, ROUND_ROBIN, 'rr', 'rr');
  const all = s.format === 'rr' ? first : [...first, ...deciders(s)];

  // Every stage before the deciders has an even number of matches, so filling
  // fields in order never puts a decider in the same round as an earlier match.
  return all.map((match, i) => {
    const round = Math.floor(i / s.fields) + 1;
    return {
      ...match,
      round,
      field: s.fields === 2 && i % 2 === 1 ? 2 : 1,
      ord: i + 1,
      startTime: timeAfter(s.startTime, (round - 1) * s.slotMin),
    };
  });
}

/** Referees booked on more than one match of the same round. */
export function refConflicts(
  ms: { id: ID; round: number; refMainId: ID | null; refSideId: ID | null }[],
): { refId: ID; matchIds: ID[] }[] {
  const booked = new Map<string, { refId: ID; matchIds: ID[] }>();
  for (const m of ms) {
    for (const refId of new Set([m.refMainId, m.refSideId])) {
      if (refId === null) continue;
      const key = JSON.stringify([m.round, refId]);
      const entry = booked.get(key) ?? { refId, matchIds: [] };
      entry.matchIds.push(m.id);
      booked.set(key, entry);
    }
  }
  return [...booked.values()].filter((b) => b.matchIds.length > 1);
}

function sameSlot(a: SlotRef, b: SlotRef): boolean {
  if (a.kind === 'team') return b.kind === 'team' && a.teamId === b.teamId;
  if (a.kind === 'rank') return b.kind === 'rank' && a.rank === b.rank;
  return b.kind === a.kind && a.matchKey === b.matchKey;
}

/**
 * Whether the existing matches no longer suit this setup: format, third place, seeds or number of fields
 * changed since. Times and order are left out: the organizer edits those per match.
 */
export function scheduleOutdated(
  s: Setup,
  matches: Pick<MatchSeed, 'key' | 'home' | 'away' | 'field' | 'round'>[],
): boolean {
  if (matches.length === 0) return false;
  if (s.fields === 1 && matches.some((m) => m.field === 2)) return true;
  // One match a round: it was made for a single field.
  if (s.fields === 2 && new Set(matches.map((m) => m.round)).size === matches.length) return true;
  const expected = buildSchedule(s);
  if (expected.length !== matches.length) return true;
  const byKey = new Map(matches.map((m) => [m.key, m]));
  return expected.some((seed) => {
    const match = byKey.get(seed.key);
    return !match || !sameSlot(seed.home, match.home) || !sameSlot(seed.away, match.away);
  });
}
