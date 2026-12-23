import { describe, expect, it } from 'vitest';
import { buildSchedule, refConflicts, scheduleOutdated, type MatchSeed, type SlotRef } from '../schedule';
import { defaultSetup, type Setup } from '../setup';

function setup(patch: Partial<Setup> = {}): Setup {
  let n = 0;
  const s = defaultSetup(() => `id${++n}`, '2026-12-23');
  s.teams.forEach((t, i) => (t.id = 'ABCD'[i]!));
  return { ...s, thirdPlace: true, ...patch };
}

function slot(r: SlotRef): string {
  switch (r.kind) {
    case 'team':
      return r.teamId;
    case 'rank':
      return `rank${r.rank}`;
    default:
      return `${r.kind} ${r.matchKey}`;
  }
}

const table = (ms: MatchSeed[]) =>
  ms.map((m) => [m.key, m.round, m.field, slot(m.home), slot(m.away), m.startTime]);

describe('buildSchedule', () => {
  it('lays out round robin plus finals on two fields', () => {
    const ms = buildSchedule(setup());
    expect(table(ms)).toEqual([
      ['rr1', 1, 1, 'A', 'B', '08:00'],
      ['rr2', 1, 2, 'C', 'D', '08:00'],
      ['rr3', 2, 1, 'A', 'C', '08:40'],
      ['rr4', 2, 2, 'B', 'D', '08:40'],
      ['rr5', 3, 1, 'A', 'D', '09:20'],
      ['rr6', 3, 2, 'B', 'C', '09:20'],
      ['final', 4, 1, 'rank1', 'rank2', '10:00'],
      ['third', 4, 2, 'rank3', 'rank4', '10:00'],
    ]);
    expect(ms.map((m) => m.stage)).toEqual(['rr', 'rr', 'rr', 'rr', 'rr', 'rr', 'final', 'third']);
    expect(ms.map((m) => m.ord)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('plays one match per round on one field, third place before the final', () => {
    const ms = buildSchedule(setup({ fields: 1 }));
    expect(ms.map((m) => m.key)).toEqual(['rr1', 'rr2', 'rr3', 'rr4', 'rr5', 'rr6', 'third', 'final']);
    expect(ms.map((m) => m.round)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ms.every((m) => m.field === 1)).toBe(true);
    expect(ms.at(-1)?.startTime).toBe('12:40');
  });

  it('has 6 matches for round robin, 7 without third place', () => {
    expect(buildSchedule(setup({ format: 'rr' }))).toHaveLength(6);
    const ms = buildSchedule(setup({ thirdPlace: false }));
    expect(ms).toHaveLength(7);
    expect(table(ms).at(-1)).toEqual(['final', 4, 1, 'rank1', 'rank2', '10:00']);
  });

  it('seeds semi finals 1-4 and 2-3', () => {
    expect(table(buildSchedule(setup({ format: 'semiFinal' })))).toEqual([
      ['sf1', 1, 1, 'A', 'D', '08:00'],
      ['sf2', 1, 2, 'B', 'C', '08:00'],
      ['final', 2, 1, 'winner sf1', 'winner sf2', '08:40'],
      ['third', 2, 2, 'loser sf1', 'loser sf2', '08:40'],
    ]);
    const one = buildSchedule(setup({ format: 'semiFinal', fields: 1 }));
    expect(one.map((m) => [m.key, m.stage, m.round, m.field])).toEqual([
      ['sf1', 'semi', 1, 1],
      ['sf2', 'semi', 2, 1],
      ['third', 'third', 3, 1],
      ['final', 'final', 4, 1],
    ]);
    expect(buildSchedule(setup({ format: 'semiFinal', thirdPlace: false }))).toHaveLength(3);
  });

  it('wraps past midnight', () => {
    const ms = buildSchedule(setup({ startTime: '23:30' }));
    expect(ms.map((m) => m.startTime)).toEqual([
      '23:30',
      '23:30',
      '00:10',
      '00:10',
      '00:50',
      '00:50',
      '01:30',
      '01:30',
    ]);
  });
});

describe('refConflicts', () => {
  const m = (id: string, round: number, refMainId: string | null, refSideId: string | null) => ({
    id,
    round,
    refMainId,
    refSideId,
  });

  it('reports a referee booked on two matches of one round, in either role', () => {
    expect(refConflicts([m('1', 1, 'x', 'y'), m('2', 1, 'z', 'x'), m('3', 2, 'x', null)])).toEqual([
      { refId: 'x', matchIds: ['1', '2'] },
    ]);
  });

  it('ignores empty slots and two roles in one match', () => {
    expect(refConflicts([m('1', 1, 'x', 'x'), m('2', 1, null, null), m('3', 2, 'x', null)])).toEqual([]);
  });
});

describe('scheduleOutdated', () => {
  const setup = (): Setup =>
    defaultSetup(
      (
        (n) => () =>
          `t${++n}`
      )(0),
      '2026-12-24',
    );

  it('is false for the schedule just built, whatever the order or times of its matches', () => {
    const s = setup();
    const matches = buildSchedule(s).map((m) => ({ ...m, startTime: '23:00', ord: 0 }));
    expect(scheduleOutdated(s, matches.reverse())).toBe(false);
  });

  it.each<[string, Partial<Setup>]>([
    ['format', { format: 'semiFinal' }],
    ['third place', { thirdPlace: true }],
    ['rr only', { format: 'rr' }],
  ])('is true after a change of %s', (_, change) => {
    const s = setup();
    expect(scheduleOutdated({ ...s, ...change }, buildSchedule(s))).toBe(true);
  });

  it('is true after the seeds are reordered', () => {
    const s = setup();
    expect(scheduleOutdated({ ...s, teams: [...s.teams].reverse() }, buildSchedule(s))).toBe(true);
  });

  it.each<[1 | 2, 1 | 2]>([
    [2, 1],
    [1, 2],
  ])('is true for a schedule made for %i fields once the setup says %i', (was, now) => {
    const s = { ...setup(), thirdPlace: true };
    expect(scheduleOutdated({ ...s, fields: now }, buildSchedule({ ...s, fields: was }))).toBe(true);
    expect(scheduleOutdated({ ...s, fields: was }, buildSchedule({ ...s, fields: was }))).toBe(false);
  });

  it('stays false when rounds of a two field schedule are edited match by match', () => {
    const s = setup();
    const matches = buildSchedule(s).map((m, i) => ({ ...m, round: i + 1 }));
    expect(scheduleOutdated(s, matches)).toBe(false);
  });

  it('is false when there is no schedule', () => {
    expect(scheduleOutdated(setup(), [])).toBe(false);
  });
});
