import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MVP,
  emptyLine,
  leaderboards,
  matchStats,
  mvpScore,
  points,
  tds,
  type BoardKey,
  type StatLine,
  type StatMatch,
} from '../stats';
import { LEVELS } from '../statLevels';
import type { ID, Play, Side } from '../types';

type Extra<T extends Play['type']> = Omit<Extract<Play, { type: T }>, 'type' | 'side' | 'period'>;
function mk<T extends Play['type']>(type: T, extra: Extra<T>, side: Side = 'home'): Play {
  return { type, side, period: 1, ...extra } as unknown as Play;
}

const line = (part: Partial<StatLine>): StatLine => ({ ...emptyLine(), ...part });
const stats = (...plays: Play[]) => Object.fromEntries(matchStats(plays));

describe('matchStats', () => {
  it('passing TD credits passer and receiver', () => {
    expect(stats(mk('td', { r: 'a', passer: 'q' }))).toEqual({
      q: line({ passTd: 1, completions: 1, attempts: 1 }),
      a: line({ catchTd: 1, catches: 1 }),
    });
  });

  it('rushing TD credits only the runner', () => {
    expect(stats(mk('td', { r: 'a', passer: 'none' }))).toEqual({
      a: line({ runTd: 1, runs: 1 }),
    });
  });

  it('TD by an unknown receiver still credits the passer', () => {
    expect(stats(mk('td', { r: null, passer: 'q' }))).toEqual({
      q: line({ passTd: 1, completions: 1, attempts: 1 }),
    });
  });

  it('TD from an unknown passer still credits the receiver with a catch TD', () => {
    expect(stats(mk('td', { r: 'a', passer: null }))).toEqual({
      a: line({ catchTd: 1, catches: 1 }),
    });
  });

  it('extra point credits the player who made it', () => {
    const s = matchStats([mk('xp', { points: 2, r: 'b' })]);
    expect(Object.fromEntries(s)).toEqual({ b: line({ xpPoints: 2 }) });
    expect(points(s.get('b') ?? emptyLine())).toBe(2);
  });

  it('missed extra point credits nobody', () => {
    expect(stats(mk('xp', { points: 0, r: 'b' }))).toEqual({});
  });

  it('catch credits receiver, passer and the flag puller', () => {
    expect(stats(mk('catch', { r: 'a', d: 'x', passer: 'q' }))).toEqual({
      a: line({ catches: 1 }),
      q: line({ completions: 1, attempts: 1 }),
      x: line({ pulls: 1 }),
    });
  });

  it('run credits runner and flag puller; out of bounds credits no puller', () => {
    expect(stats(mk('run', { r: 'a', d: 'x' }))).toEqual({
      a: line({ runs: 1 }),
      x: line({ pulls: 1 }),
    });
    expect(stats(mk('run', { r: 'a', d: 'out' }))).toEqual({ a: line({ runs: 1 }) });
  });

  it('pull credits the defender', () => {
    expect(stats(mk('pull', { d: 'x' }))).toEqual({ x: line({ pulls: 1 }) });
  });

  it('incomplete pass credits an attempt and a pass breakup', () => {
    expect(stats(mk('incomplete', { d: 'x', passer: 'q' }))).toEqual({
      q: line({ attempts: 1 }),
      x: line({ pbus: 1 }),
    });
    expect(stats(mk('incomplete', { d: 'none', passer: 'q' }))).toEqual({
      q: line({ attempts: 1 }),
    });
  });

  it('interception credits the defender and an attempt', () => {
    expect(stats(mk('int', { d: 'x', passer: 'q' }))).toEqual({
      x: line({ ints: 1 }),
      q: line({ attempts: 1 }),
    });
  });

  it('sack is not also a flag pull', () => {
    expect(stats(mk('sack', { d: 'x' }))).toEqual({ x: line({ sacks: 1 }) });
  });

  it('safety gives the defender 2 points', () => {
    expect(stats(mk('safety', { d: 'x' }))).toEqual({ x: line({ safetyPoints: 2 }) });
  });

  it('defensive TD from an interception', () => {
    expect(stats(mk('dtd', { d: 'x', fromInt: true, passer: 'q' }))).toEqual({
      x: line({ defTd: 1, ints: 1 }),
      q: line({ attempts: 1 }),
    });
  });

  it('defensive TD not from an interception leaves the passer alone', () => {
    expect(stats(mk('dtd', { d: 'x', fromInt: false, passer: 'q' }))).toEqual({
      x: line({ defTd: 1 }),
    });
  });

  it('sums plays per player and ignores plays with no player stats', () => {
    expect(
      stats(
        mk('sack', { d: 'x' }),
        mk('sack', { d: 'x' }),
        mk('sack', { d: null }),
        mk('adjust', { delta: 6, reason: 'r' }),
        mk('possession', {}),
        mk('timeout', {}),
        mk('qb', { r: 'q' }),
        mk('period', {}),
      ),
    ).toEqual({ x: line({ sacks: 2 }) });
  });
});

