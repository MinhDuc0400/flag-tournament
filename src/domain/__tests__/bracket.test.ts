import { describe, expect, it } from 'vitest';
import { finalRanking, pairingConflicts, resolvePairings, type BracketMatch } from '../bracket';
import { buildSchedule, type SlotRef } from '../schedule';
import { defaultSetup, type Format } from '../setup';
import { standings, type Result } from '../standings';

const PTS = { win: 3, draw: 1, loss: 0 };
const TEAMS = ['A', 'B', 'C', 'D'];

function matches(format: Format = 'rrFinal', thirdPlace = true): BracketMatch[] {
  let n = 0;
  const s = defaultSetup(() => `id${++n}`, '2026-12-23');
  s.teams.forEach((t, i) => (t.id = TEAMS[i]!));
  const teamOf = (r: SlotRef) => (r.kind === 'team' ? r.teamId : null);
  return buildSchedule({ ...s, format, thirdPlace }).map((m) => ({
    id: m.key,
    key: m.key,
    stage: m.stage,
    status: 'scheduled',
    home: m.home,
    away: m.away,
    homeId: teamOf(m.home),
    awayId: teamOf(m.away),
    score: null,
  }));
}

function finish(ms: BracketMatch[], key: string, home: number, away: number): void {
  const m = ms.find((x) => x.key === key)!;
  m.status = 'final';
  m.score = { home, away };
}

function tableOf(ms: BracketMatch[], picks: string[][] = []) {
  const results: Result[] = ms
    .filter((m) => m.stage === 'rr' && m.status === 'final')
    .map((m) => ({ homeId: m.homeId!, awayId: m.awayId!, ...m.score! }));
  return standings(TEAMS, results, PTS, picks);
}

const resolve = (ms: BracketMatch[]) => resolvePairings(ms, tableOf(ms));
const conflicts = (ms: BracketMatch[]) => pairingConflicts(ms, tableOf(ms));
const ranking = (ms: BracketMatch[]) => finalRanking(ms, tableOf(ms), TEAMS);

function apply(ms: BracketMatch[]): void {
  for (const change of resolve(ms))
    Object.assign(
      ms.find((m) => m.id === change.id)!,
      change,
    );
}

type Score = [number, number];
// Order: AB, CD, AC, BD, AD, BC
function playRr(ms: BracketMatch[], scores: Score[]): void {
  scores.forEach(([h, a], i) => finish(ms, `rr${i + 1}`, h, a));
}
/** A > B > C > D */
const CLEAR: Score[] = [
  [6, 0],
  [6, 0],
  [6, 0],
  [6, 0],
  [6, 0],
  [6, 0],
];

const pair = (id: string, homeId: string | null, awayId: string | null) => ({ id, homeId, awayId });

