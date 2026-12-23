/** The play editor's form, and the play it stands for. */
import { homeActions } from '@/domain/flow';
import { other, possession } from '@/domain/play';
import { isPointsOnly } from '@/domain/statLevels';
import type { ID, Play, Side, StatFlags, Who } from '@/domain/types';
import { t } from '@/i18n/vi';
import type { Teams } from './labels';

export type EditableType = Exclude<Play['type'], 'period'>;

/** Player fields hold an id, '' for unknown, or 'out' / 'none'. `side` is the side stored on the play. */
export interface Draft {
  type: EditableType;
  side: Side;
  r: string;
  d: string;
  passer: string;
  points: 0 | 1 | 2;
  fromInt: boolean;
  delta: string;
  reason: string;
}

/** What `d` means while nobody has been chosen: at levels that do not ask, nobody is credited. */
export function defaultDefender(type: EditableType, flags: StatFlags): string {
  if (type === 'incomplete') return 'none';
  return (type === 'catch' || type === 'run') && !flags.pull ? 'out' : '';
}

/** Plays made by the offense against the defense; their stored side is the offense. */
const FROM_SCRIMMAGE: EditableType[] = [
  'pull',
  'td',
  'int',
  'sack',
  'catch',
  'incomplete',
  'run',
  'safety',
  'dtd',
];

/**
 * The stored side after a change of type. Between plays from scrimmage the offense stays the offense (so a
 * sack turned safety scores for the sacker's team); otherwise the team shown on the form stays.
 */
export function sideFor(draft: Draft, type: EditableType): Side {
  const scrimmage = FROM_SCRIMMAGE.includes(type) && FROM_SCRIMMAGE.includes(draft.type);
  return scrimmage ? draft.side : storedSide(type, shownSide(draft));
}

/** Players belong to one team, so a change of team or type drops the ones that no longer fit. */
export function changeOf(
  draft: Draft,
  type: EditableType,
  side: Side,
  flags: StatFlags,
  qb: (side: Side) => string,
): Draft {
  const sameSide = side === draft.side;
  // 'out' and 'none' mean something only to the type that offered them.
  const named = draft.d !== '' && draft.d !== 'out' && draft.d !== 'none';
  // Nobody threw a rushing TD; any other play it becomes needs the quarterback.
  const stale = draft.passer === 'none' && type !== 'td';
  return {
    ...draft,
    type,
    side,
    r: sameSide ? draft.r : '',
    d: sameSide && (type === draft.type || named) ? draft.d : defaultDefender(type, flags),
    passer: sameSide && !stale ? draft.passer : qb(side),
  };
}

export type PlayerField = 'r' | 'd' | 'passer';

/** Offered for this level, plus whatever the play already is. */
export function typesFor(flags: StatFlags, current: EditableType): EditableType[] {
  const level = homeActions(flags).flatMap((a) => (a === 'more' ? [] : [a]));
  const types: EditableType[] = [...level, 'xp', 'safety', 'dtd', 'adjust', 'timeout', 'qb'];
  if (!isPointsOnly(flags)) types.push('possession');
  return types.includes(current) ? types : [...types, current];
}

/** For these the form asks which team scored, the other one to the side the play stores. */
const flipped = (type: EditableType): boolean => type === 'safety' || type === 'dtd';
export const shownSide = (draft: Draft): Side => (flipped(draft.type) ? other(draft.side) : draft.side);
export const storedSide = (type: EditableType, shown: Side): Side => (flipped(type) ? other(shown) : shown);

export function teamRole(type: EditableType): string {
  const roles = t.score.teamRole;
  if (type === 'safety' || type === 'dtd') return roles.scoring;
  if (type === 'xp') return roles.kicking;
  if (type === 'possession') return roles.receiving;
  return type === 'adjust' || type === 'timeout' || type === 'qb' ? roles.any : roles.offense;
}

interface PlayerChoice {
  field: PlayerField;
  label: string;
  side: Side;
  extra?: { value: string; label: string };
}