describe('derived values', () => {
  const l = line({ passTd: 2, catchTd: 1, runTd: 1, defTd: 1, xpPoints: 2, safetyPoints: 2 });

  it('counts TDs and points', () => {
    expect(tds(l)).toBe(3);
    expect(points(l)).toBe(22);
  });

  it('computes the MVP score', () => {
    const player = line({ passTd: 2, catchTd: 1, xpPoints: 2, pulls: 3, ints: 1 });
    expect(mvpScore(player, DEFAULT_MVP)).toBe(23);
  });

  it('applies every weight', () => {
    const all = line({
      passTd: 1,
      catchTd: 1,
      xpPoints: 1,
      safetyPoints: 2,
      ints: 1,
      sacks: 1,
      pulls: 1,
      pbus: 1,
    });
    const w = { passTd: 1, td: 10, point: 100, int: 1000, sack: 10000, pull: 100000, pbu: 1000000 };
    expect(mvpScore(all, w)).toBe(1111311);
  });
});

const teams: Record<ID, ID> = { a: 'A', b: 'A', c: 'A', x: 'B', y: 'B', z: 'C' };
const teamOf = (id: ID): ID => teams[id] ?? '?';
const match = (id: ID, plays: Play[], over: Partial<StatMatch> = {}): StatMatch => ({
  id,
  label: id,
  teamIds: ['A', 'B'],
  flags: LEVELS.light,
  manual: false,
  plays,
  ...over,
});
const times = (n: number, p: Play): Play[] => Array.from({ length: n }, () => p);
const boardsOf = (matches: StatMatch[], flags = LEVELS.light) =>
  leaderboards(matches, teamOf, flags, DEFAULT_MVP);
function board(matches: StatMatch[], key: BoardKey, flags = LEVELS.light) {
  const found = boardsOf(matches, flags).find((b) => b.key === key);
  if (!found) throw new Error(`no board ${key}`);
  return found;
}

