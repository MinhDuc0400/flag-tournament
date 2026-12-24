import { other } from './play';
import type { ID, Play, Side, StatFlags, Who } from './types';

export type Action = 'pull' | 'td' | 'int' | 'sack' | 'catch' | 'incomplete' | 'run' | 'more';
export interface FlowCtx {
  flags: StatFlags;
  offense: Side;
  period: number;
  qb: Record<Side, Who>;
}
export type Ask =
  | {
      kind: 'who';
      field: 'r' | 'd';
      from: Side;
      /** The non-player choice to offer; 'unknown' is accepted on every question. */
      none: 'unknown' | 'out' | 'nobody';
      draft: Play;
      flags: StatFlags;
    }
  | { kind: 'fromInt'; draft: Play; flags: StatFlags };
export type Step = { ask: Ask } | { done: Play };

export function homeActions(flags: StatFlags): Action[] {
  // With catches and runs on, the pull is asked inside them.
  const actions: Action[] = flags.offense
    ? ['catch', 'td', ...(flags.incomplete ? (['incomplete'] as const) : []), 'run']
    : flags.pull
      ? ['pull', 'td']
      : ['td'];
  if (flags.int) actions.push('int');
  if (flags.sack) actions.push('sack');
  actions.push('more');
  return actions;
}

function who(
  field: 'r' | 'd',
  draft: Play,
  flags: StatFlags,
  none: 'unknown' | 'out' | 'nobody' = 'unknown',
): Step {
  // The offense names the ball carrier, the defense names everyone else.
  const from = field === 'r' ? draft.side : other(draft.side);
  return { ask: { kind: 'who', field, from, none, draft, flags } };
}

/** For `safety` and `dtd`, `ctx.offense` is the side that gives up the points. */
export function begin(action: Exclude<Action, 'more'> | 'safety' | 'dtd', ctx: FlowCtx): Step {
  const { flags, period } = ctx;
  const side = ctx.offense;
  const passer = ctx.qb[side];
  const base = { side, period };
  switch (action) {
    case 'pull':
    case 'sack':
    case 'safety':
      return who('d', { ...base, type: action, d: null }, flags);
    case 'td':
      return who('r', { ...base, type: 'td', r: null, passer }, flags);
    case 'int':
      return who('d', { ...base, type: 'int', d: null, passer }, flags);
    case 'catch':
      return who('r', { ...base, type: 'catch', r: null, d: 'out', passer }, flags);
    case 'run':
      return who('r', { ...base, type: 'run', r: null, d: 'out' }, flags);
    case 'incomplete': {
      const draft: Play = { ...base, type: 'incomplete', d: 'none', passer };
      return flags.pbu ? who('d', draft, flags, 'nobody') : { done: draft };
    }
    case 'dtd':
      return who('d', { ...base, type: 'dtd', d: null, fromInt: false, passer }, flags);
  }
}

function answerCarrier(draft: Play, flags: StatFlags, r: Who): Step {
  switch (draft.type) {
    case 'td':
      // A QB who scores ran it in himself.
      return { done: { ...draft, r, passer: r !== null && r === draft.passer ? 'none' : draft.passer } };
    case 'catch':
    case 'run': {
      const next: Play = { ...draft, r };
      // With pulls off, d stays 'out': nobody is credited with a pull.
      return flags.pull ? who('d', { ...next, d: null }, flags, 'out') : { done: next };
    }
    default:
      throw new Error(`Play "${draft.type}" has no ball carrier`);
  }
}

function answerDefender(draft: Play, flags: StatFlags, value: ID | 'unknown' | 'out' | 'nobody'): Step {
  const d: Who = value === 'unknown' ? null : value;
  switch (draft.type) {
    case 'catch':
    case 'run':
      return { done: { ...draft, d } };
    case 'incomplete':
      return { done: { ...draft, d: value === 'nobody' ? 'none' : d } };
    case 'dtd': {
      const next: Play = { ...draft, d };
      return flags.int ? { ask: { kind: 'fromInt', draft: next, flags } } : { done: next };
    }
    case 'pull':
    case 'int':
    case 'sack':
    case 'safety':
      return { done: { ...draft, d } };
    default:
      throw new Error(`Play "${draft.type}" has no defender`);
  }
}

/** 'unknown' is always valid for a player question. 'out' is only for catch/run, 'nobody' only for incomplete. */
export function answer(ask: Ask, value: ID | 'unknown' | 'out' | 'nobody' | boolean): Step {
  if (ask.kind === 'fromInt') {
    if (typeof value !== 'boolean' || ask.draft.type !== 'dtd') {
      throw new Error(`Invalid answer to "from interception?": ${String(value)}`);
    }
    return { done: { ...ask.draft, fromInt: value } };
  }
  if (typeof value === 'boolean' || ((value === 'out' || value === 'nobody') && value !== ask.none)) {
    throw new Error(`Invalid answer to a "${ask.draft.type}" player question: ${String(value)}`);
  }
  return ask.field === 'r'
    ? answerCarrier(ask.draft, ask.flags, value === 'unknown' ? null : value)
    : answerDefender(ask.draft, ask.flags, value);
}

export function xpPlay(side: Side, period: number, points: 0 | 1 | 2, r: Who): Play {
  return { type: 'xp', side, period, points, r };
}

/** Turns a passing TD into a rushing TD. */
export function asRunTd(p: Play): Play {
  if (p.type !== 'td') throw new Error(`Only a TD can become a run, got "${p.type}"`);
  return { ...p, passer: 'none' };
}
