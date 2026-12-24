import type { ID, Play, StatFlags, Who } from './types';

export interface StatLine {
  passTd: number;
  completions: number;
  attempts: number;
  catches: number;
  runs: number;
  catchTd: number;
  runTd: number;
  defTd: number;
  xpPoints: number;
  safetyPoints: number;
  pulls: number;
  ints: number;
  sacks: number;
  pbus: number;
}
type Field = keyof StatLine;

export function emptyLine(): StatLine {
  return {
    passTd: 0,
    completions: 0,
    attempts: 0,
    catches: 0,
    runs: 0,
    catchTd: 0,
    runTd: 0,
    defTd: 0,
    xpPoints: 0,
    safetyPoints: 0,
    pulls: 0,
    ints: 0,
    sacks: 0,
    pbus: 0,
  };
}

function lineFor(lines: Map<ID, StatLine>, id: ID): StatLine {
  let line = lines.get(id);
  if (!line) {
    line = emptyLine();
    lines.set(id, line);
  }
  return line;
}

export function matchStats(plays: Play[]): Map<ID, StatLine> {
  const lines = new Map<ID, StatLine>();
  // null (unknown), 'out' and 'none' are not players.
  const add = (who: Who, field: Field, n = 1): void => {
    if (who === null || who === 'out' || who === 'none') return;
    lineFor(lines, who)[field] += n;
  };

  for (const p of plays) {
    switch (p.type) {
      case 'td':
        if (p.passer === 'none') {
          add(p.r, 'runTd');
          add(p.r, 'runs');
        } else {
          add(p.passer, 'passTd');
          add(p.passer, 'completions');
          add(p.passer, 'attempts');
          add(p.r, 'catchTd');
          add(p.r, 'catches');
        }
        break;
      case 'xp':
        if (p.points > 0) add(p.r, 'xpPoints', p.points);
        break;
      case 'catch':
        add(p.r, 'catches');
        add(p.passer, 'completions');
        add(p.passer, 'attempts');
        add(p.d, 'pulls');
        break;
      case 'run':
        add(p.r, 'runs');
        add(p.d, 'pulls');
        break;
      case 'incomplete':
        add(p.passer, 'attempts');
        add(p.d, 'pbus');
        break;
      case 'pull':
        add(p.d, 'pulls');
        break;
      case 'int':
        add(p.d, 'ints');
        add(p.passer, 'attempts');
        break;
      case 'sack':
        add(p.d, 'sacks');
        break;
      case 'safety':
        add(p.d, 'safetyPoints', 2);
        break;
      case 'dtd':
        add(p.d, 'defTd');
        if (p.fromInt) {
          add(p.d, 'ints');
          add(p.passer, 'attempts');
        }
        break;
    }
  }
  return lines;
}

export interface MvpWeights {
  passTd: number;
  td: number;
  point: number;
  int: number;
  sack: number;
  pull: number;
  pbu: number;
}
export const DEFAULT_MVP: MvpWeights = {
  passTd: 4,
  td: 6,
  point: 1,
  int: 4,
  sack: 2,
  pull: 1,
  pbu: 1,
};

export const tds = (l: StatLine): number => l.catchTd + l.runTd + l.defTd;
export const points = (l: StatLine): number => tds(l) * 6 + l.xpPoints + l.safetyPoints;

export function mvpScore(l: StatLine, w: MvpWeights): number {
  const score =
    l.passTd * w.passTd +
    tds(l) * w.td +
    (l.xpPoints + l.safetyPoints) * w.point +
    l.ints * w.int +
    l.sacks * w.sack +
    l.pulls * w.pull +
    l.pbus * w.pbu;
  // Keeps decimal weights from breaking ties (0.1 + 0.2 !== 0.3).
  return Math.round(score * 1000) / 1000;
}