describe('leaderboards', () => {
  it('ranks by value with shared ranks and a stable order', () => {
    const plays = [
      ...times(1, mk('pull', { d: 'a' })),
      ...times(3, mk('pull', { d: 'y' })),
      ...times(3, mk('pull', { d: 'x' })),
    ];
    const rows = board([match('m1', plays)], 'pull').rows;
    expect(rows.map((r) => [r.playerId, r.teamId, r.value, r.rank])).toEqual([
      ['x', 'B', 3, 1],
      ['y', 'B', 3, 1],
      ['a', 'A', 1, 3],
    ]);
  });

  it('leaves out players whose value is zero or negative', () => {
    const m = match('m1', [mk('pull', { d: 'x' }), mk('sack', { d: 'y' })]);
    expect(board([m], 'pull').rows.map((r) => r.playerId)).toEqual(['x']);
    const negative = leaderboards([m], teamOf, LEVELS.light, { ...DEFAULT_MVP, pull: -1 });
    expect(negative.find((b) => b.key === 'mvp')?.rows.map((r) => r.playerId)).toEqual(['y']);
  });

  it('keeps board order and drops boards the tournament does not record', () => {
    expect(boardsOf([]).map((b) => b.key)).toEqual(['passTd', 'td', 'points', 'pull', 'int', 'sack', 'mvp']);
    expect(boardsOf([], LEVELS.points).map((b) => b.key)).toEqual(['passTd', 'td', 'points', 'mvp']);
    const all = ['passTd', 'td', 'catch', 'points', 'pull', 'int', 'sack', 'mvp'];
    expect(boardsOf([], LEVELS.basic).map((b) => b.key)).toEqual(all);
    expect(boardsOf([], LEVELS.full).map((b) => b.key)).toEqual(all);
  });

  it('lists manual matches as missing everywhere but still counts their plays', () => {
    const boards = boardsOf([match('m1', [mk('pull', { d: 'x' })], { manual: true })]);
    for (const b of boards) expect(b.missing).toEqual(['m1']);
    const pull = boards.find((b) => b.key === 'pull');
    expect(pull?.rows).toMatchObject([{ playerId: 'x', value: 1, perMatch: 0 }]);
  });

  it('lists points-level matches as missing for defensive boards and MVP', () => {
    const matches = [match('m1', []), match('m2', [], { flags: LEVELS.points })];
    const missing = Object.fromEntries(boardsOf(matches).map((b) => [b.key, b.missing]));
    expect(missing).toEqual({
      passTd: [],
      td: [],
      points: [],
      pull: ['m2'],
      int: ['m2'],
      sack: ['m2'],
      mvp: ['m2'],
    });
  });

  it('lists missing matches in input order', () => {
    const matches = [match('m2', [], { manual: true }), match('m3', []), match('m1', [], { manual: true })];
    expect(board(matches, 'td').missing).toEqual(['m2', 'm1']);
  });

  it('averages over the team matches that record the stat', () => {
    const pull = mk('pull', { d: 'x' });
    const matches = [
      match('m1', times(3, pull)),
      match('m2', [pull]),
      match('m3', times(2, pull), { manual: true }),
      match('other', [], { teamIds: ['A', 'C'] }),
    ];
    const b = board(matches, 'pull');
    expect(b.rows).toMatchObject([{ value: 6, perMatch: 2, line: line({ pulls: 6 }) }]);
    expect(b.missing).toEqual(['m3']);
  });

  it('averages the MVP score over matches that record every tournament stat', () => {
    const td = mk('td', { r: 'a', passer: 'none' });
    const matches = [match('m1', [td]), match('m2', times(2, td), { flags: LEVELS.points })];
    expect(board(matches, 'mvp').rows).toMatchObject([{ value: 18, perMatch: 6 }]);
    expect(board(matches, 'td').rows).toMatchObject([{ value: 3, perMatch: 1.5 }]);
  });

  it('counts catches, TD catches included, from the matches that record them', () => {
    const caught = mk('catch', { r: 'a', d: 'out', passer: 'b' });
    const passTd = mk('td', { r: 'a', passer: 'b' });
    const xp = mk('xp', { points: 1, r: 'a' });
    const matches = [
      match('basic', [caught, passTd, xp], { flags: LEVELS.basic }),
      match('light', [passTd], { flags: LEVELS.light }),
      match('typed', [caught], { flags: LEVELS.basic, manual: true }),
    ];
    const b = board(matches, 'catch', LEVELS.basic);
    expect(b.rows).toMatchObject([{ playerId: 'a', value: 2, perMatch: 2 }]);
    expect(b.missing).toEqual(['light', 'typed']);
  });

  it('leaves a player whose catches were all unrecorded off the catches board', () => {
    const passTd = mk('td', { r: 'a', passer: 'b' });
    expect(board([match('m1', [passTd])], 'catch', LEVELS.basic).rows).toEqual([]);
  });

  it('does not miss a match for the MVP over catches or incompletions', () => {
    const matches = [match('m1', [])];
    expect(board(matches, 'mvp', LEVELS.basic).missing).toEqual([]);
    // Without breakups the full tournament lacks a number the MVP score uses.
    expect(board(matches, 'mvp', LEVELS.full).missing).toEqual(['m1']);
    expect(board([match('m2', [], { flags: LEVELS.basic })], 'mvp', LEVELS.full).missing).toEqual(['m2']);
  });

  it('scores the MVP the same whatever the tournament records', () => {
    const plays = [mk('catch', { r: 'a', d: 'x', passer: 'b' }), mk('td', { r: 'a', passer: 'b' })];
    const values = [LEVELS.light, LEVELS.basic].map((flags) =>
      board([match('m1', plays, { flags })], 'mvp', flags).rows.map((r) => [r.playerId, r.value]),
    );
    expect(values[1]).toEqual(values[0]);
    expect(values[0]).toEqual([
      ['a', 6],
      ['b', 4],
      ['x', 1],
    ]);
  });
});
