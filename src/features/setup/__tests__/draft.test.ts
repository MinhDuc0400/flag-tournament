import { beforeEach, describe, expect, it } from 'vitest';
import type { Setup } from '@/domain/setup';
import { LEVELS } from '@/domain/statLevels';
import { digest, draftKey, isOurs, readDrafts } from '../draft';

const setup: Setup = {
  name: 'Giải',
  date: '2026-12-24',
  format: 'rrFinal',
  thirdPlace: false,
  fields: 1,
  startTime: '08:00',
  slotMin: 45,
  clock: { periods: 2, periodMin: 15, breakMin: 5, mode: 'stopLate', lateMin: 2, timeouts: 1 },
  refsPerMatch: 2,
  stats: LEVELS.light,
  standingPoints: { win: 3, draw: 1, loss: 0 },
  mvp: { passTd: 4, td: 6, point: 1, int: 4, sack: 2, pull: 1, pbu: 1 },
  teams: [],
  referees: [],
};
const oldBasic = { pull: true, int: true, sack: true, offense: false, pbu: false };
const oldFull = { ...oldBasic, offense: true, pbu: true };
/** Computed by `digest` as it was before `incomplete` existed. */
const OLD_BASIC = '1ibig308slu';
const OLD_FULL = '1p6ctpkosyd';

beforeEach(() => localStorage.clear());

describe('a draft saved by the old version', () => {
  it('loads in the new shape', () => {
    const before = { ...setup, stats: oldFull };
    localStorage.setItem(
      draftKey('x', 'tab'),
      JSON.stringify({ rev: 1, base: { ...setup, stats: oldBasic }, setup: before, sent: [], at: 1 }),
    );
    const [found] = readDrafts('x');
    expect(found!.draft.base.stats).toEqual(LEVELS.light);
    expect(found!.draft.setup.stats).toEqual(LEVELS.full);
  });

  it('still recognises what it sent', () => {
    expect(digest(setup)).toBe(OLD_BASIC);
    expect(digest({ ...setup, stats: LEVELS.full })).toBe(OLD_FULL);
    const base = { ...setup, stats: LEVELS.points };
    expect(isOurs(setup, base, [OLD_BASIC])).toBe(true);
    expect(isOurs({ ...setup, stats: LEVELS.full }, base, [OLD_FULL])).toBe(true);
  });

  it('tells the new basic level from the old levels', () => {
    expect([OLD_BASIC, OLD_FULL]).not.toContain(digest({ ...setup, stats: LEVELS.basic }));
  });
});