/** The player questions this play has, at this level. */
export function playerFields(draft: Draft, flags: StatFlags): PlayerChoice[] {
  const { type, side } = draft;
  const names = t.score.field;
  const offense = side;
  const defense = other(side);
  const passer: PlayerChoice = { field: 'passer', label: names.passer, side: offense };
  const pull: PlayerChoice[] =
    flags.pull || (draft.d !== '' && draft.d !== 'out')
      ? [{ field: 'd', label: names.pullBy, side: defense, extra: { value: 'out', label: t.score.out } }]
      : [];
  switch (type) {
    case 'pull':
      return [{ field: 'd', label: names.pullBy, side: defense }];
    case 'sack':
      return [{ field: 'd', label: names.sackBy, side: defense }];
    case 'int':
      return [{ field: 'd', label: names.intBy, side: defense }, passer];
    case 'safety':
      return [{ field: 'd', label: names.safetyBy, side: defense }];
    case 'dtd':
      return [{ field: 'd', label: names.tdBy, side: defense }, passer];
    case 'td':
      return [
        { field: 'r', label: names.tdBy, side: offense },
        { ...passer, extra: { value: 'none', label: t.score.rushTd } },
      ];
    case 'xp':
      return draft.points === 0 ? [] : [{ field: 'r', label: names.xpBy, side: offense }];
    case 'catch':
      return [{ field: 'r', label: names.receiver, side: offense }, passer, ...pull];
    case 'run':
      return [{ field: 'r', label: names.runner, side: offense }, ...pull];
    case 'incomplete':
      return [
        passer,
        ...(flags.pbu || (draft.d !== '' && draft.d !== 'none')
          ? [
              {
                field: 'd' as const,
                label: names.pbuBy,
                side: defense,
                extra: { value: 'none', label: t.score.nobody },
              },
            ]
          : []),
      ];
    case 'qb':
      return [{ field: 'r', label: names.newQb, side: offense }];
    case 'adjust':
    case 'possession':
    case 'timeout':
      return [];
  }
}

/** The quarterback of `side` around the edited spot, as far as `start` and the plays tell. */
export function guessQb(before: Play[], after: Play[], teams: Teams, side: Side, start: Who): string {
  // What the match itself says: the latest change before the spot, else who started.
  const change = [...before].reverse().find((p) => p.type === 'qb' && p.side === side);
  const current = change?.type === 'qb' ? change.r : start;
  if (current) return current;
  const from = (p: Play): ID | null => {
    if (p.type === 'qb') return p.side === side ? p.r : null;
    const passer = 'passer' in p ? p.passer : null;
    if (!passer || passer === 'none') return null;
    return teams[side].players.some((player) => player.id === passer) ? passer : null;
  };
  for (const p of [...before].reverse().concat(after)) {
    const qb = from(p);
    if (qb) return qb;
  }
  return teams[side].players.find((p) => p.isQb)?.id ?? '';
}

/** The form for `play`, or for a new play after `before`. */
export function draftOf(
  play: Play | null,
  before: Play[],
  flags: StatFlags,
  qb: (side: Side) => string,
  first: Side | null,
): Draft {
  const type = typesFor(flags, 'td')[0]!;
  const side = possession(before, first) ?? 'home';
  const blank: Draft = {
    type,
    side,
    r: '',
    d: defaultDefender(type, flags),
    passer: qb(side),
    points: 1,
    fromInt: false,
    delta: '',
    reason: '',
  };
  if (!play || play.type === 'period') return blank;
  const id = (who: Who): string => who ?? '';
  return {
    ...blank,
    type: play.type,
    side: play.side,
    r: 'r' in play ? id(play.r) : '',
    d: 'd' in play ? id(play.d) : '',
    passer: 'passer' in play ? id(play.passer) : qb(play.side),
    points: play.type === 'xp' ? play.points : 1,
    fromInt: play.type === 'dtd' && play.fromInt,
    delta: play.type === 'adjust' ? String(play.delta) : '',
    reason: play.type === 'adjust' ? play.reason : '',
  };
}

/** Null while something required is missing. */
export function playOf(draft: Draft, period: number): Play | null {
  const { side, type } = draft;
  const base = { side, period };
  const who = (value: string): Who => (value === '' || value === 'out' || value === 'none' ? null : value);
  const passer = who(draft.passer);
  switch (type) {
    case 'pull':
    case 'sack':
    case 'safety':
      return { ...base, type, d: who(draft.d) };
    case 'int':
      return { ...base, type, d: who(draft.d), passer };
    case 'td': {
      const r = who(draft.r);
      // A QB who scores ran it in himself.
      const run = draft.passer === 'none' || (r !== null && r === passer);
      return { ...base, type, r, passer: run ? 'none' : passer };
    }
    case 'xp':
      return { ...base, type, points: draft.points, r: draft.points === 0 ? null : who(draft.r) };
    case 'catch':
      return { ...base, type, r: who(draft.r), d: draft.d === 'out' ? 'out' : who(draft.d), passer };
    case 'run':
      return { ...base, type, r: who(draft.r), d: draft.d === 'out' ? 'out' : who(draft.d) };
    case 'incomplete':
      return { ...base, type, d: draft.d === 'none' ? 'none' : who(draft.d), passer };
    case 'dtd':
      return { ...base, type, d: who(draft.d), fromInt: draft.fromInt, passer };
    case 'adjust': {
      const delta = Number(draft.delta);
      const reason = draft.reason.trim();
      if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 50 || !reason) return null;
      return { ...base, type, delta, reason };
    }
    case 'qb': {
      const r = who(draft.r);
      return r === null ? null : { ...base, type, r };
    }
    case 'possession':
    case 'timeout':
      return { ...base, type };
  }
}