export type BoardKey = 'passTd' | 'td' | 'catch' | 'points' | 'pull' | 'int' | 'sack' | 'mvp';
/** Finished matches only. */
export interface StatMatch {
  id: ID;
  label: string;
  teamIds: [ID, ID];
  flags: StatFlags;
  manual: boolean;
  plays: Play[];
}
export interface BoardRow {
  playerId: ID;
  teamId: ID;
  value: number;
  perMatch: number;
  rank: number;
  line: StatLine;
}
export interface Board {
  key: BoardKey;
  rows: BoardRow[];
  /** Ids of the matches that did not record this board's stat. */
  missing: ID[];
}

interface BoardDef {
  key: BoardKey;
  value: (l: StatLine, w: MvpWeights) => number;
  shown: (tournament: StatFlags) => boolean;
  /** Whether a non-manual match with `match` flags records this stat. */
  records: (match: StatFlags, tournament: StatFlags) => boolean;
  /** The value counts only the matches that record the stat: others hold some of it, not all. */
  recordedOnly?: boolean;
}

const always = (): boolean => true;
const flagged = (key: 'pull' | 'int' | 'sack', value: BoardDef['value']): BoardDef => ({
  key,
  value,
  shown: (t) => t[key],
  records: (m) => m[key],
});

const BOARDS: BoardDef[] = [
  { key: 'passTd', value: (l) => l.passTd, shown: always, records: always },
  { key: 'td', value: tds, shown: always, records: always },
  {
    key: 'catch',
    value: (l) => l.catches,
    shown: (t) => t.offense,
    records: (m) => m.offense,
    // TD catches are known at every level; on their own they would not compare with a full count.
    recordedOnly: true,
  },
  { key: 'points', value: points, shown: always, records: always },
  flagged('pull', (l) => l.pulls),
  flagged('int', (l) => l.ints),
  flagged('sack', (l) => l.sacks),
  {
    key: 'mvp',
    value: mvpScore,
    shown: always,
    // Only the stats the score uses: a match without catches or incompletions lacks nothing for it.
    records: (m, t) => (['pull', 'int', 'sack', 'pbu'] as const).every((k) => !t[k] || m[k]),
  },
];

function sumLines(matches: Map<ID, StatLine>[]): Map<ID, StatLine> {
  const total = new Map<ID, StatLine>();
  for (const lines of matches) {
    for (const [id, line] of lines) {
      const sum = lineFor(total, id);
      for (const field of Object.keys(line) as Field[]) sum[field] += line[field];
    }
  }
  return total;
}

/** Sorts by value (ties by player id) and gives equal values the same rank: 1, 1, 3. */
function ranked(rows: Omit<BoardRow, 'rank'>[]): BoardRow[] {
  const sorted = [...rows].sort((a, b) => b.value - a.value || (a.playerId < b.playerId ? -1 : 1));
  let rank = 0;
  return sorted.map((row, i) => {
    if (row.value !== sorted[i - 1]?.value) rank = i + 1;
    return { ...row, rank };
  });
}

export function leaderboards(
  matches: StatMatch[],
  teamOf: (playerId: ID) => ID,
  tournamentFlags: StatFlags,
  w: MvpWeights,
): Board[] {
  const played = matches.map((match) => ({ match, lines: matchStats(match.plays) }));
  const totals = sumLines(played.map((p) => p.lines));

  return BOARDS.filter((def) => def.shown(tournamentFlags)).map((def) => {
    const records = (m: StatMatch): boolean => !m.manual && def.records(m.flags, tournamentFlags);
    const recorded = played.filter((p) => records(p.match));
    const recordedTotals = sumLines(recorded.map((p) => p.lines));

    const rows = [...totals].flatMap(([playerId, line]) => {
      const counted = def.value(recordedTotals.get(playerId) ?? emptyLine(), w);
      const value = def.recordedOnly ? counted : def.value(line, w);
      if (value <= 0) return [];
      const teamId = teamOf(playerId);
      const teamMatches = recorded.filter((p) => p.match.teamIds.includes(teamId)).length;
      const perMatch = teamMatches === 0 ? 0 : counted / teamMatches;
      return [{ playerId, teamId, value, perMatch, line }];
    });

    return {
      key: def.key,
      rows: ranked(rows),
      missing: matches.filter((m) => !records(m)).map((m) => m.id),
    };
  });
}