describe('rank pairings', () => {
  it('stay empty until all six matches are final, and empty again after a reopen', () => {
    const ms = matches();
    playRr(ms, CLEAR.slice(0, 5));
    expect(resolve(ms)).toEqual([]);
    finish(ms, 'rr6', 6, 0);
    expect(resolve(ms)).toEqual([pair('final', 'A', 'B'), pair('third', 'C', 'D')]);
    apply(ms);
    expect(resolve(ms)).toEqual([]);
    ms[5]!.status = 'review';
    ms[5]!.score = null;
    expect(resolve(ms)).toEqual([pair('final', null, null), pair('third', null, null)]);
  });

  // Every draw is 0-0 unless a score says otherwise.
  it.each<[string, Score[], string[][], ReturnType<typeof pair>[]]>([
    [
      'tie at 1-2 fills both',
      [
        [0, 0],
        [6, 0],
        [6, 0],
        [6, 0],
        [6, 0],
        [6, 0],
      ],
      [['A', 'B']],
      [pair('final', 'A', 'B'), pair('third', 'C', 'D')],
    ],
    [
      'tie at 3-4 fills both',
      [
        [6, 0],
        [0, 0],
        [6, 0],
        [6, 0],
        [6, 0],
        [6, 0],
      ],
      [['C', 'D']],
      [pair('final', 'A', 'B'), pair('third', 'C', 'D')],
    ],
    [
      'tie at 2-3 fills neither',
      [
        [6, 0],
        [6, 0],
        [6, 0],
        [6, 0],
        [6, 0],
        [0, 0],
      ],
      [['B', 'C']],
      [],
    ],
    [
      'tie at 1-3 fills neither',
      [
        [0, 0],
        [6, 0],
        [0, 0],
        [6, 0],
        [6, 0],
        [0, 0],
      ],
      [['A', 'B', 'C']],
      [],
    ],
    [
      'tie at 2-4 fills neither',
      [
        [6, 0],
        [0, 0],
        [6, 0],
        [0, 0],
        [6, 0],
        [0, 0],
      ],
      [['B', 'C', 'D']],
      [],
    ],
    [
      'tie at 1-4 fills neither',
      [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      [TEAMS],
      [],
    ],
  ])('%s', (_name, scores, unresolved, expected) => {
    const ms = matches();
    playRr(ms, scores);
    expect(tableOf(ms).unresolved).toEqual(unresolved);
    expect(resolve(ms)).toEqual(expected);
  });

  it('fills once the organiser picks an order', () => {
    const ms = matches();
    playRr(
      ms,
      CLEAR.map((s, i): Score => (i === 5 ? [0, 0] : s)),
    );
    expect(resolvePairings(ms, tableOf(ms, [['C', 'B']]))).toEqual([
      pair('final', 'A', 'C'),
      pair('third', 'B', 'D'),
    ]);
  });
});

describe('correcting an old match', () => {
  function edited(finalStatus: BracketMatch['status']): BracketMatch[] {
    const ms = matches();
    playRr(ms, CLEAR);
    apply(ms);
    ms[6]!.status = finalStatus;
    finish(ms, 'rr1', 0, 30); // B now beats A
    return ms;
  }

  it('updates a pairing that has not started', () => {
    const ms = edited('scheduled');
    expect(resolve(ms)).toEqual([pair('final', 'B', 'A')]);
    expect(conflicts(ms)).toEqual([]);
  });

  it('does not report a mere home/away swap on a started match', () => {
    const ms = edited('live');
    expect(resolve(ms)).toEqual([]);
    expect(conflicts(ms)).toEqual([]);
  });

  it.each(['live', 'review', 'final'] as const)('reports a %s match with other teams', (status) => {
    const ms = matches();
    playRr(ms, CLEAR);
    apply(ms);
    ms[6]!.status = status;
    finish(ms, 'rr6', 0, 60); // C beats B
    finish(ms, 'rr4', 0, 6); // D beats B
    expect(conflicts(ms)).toEqual(['final']);
    expect(resolve(ms).map((c) => c.id)).toEqual(['third']);
  });

  it('reports a started match whose pairing is no longer determined', () => {
    const ms = matches();
    playRr(ms, CLEAR);
    apply(ms);
    ms[6]!.status = 'live';
    ms[5]!.status = 'review';
    ms[5]!.score = null;
    expect(conflicts(ms)).toEqual(['final']);
  });
});

describe('semi finals', () => {
  it('fills each side of the next round as each semi ends', () => {
    const ms = matches('semiFinal');
    expect(resolve(ms)).toEqual([]);
    finish(ms, 'sf1', 6, 12); // D beats A
    expect(resolve(ms)).toEqual([pair('final', 'D', null), pair('third', 'A', null)]);
    apply(ms);
    finish(ms, 'sf2', 12, 6); // B beats C
    expect(resolve(ms)).toEqual([pair('final', 'D', 'B'), pair('third', 'A', 'C')]);
  });

  it('does not advance anyone from a level semi', () => {
    const ms = matches('semiFinal');
    finish(ms, 'sf1', 6, 6);
    expect(resolve(ms)).toEqual([]);
  });

  it('reports a started final after a semi result flips', () => {
    const ms = matches('semiFinal');
    finish(ms, 'sf1', 12, 0);
    finish(ms, 'sf2', 12, 0);
    apply(ms);
    ms.find((m) => m.key === 'final')!.status = 'live';
    finish(ms, 'sf1', 0, 12);
    expect(conflicts(ms)).toEqual(['final']);
  });
});

describe('finalRanking', () => {
  const ranks = (...rows: [string, number][]) => rows.map(([teamId, rank]) => ({ teamId, rank }));

  it('is null until the round robin is complete, then follows the table', () => {
    const ms = matches('rr');
    playRr(ms, CLEAR.slice(0, 5));
    expect(ranking(ms)).toBeNull();
    finish(ms, 'rr6', 0, 0);
    expect(ranking(ms)).toEqual(ranks(['A', 1], ['B', 2], ['C', 2], ['D', 4]));
  });

  it('follows the final and third place match', () => {
    const ms = matches();
    playRr(ms, CLEAR);
    apply(ms);
    finish(ms, 'final', 0, 6);
    expect(ranking(ms)).toBeNull();
    finish(ms, 'third', 0, 6);
    expect(ranking(ms)).toEqual(ranks(['B', 1], ['A', 2], ['D', 3], ['C', 4]));
  });

  it('takes places 3 and 4 from the table without a third place match', () => {
    const ms = matches('rrFinal', false);
    playRr(ms, CLEAR);
    apply(ms);
    finish(ms, 'final', 0, 6);
    expect(ranking(ms)).toEqual(ranks(['B', 1], ['A', 2], ['C', 3], ['D', 4]));
  });

  it('shares place 3 when the table cannot separate the rest', () => {
    const ms = matches('rrFinal', false);
    playRr(
      ms,
      CLEAR.map((s, i): Score => (i === 1 ? [0, 0] : s)),
    );
    apply(ms);
    finish(ms, 'final', 6, 0);
    expect(ranking(ms)).toEqual(ranks(['A', 1], ['B', 2], ['C', 3], ['D', 3]));
  });

  it('gives both semi losers place 3 without a third place match', () => {
    const ms = matches('semiFinal', false);
    finish(ms, 'sf1', 12, 0);
    finish(ms, 'sf2', 12, 0);
    apply(ms);
    expect(ranking(ms)).toBeNull();
    finish(ms, 'final', 0, 6);
    expect(ranking(ms)).toEqual(ranks(['B', 1], ['A', 2], ['C', 3], ['D', 3]));
  });

  it('is null while the final is level', () => {
    const ms = matches('semiFinal', false);
    finish(ms, 'sf1', 12, 0);
    finish(ms, 'sf2', 12, 0);
    apply(ms);
    finish(ms, 'final', 6, 6);
    expect(ranking(ms)).toBeNull();
  });
});
