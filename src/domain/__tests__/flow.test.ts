import { describe, expect, it } from 'vitest';
import { answer, asRunTd, begin, homeActions, xpPlay, type Ask, type FlowCtx, type Step } from '../flow';
import { isPointsOnly, LEVEL_ORDER, levelOf, LEVELS, normalizeFlags, readFlags } from '../statLevels';

const c: FlowCtx = { flags: LEVELS.basic, offense: 'home', period: 1, qb: { home: 'q', away: 'z' } };
const full: FlowCtx = { ...c, flags: LEVELS.full };

function askOf(step: Step): Ask {
  if (!('ask' in step)) throw new Error('expected a question');
  return step.ask;
}

describe('stat levels', () => {
  const none = { pull: false, int: false, sack: false, offense: false, incomplete: false, pbu: false };
  const light = { ...none, pull: true, int: true, sack: true };

  it('matches the spec table', () => {
    expect(LEVELS).toEqual({
      points: none,
      light,
      basic: { ...light, offense: true },
      full: { pull: true, int: true, sack: true, offense: true, incomplete: true, pbu: true },
    });
    expect(LEVEL_ORDER).toEqual(['points', 'light', 'basic', 'full']);
  });

  it('names the level, or custom', () => {
    for (const level of LEVEL_ORDER) expect(levelOf({ ...LEVELS[level] })).toBe(level);
    expect(levelOf({ ...LEVELS.light, sack: false })).toBe('custom');
    expect(levelOf({ ...LEVELS.light, pbu: true })).toBe('light');
    expect(levelOf({ ...LEVELS.basic, pbu: true })).toBe('basic');
  });

  it('records incompletions only with catches, and breakups only with incompletions', () => {
    expect(normalizeFlags({ ...LEVELS.full, offense: false })).toEqual(light);
    expect(normalizeFlags({ ...LEVELS.full, incomplete: false })).toEqual(LEVELS.basic);
    expect(normalizeFlags(LEVELS.full)).toEqual(LEVELS.full);
  });

  it('reads flags stored before incompletions had their own flag', () => {
    const oldBasic = { pull: true, int: true, sack: true, offense: false, pbu: false };
    const oldFull = { ...oldBasic, offense: true, pbu: true };
    expect(levelOf(readFlags(oldBasic))).toBe('light');
    expect(levelOf(readFlags(oldFull))).toBe('full');
    expect(readFlags({ ...oldFull, pbu: false }).incomplete).toBe(true);
    expect(readFlags(LEVELS.basic)).toEqual(LEVELS.basic);
    expect(readFlags(LEVELS.light)).toEqual(LEVELS.light);
  });

  it('detects points only', () => {
    expect(isPointsOnly(LEVELS.points)).toBe(true);
    expect(isPointsOnly({ ...LEVELS.points, sack: true })).toBe(false);
  });
});

describe('homeActions', () => {
  it('lists the buttons for the flags', () => {
    expect(homeActions(LEVELS.light)).toEqual(['pull', 'td', 'int', 'sack', 'more']);
    expect(homeActions(LEVELS.basic)).toEqual(['catch', 'td', 'run', 'int', 'sack', 'more']);
    expect(homeActions(LEVELS.full)).toEqual(['catch', 'td', 'incomplete', 'run', 'int', 'sack', 'more']);
    expect(homeActions({ ...LEVELS.light, sack: false })).toEqual(['pull', 'td', 'int', 'more']);
    expect(homeActions(LEVELS.points)).toEqual(['td', 'more']);
  });
});

describe('TD', () => {
  const ask = askOf(begin('td', c));

  it('asks the offense', () => {
    expect(ask).toMatchObject({ kind: 'who', field: 'r', from: 'home', none: 'unknown' });
  });

  it('credits the pass to the QB, or a run when the QB scores', () => {
    expect(answer(ask, 'a')).toEqual({
      done: { type: 'td', side: 'home', period: 1, r: 'a', passer: 'q' },
    });
    expect(answer(ask, 'q')).toMatchObject({ done: { r: 'q', passer: 'none' } });
    expect(answer(ask, 'unknown')).toMatchObject({ done: { r: null, passer: 'q' } });
  });

  it('keeps an unknown QB unknown when the scorer is unknown', () => {
    const noQb = askOf(begin('td', { ...c, qb: { home: null, away: 'z' } }));
    expect(answer(noQb, 'unknown')).toMatchObject({ done: { r: null, passer: null } });
  });
});

describe('defensive questions', () => {
  it.each(['pull', 'int', 'sack'] as const)('%s asks the defense', (action) => {
    const ask = askOf(begin(action, c));
    expect(ask).toMatchObject({ kind: 'who', field: 'd', from: 'away', none: 'unknown' });
    expect(answer(ask, 'x')).toMatchObject({ done: { type: action, side: 'home', d: 'x' } });
    expect(answer(ask, 'unknown')).toMatchObject({ done: { d: null } });
  });

  it('takes the INT passer from the offense QB', () => {
    const away = askOf(begin('int', { ...c, offense: 'away' }));
    expect(away).toMatchObject({ from: 'home' });
    expect(answer(away, 'x')).toMatchObject({ done: { side: 'away', passer: 'z' } });
  });

  it('safety takes the side that lost the points', () => {
    const ask = askOf(begin('safety', c));
    expect(ask).toMatchObject({ field: 'd', from: 'away' });
    expect(answer(ask, 'x')).toEqual({ done: { type: 'safety', side: 'home', period: 1, d: 'x' } });
  });
});

