import { describe, expect, it } from 'vitest';
import { standings, type Result } from '../standings';

const PTS = { win: 3, draw: 1, loss: 0 };
const TEAMS = ['A', 'B', 'C', 'D'];

const r = (homeId: string, awayId: string, home: number, away: number): Result => ({
  homeId,
  awayId,
  home,
  away,
});
const order = (results: Result[], picks: string[][] = []) => {
  const t = standings(TEAMS, results, PTS, picks);
  return { ids: t.rows.map((row) => row.teamId), ranks: t.rows.map((row) => row.rank), t };
};
const allDraw = [
  r('A', 'B', 0, 0),
  r('C', 'D', 0, 0),
  r('A', 'C', 0, 0),
  r('B', 'D', 0, 0),
  r('A', 'D', 0, 0),
  r('B', 'C', 0, 0),
];

describe('standings', () => {
  it('counts each column', () => {
    const t = standings(TEAMS, [r('A', 'B', 12, 6), r('C', 'A', 6, 6)], PTS, []);
    expect(t.rows.find((row) => row.teamId === 'A')).toEqual({
      teamId: 'A',
      rank: 1,
      played: 2,
      won: 1,
      drawn: 1,
      lost: 0,
      pf: 18,
      pa: 12,
      diff: 6,
      pts: 4,
    });
  });

  it('puts the head to head winner above a better point difference', () => {
    const { ids, t } = order([
      r('B', 'A', 7, 6), // B beats A
      r('A', 'C', 30, 0),
      r('A', 'D', 30, 0),
      r('B', 'C', 7, 6),
      r('D', 'B', 7, 6),
      r('C', 'D', 7, 6),
    ]);
    expect(ids.slice(0, 2)).toEqual(['B', 'A']);
    expect(t.unresolved).toEqual([]);
  });

  it('falls to point difference when three teams beat each other', () => {
    const { ids, ranks } = order([
      r('A', 'B', 6, 0),
      r('B', 'C', 12, 0),
      r('C', 'A', 18, 0),
      r('A', 'D', 6, 0),
      r('B', 'D', 6, 0),
      r('C', 'D', 6, 0),
    ]);
    // diffs: A -6, B +12, C +12; B and C are level, and B beat C
    expect(ids).toEqual(['B', 'C', 'A', 'D']);
    expect(ranks).toEqual([1, 2, 3, 4]);
  });

  it('splits on points scored when difference is level', () => {
    const { ids } = order([r('A', 'B', 6, 6), r('C', 'D', 12, 12), ...allDraw.slice(2)]);
    expect(ids).toEqual(['C', 'D', 'A', 'B']);
  });

  it('leaves four goalless draws unresolved', () => {
    const { ids, ranks, t } = order(allDraw);
    expect(ids).toEqual(TEAMS);
    expect(ranks).toEqual([1, 1, 1, 1]);
    expect(t.unresolved).toEqual([TEAMS]);
  });

  it('uses a pick for exactly the tied set, ignoring others', () => {
    const picked = order(allDraw, [['D', 'B', 'A', 'C']]);
    expect(picked.ids).toEqual(['D', 'B', 'A', 'C']);
    expect(picked.ranks).toEqual([1, 2, 3, 4]);
    expect(picked.t.unresolved).toEqual([]);
    for (const pick of [
      ['D', 'B'],
      ['D', 'B', 'A'],
      ['D', 'B', 'A', 'A'],
    ]) {
      expect(order(allDraw, [pick]).t.unresolved).toEqual([TEAMS]);
    }
  });

  it('shares a rank inside a tie and skips the next one', () => {
    const { ids, ranks, t } = order([
      r('A', 'B', 0, 0),
      r('A', 'C', 6, 0),
      r('B', 'C', 6, 0),
      r('A', 'D', 6, 0),
      r('B', 'D', 6, 0),
      r('C', 'D', 6, 0),
    ]);
    expect(ids).toEqual(['A', 'B', 'C', 'D']);
    expect(ranks).toEqual([1, 1, 3, 4]);
    expect(t.unresolved).toEqual([['A', 'B']]);
  });

  it('breaks head to head a tie that only the configured standing points create', () => {
    const results = [
      r('A', 'B', 7, 6), // A beats B
      r('C', 'A', 30, 0),
      r('D', 'A', 20, 0),
      r('B', 'C', 6, 6),
      r('B', 'D', 6, 6),
      r('C', 'D', 0, 0),
    ];
    // A has one win, B two draws: level on 2 points, and only B has the better difference
    const t = standings(TEAMS, results, { win: 2, draw: 1, loss: 0 }, []);
    expect(t.rows.map((row) => [row.teamId, row.pts, row.diff, row.rank])).toEqual([
      ['C', 4, 30, 1],
      ['D', 4, 20, 2],
      ['A', 2, -49, 3],
      ['B', 2, -1, 4],
    ]);
    expect(t.unresolved).toEqual([]);
  });

  it('applies a pick to a tied block inside a larger group level on points', () => {
    const results = [
      r('A', 'B', 0, 0),
      r('A', 'C', 0, 0),
      r('B', 'C', 0, 0),
      r('A', 'D', 10, 0),
      r('B', 'D', 5, 0),
      r('C', 'D', 5, 0),
    ];
    // A, B and C are level on points; difference lifts A out and leaves B and C tied
    expect(order(results).t.unresolved).toEqual([['B', 'C']]);
    expect(order(results, [['C', 'B', 'A']]).t.unresolved).toEqual([['B', 'C']]);
    const picked = order(results, [['C', 'B']]);
    expect(picked.ids).toEqual(['A', 'C', 'B', 'D']);
    expect(picked.ranks).toEqual([1, 2, 3, 4]);
    expect(picked.t.unresolved).toEqual([]);
  });

  it('honours the configured standing points', () => {
    const results = [r('A', 'B', 6, 0), r('C', 'D', 0, 0)];
    const pts = (win: number) =>
      standings(TEAMS, results, { win, draw: 1, loss: 0 }, []).rows.map((row) => row.pts);
    expect(pts(3)).toEqual([3, 1, 1, 0]);
    expect(pts(2)).toEqual([2, 1, 1, 0]);
  });
});
