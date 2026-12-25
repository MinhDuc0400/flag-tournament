import { DEFAULT_CLOCK } from './clock';
import { LEVELS } from './statLevels';
import { DEFAULT_MVP, type MvpWeights } from './stats';
import type { ClockConfig, ID, StatFlags } from './types';

/** All dark enough for white text, and far enough apart to tell teams apart outdoors. */
export const TEAM_COLORS: string[] = [
  '#1446b4', // blue
  '#b22a12', // red
  '#15803d', // green
  '#111827', // black
  '#7e22ce', // purple
  '#a16207', // gold
  '#db2777', // pink
  '#6b7280', // grey
];

export interface SetupPlayer {
  id: ID;
  personId: ID | null;
  name: string;
  jersey: string;
  isQb: boolean;
}
export interface SetupTeam {
  id: ID;
  name: string;
  color: string;
  players: SetupPlayer[];
}
export type Format = 'rr' | 'rrFinal' | 'semiFinal';
export interface StandingPoints {
  win: number;
  draw: number;
  loss: number;
}
/** `teams` is in seed order 1..4. */
export interface Setup {
  name: string;
  date: string; // YYYY-MM-DD
  format: Format;
  thirdPlace: boolean;
  fields: 1 | 2;
  startTime: string; // HH:MM
  slotMin: number;
  clock: ClockConfig;
  refsPerMatch: 1 | 2;
  stats: StatFlags;
  standingPoints: StandingPoints;
  mvp: MvpWeights;
  teams: SetupTeam[];
  referees: { id: ID; name: string }[];
}

export function defaultSetup(newId: () => ID, today: string): Setup {
  return {
    name: '',
    date: today,
    format: 'rrFinal',
    thirdPlace: false,
    fields: 2,
    startTime: '08:00',
    slotMin: 40,
    clock: { ...DEFAULT_CLOCK },
    refsPerMatch: 2,
    stats: { ...LEVELS.basic },
    standingPoints: { win: 3, draw: 1, loss: 0 },
    mvp: { ...DEFAULT_MVP },
    teams: TEAM_COLORS.slice(0, 4).map((color) => ({ id: newId(), name: '', color, players: [] })),
    referees: [],
  };
}

export type SetupStep = 'info' | 'teams' | 'format' | 'schedule' | 'clock' | 'points' | 'refs';
/** Everything `validateSetup` can report; each has a text in `t.setup.issues`. */
export const SETUP_ISSUE_CODES = [
  'nameEmpty',
  'dateInvalid',
  'teamCount',
  'teamNameEmpty',
  'teamNameDuplicate',
  'colorInvalid',
  'colorDuplicate',
  'rosterTooSmall',
  'rosterTooLarge',
  'playerEmpty',
  'playerNameDuplicate',
  'jerseyInvalid',
  'jerseyDuplicate',
  'qbMultiple',
  'startTimeInvalid',
  'slotMinRange',
  'periodMinRange',
  'pointsOrder',
] as const;
export type SetupIssueCode = (typeof SETUP_ISSUE_CODES)[number];
export interface SetupIssue {
  step: SetupStep;
  code: SetupIssueCode;
  teamId?: ID;
  playerId?: ID;
}

const TEAM_COUNT = 4;
const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;

function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  // Date.parse rolls 30 February over into March.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

const inRange = (n: number, min: number, max: number): boolean => n >= min && n <= max;

const fold = (name: string): string => name.trim().normalize('NFC').toLocaleLowerCase('vi');

