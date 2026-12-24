import type { StatFlags, StatKind, StatLevel } from './types';

const NONE: StatFlags = {
  pull: false,
  int: false,
  sack: false,
  offense: false,
  incomplete: false,
  pbu: false,
};
const DEFENSE: StatFlags = { ...NONE, pull: true, int: true, sack: true };

export const LEVELS: Record<StatLevel, StatFlags> = {
  points: NONE,
  light: DEFENSE,
  basic: { ...DEFENSE, offense: true },
  full: { ...DEFENSE, offense: true, incomplete: true, pbu: true },
};

/** From the least recorded to the most, as the level pickers list them. */
export const LEVEL_ORDER: StatLevel[] = ['points', 'light', 'basic', 'full'];

const KINDS = Object.keys(NONE) as StatKind[];

/** Flags as they may have been stored before `incomplete` existed. */
export type StoredFlags = Omit<StatFlags, 'incomplete'> & { incomplete?: boolean };

/** `offense` used to mean every offensive play, incompletions included. */
export function readFlags(f: StoredFlags): StatFlags {
  return { ...f, incomplete: f.incomplete ?? f.offense };
}

/** Incompletions are only recorded together with catches, pass breakups only with incompletions. */
export function normalizeFlags(f: StatFlags): StatFlags {
  const incomplete = f.offense && f.incomplete;
  return { ...f, incomplete, pbu: incomplete && f.pbu };
}

export function levelOf(f: StatFlags): StatLevel | 'custom' {
  const flags = normalizeFlags(f);
  return LEVEL_ORDER.find((level) => KINDS.every((k) => LEVELS[level][k] === flags[k])) ?? 'custom';
}

export function isPointsOnly(f: StatFlags): boolean {
  return KINDS.every((k) => !f[k]);
}
