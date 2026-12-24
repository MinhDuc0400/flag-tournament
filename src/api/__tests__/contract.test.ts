import { describe, expect, it } from 'vitest';
import { LEVELS } from '@/domain/statLevels';
import { LiveStateSchema, PatchMatchBodySchema, SetupSchema, StatFlagsSchema } from '../contract';
import { defaultSetup } from '@/domain/setup';
import { liveState } from '@/score/__tests__/fakes';

const oldBasic = { pull: true, int: true, sack: true, offense: false, pbu: false };
const oldFull = { ...oldBasic, offense: true, pbu: true };

describe('StatFlagsSchema', () => {
  it('reads flags without `incomplete`, everywhere flags are sent', () => {
    expect(StatFlagsSchema.parse(oldBasic)).toEqual(LEVELS.light);
    expect(StatFlagsSchema.parse(oldFull)).toEqual(LEVELS.full);
    expect(StatFlagsSchema.parse(LEVELS.basic)).toEqual(LEVELS.basic);
    const setup = { ...defaultSetup(() => 'id', '2026-12-24'), stats: oldFull };
    expect(SetupSchema.parse(setup).stats).toEqual(LEVELS.full);
    expect(PatchMatchBodySchema.parse({ statsOverride: oldBasic }).statsOverride).toEqual(LEVELS.light);
    expect(LiveStateSchema.parse({ ...liveState(), stats: oldBasic }).stats).toEqual(LEVELS.light);
  });

  it('still refuses other unknown or missing keys', () => {
    const { pbu: _pbu, ...noPbu } = LEVELS.full;
    for (const flags of [noPbu, { ...oldBasic, extra: true }, { ...oldBasic, incomplete: 'yes' }]) {
      expect(StatFlagsSchema.safeParse(flags).success).toBe(false);
    }
  });
});