/** Duplicates are reported on the later occurrence. */
function teamIssues(teams: SetupTeam[]): SetupIssue[] {
  const issues: SetupIssue[] = [];
  const add = (code: SetupIssueCode, teamId: ID, playerId?: ID): void => {
    issues.push({ step: 'teams', code, teamId, ...(playerId !== undefined && { playerId }) });
  };
  const names = new Set<string>();
  const colors = new Set<string>();

  for (const team of teams) {
    const name = fold(team.name);
    if (!name) add('teamNameEmpty', team.id);
    else if (names.has(name)) add('teamNameDuplicate', team.id);
    names.add(name);

    if (!TEAM_COLORS.includes(team.color)) add('colorInvalid', team.id);
    else if (colors.has(team.color)) add('colorDuplicate', team.id);
    colors.add(team.color);

    if (team.players.length < MIN_PLAYERS) add('rosterTooSmall', team.id);
    if (team.players.length > MAX_PLAYERS) add('rosterTooLarge', team.id);

    const jerseys = new Set<string>();
    // Only the name tells players without a number apart.
    const bareNames = new Set<string>();
    for (const p of team.players) {
      const jersey = p.jersey.trim();
      if (!jersey) {
        const bare = fold(p.name);
        if (!bare) add('playerEmpty', team.id, p.id);
        else if (bareNames.has(bare)) add('playerNameDuplicate', team.id, p.id);
        bareNames.add(bare);
        continue;
      }
      if (!/^\d{1,3}$/.test(jersey)) add('jerseyInvalid', team.id, p.id);
      else if (jerseys.has(jersey)) add('jerseyDuplicate', team.id, p.id);
      jerseys.add(jersey);
    }
    if (team.players.filter((p) => p.isQb).length > 1) add('qbMultiple', team.id);
  }
  return issues;
}

export function validateSetup(s: Setup): SetupIssue[] {
  const issues: SetupIssue[] = [];
  const add = (step: SetupStep, code: SetupIssueCode): void => {
    issues.push({ step, code });
  };

  if (!s.name.trim()) add('info', 'nameEmpty');
  if (!isDate(s.date)) add('info', 'dateInvalid');
  if (s.teams.length !== TEAM_COUNT) add('teams', 'teamCount');
  issues.push(...teamIssues(s.teams));
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.startTime)) add('schedule', 'startTimeInvalid');
  if (!inRange(s.slotMin, 10, 180)) add('schedule', 'slotMinRange');
  if (!inRange(s.clock.periodMin, 1, 60)) add('clock', 'periodMinRange');
  const { win, draw, loss } = s.standingPoints;
  if (!(win >= draw && draw >= loss)) add('points', 'pointsOrder');
  return issues;
}

type RosterLine = { jersey: string; name: string };

/** "7 Duy", "12. Khoa", "#3 - Long" or "Nam 5"; also a number or a name alone. */
function parseRosterLine(line: string): RosterLine | null {
  const numberOnly = /^#?\s*(\d{1,3})$/.exec(line);
  if (numberOnly?.[1]) return { jersey: numberOnly[1], name: '' };
  if (/\p{L}/u.test(line) && !/[\d#]/.test(line)) return { jersey: '', name: line.replace(/\s+/g, ' ') };
  const numberFirst = /^#?\s*(\d{1,3})(?:\s*[.:,)\-–]\s*|\s+)(.+)$/.exec(line);
  const nameFirst = /^([^\d#].*?)(?:\s*[.:,\-–]\s*|\s+)#?\s*(\d{1,3})$/.exec(line);
  const jersey = numberFirst?.[1] ?? nameFirst?.[2];
  const name = (numberFirst?.[2] ?? nameFirst?.[1])?.replace(/\s+/g, ' ').trim();
  if (jersey === undefined || !name || !/\p{L}/u.test(name)) return null;
  return { jersey, name };
}

export function parseRoster(text: string): {
  players: RosterLine[];
  bad: { line: number; text: string }[];
} {
  const players: RosterLine[] = [];
  const bad: { line: number; text: string }[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const player = parseRosterLine(line);
    if (player) players.push(player);
    else bad.push({ line: i + 1, text: line });
  });
  return { players, bad };
}

export type LockedChange = 'format' | 'thirdPlace' | 'fields' | 'teams' | 'playerRemoved';

/** What is locked once the first match has started. `used` = ids of players who have plays. */
export function lockedChanges(prev: Setup, next: Setup, used: Set<ID>): LockedChange[] {
  const changes: LockedChange[] = [];
  if (prev.format !== next.format) changes.push('format');
  if (prev.thirdPlace !== next.thirdPlace) changes.push('thirdPlace');
  if (prev.fields !== next.fields) changes.push('fields');

  const sameTeams =
    prev.teams.length === next.teams.length && prev.teams.every((t, i) => t.id === next.teams[i]?.id);
  if (!sameTeams) changes.push('teams');

  // Moving a player to another team counts as removing them: their plays belong to the old one.
  const removed = prev.teams.some((team) => {
    const kept = new Set(next.teams.find((t) => t.id === team.id)?.players.map((p) => p.id));
    return team.players.some((p) => used.has(p.id) && !kept.has(p.id));
  });
  if (removed) changes.push('playerRemoved');
  return changes;
}