describe('catch and run', () => {
  it.each(['catch', 'run'] as const)('%s asks who, then who pulled', (action) => {
    const first = askOf(begin(action, full));
    expect(first).toMatchObject({ field: 'r', from: 'home', none: 'unknown' });
    const second = askOf(answer(first, 'a'));
    expect(second).toMatchObject({ field: 'd', from: 'away', none: 'out' });
    expect(answer(second, 'out')).toMatchObject({ done: { type: action, r: 'a', d: 'out' } });
    expect(answer(second, 'x')).toMatchObject({ done: { r: 'a', d: 'x' } });
    expect(answer(second, 'unknown')).toMatchObject({ done: { r: 'a', d: null } });
  });

  it.each(['catch', 'run'] as const)('%s skips the pull question when pulls are off', (action) => {
    const first = askOf(begin(action, { ...c, flags: { ...LEVELS.full, pull: false } }));
    expect(answer(first, 'a')).toMatchObject({ done: { r: 'a', d: 'out' } });
  });

  it('takes three choices at the basic level, and an unknown does not lose the other answer', () => {
    const receiver = askOf(begin('catch', c));
    const puller = askOf(answer(receiver, 'a'));
    expect(answer(puller, 'out')).toEqual({
      done: { type: 'catch', side: 'home', period: 1, r: 'a', d: 'out', passer: 'q' },
    });
    expect(answer(puller, 'unknown')).toMatchObject({ done: { r: 'a', d: null } });
    expect(answer(askOf(answer(receiver, 'unknown')), 'x')).toMatchObject({ done: { r: null, d: 'x' } });
  });

  it('records the passer, even when the QB catches', () => {
    const first = askOf(begin('catch', full));
    expect(answer(askOf(answer(first, 'q')), 'out')).toMatchObject({
      done: { r: 'q', passer: 'q' },
    });
  });
});

describe('incomplete', () => {
  it('asks who broke it up', () => {
    const ask = askOf(begin('incomplete', full));
    expect(ask).toMatchObject({ field: 'd', from: 'away', none: 'nobody' });
    expect(answer(ask, 'nobody')).toMatchObject({ done: { d: 'none', passer: 'q' } });
    expect(answer(ask, 'unknown')).toMatchObject({ done: { d: null } });
    expect(answer(ask, 'x')).toMatchObject({ done: { d: 'x' } });
  });

  it('does not ask when pbu is off', () => {
    expect(begin('incomplete', { ...c, flags: { ...LEVELS.full, pbu: false } })).toMatchObject({
      done: { type: 'incomplete', d: 'none', passer: 'q' },
    });
  });
});

describe('defensive TD', () => {
  it('asks "from interception?" only when interceptions are recorded', () => {
    const ask = askOf(begin('dtd', c));
    expect(ask).toMatchObject({ field: 'd', from: 'away' });
    const next = askOf(answer(ask, 'x'));
    expect(next.kind).toBe('fromInt');
    expect(answer(next, true)).toEqual({
      done: { type: 'dtd', side: 'home', period: 1, d: 'x', fromInt: true, passer: 'q' },
    });
    expect(answer(next, false)).toMatchObject({ done: { fromInt: false } });
    expect(answer(askOf(begin('dtd', { ...c, flags: LEVELS.points })), 'x')).toMatchObject({
      done: { fromInt: false },
    });
  });
});

describe('invalid answers', () => {
  it('throws instead of recording', () => {
    const td = askOf(begin('td', c));
    expect(() => answer(td, 'out')).toThrow();
    expect(() => answer(td, 'nobody')).toThrow();
    expect(() => answer(td, true)).toThrow();

    const catcher = askOf(begin('catch', full));
    expect(() => answer(catcher, 'out')).toThrow();
    expect(() => answer(askOf(answer(catcher, 'a')), 'nobody')).toThrow();
    expect(() => answer(askOf(begin('incomplete', full)), 'out')).toThrow();

    const fromInt = askOf(answer(askOf(begin('dtd', c)), 'x'));
    expect(() => answer(fromInt, 'unknown')).toThrow();
    expect(() => answer(fromInt, 'x')).toThrow();
  });
});

describe('xpPlay and asRunTd', () => {
  it('builds an extra point', () => {
    expect(xpPlay('away', 2, 2, 'a')).toEqual({
      type: 'xp',
      side: 'away',
      period: 2,
      points: 2,
      r: 'a',
    });
  });

  it('turns a passing TD into a run', () => {
    const td = { type: 'td', side: 'home', period: 1, r: 'a', passer: 'q' } as const;
    expect(asRunTd(td)).toEqual({ ...td, passer: 'none' });
    expect(td.passer).toBe('q');
    expect(() => asRunTd(xpPlay('home', 1, 1, 'a'))).toThrow();
  });
});
