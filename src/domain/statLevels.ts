import type { StatFlags, StatKind, StatLevel } from './types';

export const LEVELS: Record<StatLevel, StatFlags> = {
  points: { pull: false, int: false, sack: false, offense: false, pbu: false },
  basic: { pull: true, int: true, sack: true, offense: false, pbu: false },
  full: { pull: true, int: true, sack: true, offense: true, pbu: true },
};

const KINDS: StatKind[] = ['pull', 'int', 'sack', 'offense', 'pbu'];

/** Pass breakups are only recorded together with offensive plays. */
export function normalizeFlags(f: StatFlags): StatFlags {
  return { ...f, pbu: f.offense && f.pbu };
}

export function levelOf(f: StatFlags): StatLevel | 'custom' {
  const flags = normalizeFlags(f);
  const levels: StatLevel[] = ['points', 'basic', 'full'];
  return levels.find((level) => KINDS.every((k) => LEVELS[level][k] === flags[k])) ?? 'custom';
}

export function isPointsOnly(f: StatFlags): boolean {
  return KINDS.every((k) => !f[k]);
}
