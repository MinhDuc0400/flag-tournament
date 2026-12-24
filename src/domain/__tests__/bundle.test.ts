import { describe, expect, it } from 'vitest';
import {
  boardsOf,
  bracketOf,
  effectiveClock,
  effectiveFlags,
  matchScore,
  playerRecord,
  tableOf,
} from '../bundle';
import type { Bundle, MatchView } from '../bundle';
import { defaultSetup } from '../setup';
import { LEVELS } from '../statLevels';
import type { LiveState, Play, PlayRow, Stage } from '../types';

let n = 0;
const setup = defaultSetup(() => `t${++n}`, '2026-12-23');
setup.teams.forEach((team) => {
  team.players = [{ id: `${team.id}-p`, personId: null, name: team.id, jersey: '1', isQb: true }];
});

const rows = (...list: Play[]): PlayRow[] =>
  list.map((data, i) => ({ id: `r${i}`, ord: i, deleted: false, data }));
const td = (r: string | null): Play => ({ type: 'td', r, passer: 'none', side: 'home', period: 1 });

function match(id: string, stage: Stage, over: Partial<MatchView> = {}): MatchView {
  return {
    id,
    key: id,
    stage,
    round: 1,
    field: 1,
    ord: 1,
    startTime: '08:00',
    home: { kind: 'team', teamId: 't1' },
    away: { kind: 'team', teamId: 't2' },
    homeId: 't1',
    awayId: 't2',
    refMainId: null,
    refSideId: null,
    status: 'final',
    statsOverride: null,
    clockOverride: null,
    live: null,
    manual: null,
    plays: [],
    lastPushAt: null,
    ...over,
  };
}
const bundle = (...ms: MatchView[]): Bundle => ({ id: 'x', rev: 1, setup, picks: [], matches: ms });

describe('matchScore', () => {
  it('ưu tiên manual, không thì tính từ play chưa xóa', () => {
    const plays = rows(td('t1-p'), td('t1-p'));
    plays[1]!.deleted = true;
    expect(matchScore(match('a', 'rr', { plays }))).toEqual({ home: 6, away: 0 });
    expect(matchScore(match('a', 'rr', { plays, manual: { home: 1, away: 20 } }))).toEqual({
      home: 1,
      away: 20,
    });
  });
});

describe('tableOf', () => {
  it('chỉ tính trận vòng tròn đã final, bỏ trận chưa có đội', () => {
    const table = tableOf(
      bundle(
        match('a', 'rr', { manual: { home: 6, away: 0 } }),
        match('b', 'rr', { status: 'review', manual: { home: 0, away: 6 } }),
        match('c', 'final', { manual: { home: 0, away: 6 } }),
        match('d', 'rr', { homeId: null, manual: { home: 0, away: 6 } }),
      ),
    );
    expect(table.rows[0]).toMatchObject({ teamId: 't1', played: 1, pts: 3 });
    expect(table.rows.reduce((sum, r) => sum + r.played, 0)).toBe(2);
  });
});

describe('bracketOf', () => {
  it('chỉ có tỉ số khi final', () => {
    const [a, b] = bracketOf(bundle(match('a', 'rr'), match('b', 'rr', { status: 'live' })));
    expect(a?.score).toEqual({ home: 0, away: 0 });
    expect(b?.score).toBeNull();
  });
});

describe('boardsOf', () => {
  it('gồm cả chung kết, bỏ trận chưa final và cầu thủ không còn trong đội', () => {
    const boards = boardsOf(
      bundle(
        match('a', 'rr', { plays: rows(td('t1-p'), td('removed')) }),
        match('b', 'final', { plays: rows(td('t1-p')) }),
        match('c', 'rr', { status: 'live', plays: rows(td('t2-p')) }),
        match('d', 'rr', { homeId: null, plays: rows(td('t2-p')) }),
      ),
    );
    const tdBoard = boards.find((x) => x.key === 'td');
    expect(tdBoard?.rows.map((r) => [r.playerId, r.teamId, r.value])).toEqual([['t1-p', 't1', 2]]);
  });

  it('truyền flags hiệu lực của từng trận', () => {
    const boards = boardsOf(bundle(match('a', 'rr', { statsOverride: LEVELS.points })));
    expect(boards.find((x) => x.key === 'int')?.missing).toEqual(['a']);
  });
});

describe('effectiveFlags / effectiveClock', () => {
  it('live trước, rồi override, rồi setup', () => {
    const b = bundle();
    const clock = { ...setup.clock, periodMin: 10 };
    const live = { stats: LEVELS.full, clock: { ...setup.clock, periodMin: 7 } } as LiveState;
    const plain = match('a', 'rr');
    const over = match('a', 'rr', { statsOverride: LEVELS.points, clockOverride: clock });
    expect(effectiveFlags(b, plain)).toEqual(setup.stats);
    expect(effectiveClock(b, plain)).toEqual(setup.clock);
    expect(effectiveFlags(b, over)).toEqual(LEVELS.points);
    expect(effectiveClock(b, over)).toEqual(clock);
    expect(effectiveFlags(b, { ...over, live })).toEqual(LEVELS.full);
    expect(effectiveClock(b, { ...over, live })).toEqual(live.clock);
  });
});

describe('playerRecord', () => {
  const miss: Play = { type: 'incomplete', d: 'none', passer: 't1-p', side: 'home', period: 1 };
  const pass: Play = { type: 'td', r: null, passer: 't1-p', side: 'home', period: 1 };

  it('takes the passing numbers from the matches with incompletions only', () => {
    const caught: Play = { type: 'catch', r: 't1-p', d: 'out', passer: 't1-p', side: 'home', period: 1 };
    const run: Play = { type: 'run', r: 't1-p', d: 'out', side: 'home', period: 1 };
    const record = playerRecord(
      {
        ...bundle(
          match('a', 'rr', { plays: rows(caught, run) }),
          match('b', 'rr', { statsOverride: LEVELS.full, plays: rows(caught, miss) }),
        ),
        setup: { ...setup, stats: LEVELS.basic },
      },
      't1-p',
    )!;
    expect(record.offense).toEqual({ completions: 1, attempts: 2, catches: 2, runs: 1 });
    expect(record.matches.map((m) => m.recorded)).toEqual([
      { carries: true, incompletes: false },
      { carries: true, incompletes: true },
    ]);
  });

  it('sums confirmed matches, counting offensive plays only where the match recorded them', () => {
    const full = { ...setup, stats: LEVELS.full };
    const record = playerRecord(
      {
        ...bundle(
          match('a', 'rr', { plays: rows(pass, miss) }),
          match('b', 'rr', { statsOverride: LEVELS.light, plays: rows(pass) }),
          match('c', 'rr', { manual: { home: 6, away: 0 } }),
          match('d', 'rr', { status: 'review', plays: rows(pass) }),
          match('e', 'rr', { homeId: 't3', awayId: 't4' }),
        ),
        setup: full,
      },
      't1-p',
    )!;
    expect(record.teamId).toBe('t1');
    expect(record.player.id).toBe('t1-p');
    expect(record.total.passTd).toBe(2);
    expect(record.offense).toEqual({ completions: 1, attempts: 2, catches: 0, runs: 0 });
    const yes = { carries: true, incompletes: true };
    const no = { carries: false, incompletes: false };
    expect(record.matches.map((m) => [m.match.id, m.incomplete, m.recorded])).toEqual([
      ['a', false, yes],
      ['b', true, no],
      ['c', true, no],
    ]);
  });

  it('is null for a player on no roster', () => {
    expect(playerRecord(bundle(), 'nobody')).toBeNull();
  });
});
