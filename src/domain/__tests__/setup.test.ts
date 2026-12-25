import { describe, expect, it } from 'vitest';
import { DEFAULT_CLOCK } from '../clock';
import {
  TEAM_COLORS,
  defaultSetup,
  lockedChanges,
  parseRoster,
  validateSetup,
  type Setup,
  type SetupPlayer,
  type SetupTeam,
} from '../setup';
import { LEVELS } from '../statLevels';
import { DEFAULT_MVP } from '../stats';

function ids(): () => string {
  let n = 0;
  return () => `id${++n}`;
}

function player(id: string, jersey: string): SetupPlayer {
  return { id, personId: null, name: `P ${id}`, jersey, isQb: false };
}

function team(i: number, size = 5): SetupTeam {
  return {
    id: `t${i}`,
    name: `Đội ${i}`,
    color: TEAM_COLORS[i - 1]!,
    players: Array.from({ length: size }, (_, n) => player(`t${i}p${n + 1}`, String(n + 1))),
  };
}

function valid(): Setup {
  return {
    ...defaultSetup(ids(), '2026-12-23'),
    name: 'Giải mùa đông',
    teams: [team(1), team(2), team(3), team(4)],
  };
}

function edit(change: (s: Setup) => void): Setup {
  const s = valid();
  change(s);
  return s;
}

function codes(change: (s: Setup) => void): string[] {
  return validateSetup(edit(change)).map((i) => i.code);
}

function contrastWithWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05);
}

describe('TEAM_COLORS', () => {
  it('has 8 distinct colours, the first two fixed', () => {
    expect(TEAM_COLORS).toHaveLength(8);
    expect(new Set(TEAM_COLORS).size).toBe(8);
    expect(TEAM_COLORS.slice(0, 2)).toEqual(['#1446b4', '#b22a12']);
  });

  it.each(TEAM_COLORS)('%s carries white text', (color) => {
    expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(contrastWithWhite(color)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('defaultSetup', () => {
  it('starts with four empty teams and the standard settings', () => {
    const s = defaultSetup(ids(), '2026-12-23');
    expect(s).toMatchObject({
      name: '',
      date: '2026-12-23',
      format: 'rrFinal',
      thirdPlace: false,
      fields: 2,
      startTime: '08:00',
      slotMin: 40,
      clock: DEFAULT_CLOCK,
      refsPerMatch: 2,
      stats: LEVELS.basic,
      standingPoints: { win: 3, draw: 1, loss: 0 },
      mvp: DEFAULT_MVP,
      referees: [],
    });
    expect(s.teams.map((t) => t.players)).toEqual([[], [], [], []]);
    expect(s.teams.map((t) => t.color)).toEqual(TEAM_COLORS.slice(0, 4));
    expect(new Set(s.teams.map((t) => t.id)).size).toBe(4);
  });

  it('does not share settings objects with the defaults', () => {
    const s = defaultSetup(ids(), '2026-12-23');
    expect(s.clock).not.toBe(DEFAULT_CLOCK);
    expect(s.stats).not.toBe(LEVELS.basic);
    expect(s.mvp).not.toBe(DEFAULT_MVP);
  });
});

describe('validateSetup', () => {
  it('accepts a valid setup, with or without a QB, with 5 to 15 players', () => {
    expect(validateSetup(valid())).toEqual([]);
    expect(codes((s) => (s.teams[0] = team(1, 15)))).toEqual([]);
    expect(codes((s) => (s.teams[0]!.players[0]!.isQb = true))).toEqual([]);
  });

  it('checks name, date and schedule', () => {
    expect(validateSetup(edit((s) => (s.name = '  ')))).toEqual([{ step: 'info', code: 'nameEmpty' }]);
    for (const date of ['', '23/12/2026', '2026-02-30']) {
      expect(codes((s) => (s.date = date))).toEqual(['dateInvalid']);
    }
    for (const time of ['', '8:00', '24:00', '08:60']) {
      expect(validateSetup(edit((s) => (s.startTime = time)))).toEqual([
        { step: 'schedule', code: 'startTimeInvalid' },
      ]);
    }
    for (const n of [9, 181, NaN]) expect(codes((s) => (s.slotMin = n))).toEqual(['slotMinRange']);
    for (const n of [10, 180]) expect(codes((s) => (s.slotMin = n))).toEqual([]);
  });

  it('checks the clock and the standing points', () => {
    for (const n of [0, 61, NaN]) {
      expect(codes((s) => (s.clock.periodMin = n))).toEqual(['periodMinRange']);
    }
    for (const n of [1, 60]) expect(codes((s) => (s.clock.periodMin = n))).toEqual([]);
    expect(codes((s) => (s.standingPoints = { win: 1, draw: 2, loss: 0 }))).toEqual(['pointsOrder']);
    expect(codes((s) => (s.standingPoints = { win: 3, draw: 0, loss: 1 }))).toEqual(['pointsOrder']);
    expect(codes((s) => (s.standingPoints = { win: 1, draw: 1, loss: 1 }))).toEqual([]);
  });

  it('wants exactly four teams', () => {
    expect(codes((s) => s.teams.pop())).toEqual(['teamCount']);
    expect(codes((s) => s.teams.push(team(5)))).toEqual(['teamCount']);
  });

  it('checks team names and colours', () => {
    expect(validateSetup(edit((s) => (s.teams[1]!.name = ' ')))).toEqual([
      { step: 'teams', code: 'teamNameEmpty', teamId: 't2' },
    ]);
    expect(validateSetup(edit((s) => (s.teams[2]!.name = ' đội 1 ')))).toEqual([
      { step: 'teams', code: 'teamNameDuplicate', teamId: 't3' },
    ]);
    expect(codes((s) => (s.teams[1]!.color = TEAM_COLORS[0]!))).toEqual(['colorDuplicate']);
    expect(codes((s) => (s.teams[1]!.color = '#ffffff'))).toEqual(['colorInvalid']);
  });

  it('checks roster size', () => {
    expect(validateSetup(edit((s) => (s.teams[0] = team(1, 4))))).toEqual([
      { step: 'teams', code: 'rosterTooSmall', teamId: 't1' },
    ]);
    expect(codes((s) => (s.teams[0] = team(1, 16)))).toEqual(['rosterTooLarge']);
  });

  it('checks each player and points at it', () => {
    const at = { step: 'teams', teamId: 't1', playerId: 't1p2' };
    const second = (change: (p: SetupPlayer) => void) =>
      validateSetup(edit((s) => change(s.teams[0]!.players[1]!)));
    expect(second((p) => (p.name = p.jersey = ' '))).toEqual([{ ...at, code: 'playerEmpty' }]);
    for (const jersey of ['1234', 'A1', '-2', '1.5']) {
      expect(second((p) => (p.jersey = jersey))).toEqual([{ ...at, code: 'jerseyInvalid' }]);
    }
    expect(second((p) => (p.jersey = '1'))).toEqual([{ ...at, code: 'jerseyDuplicate' }]);
    expect(second((p) => (p.jersey = '007'))).toEqual([]);
  });

  it('takes a number or a name alone', () => {
    const roster = (change: (players: SetupPlayer[]) => void) =>
      validateSetup(edit((s) => change(s.teams[0]!.players)));
    expect(roster((all) => all.forEach((p) => (p.name = '')))).toEqual([]);
    expect(roster((all) => all.forEach((p) => (p.jersey = '')))).toEqual([]);
  });

  it('needs a number to tell two players with one name apart', () => {
    const twins = (second: string) =>
      validateSetup(
        edit((s) => {
          const [a, b] = s.teams[0]!.players;
          Object.assign(a!, { name: 'Duy', jersey: '' });
          Object.assign(b!, { name: ' duy ', jersey: second });
        }),
      );
    expect(twins('')).toEqual([
      { step: 'teams', teamId: 't1', playerId: 't1p2', code: 'playerNameDuplicate' },
    ]);
    expect(twins('2')).toEqual([]);
  });

  it('allows one QB per team', () => {
    expect(
      validateSetup(
        edit((s) => {
          s.teams[0]!.players[0]!.isQb = true;
          s.teams[0]!.players[1]!.isQb = true;
          s.teams[1]!.players[0]!.isQb = true;
        }),
      ),
    ).toEqual([{ step: 'teams', code: 'qbMultiple', teamId: 't1' }]);
  });
});

describe('parseRoster', () => {
  it('reads the usual ways of writing a roster', () => {
    const text = '7 Duy\n12. Khoa\n#3 - Long\n21\tBảo\n88: Lê Minh\nNam 5\n\n  \nPhúc\n1234 Tín';
    expect(parseRoster(text)).toEqual({
      players: [
        { jersey: '7', name: 'Duy' },
        { jersey: '12', name: 'Khoa' },
        { jersey: '3', name: 'Long' },
        { jersey: '21', name: 'Bảo' },
        { jersey: '88', name: 'Lê Minh' },
        { jersey: '5', name: 'Nam' },
        { jersey: '', name: 'Phúc' },
      ],
      bad: [{ line: 10, text: '1234 Tín' }],
    });
  });

  it('keeps long names, jerseys as typed, duplicates and Windows line ends', () => {
    expect(parseRoster('07 Nguyễn Văn An\r\n7 Trần Thị Bích Ngọc\r\nLê Hoàng Minh #7\r\n')).toEqual({
      players: [
        { jersey: '07', name: 'Nguyễn Văn An' },
        { jersey: '7', name: 'Trần Thị Bích Ngọc' },
        { jersey: '7', name: 'Lê Hoàng Minh' },
      ],
      bad: [],
    });
  });

  it('reads a number or a name alone, and rejects what is neither', () => {
    const { players, bad } = parseRoster('7\n#12\nLê  Minh\n8 9\nTín 1234\n???');
    expect(players).toEqual([
      { jersey: '7', name: '' },
      { jersey: '12', name: '' },
      { jersey: '', name: 'Lê Minh' },
    ]);
    expect(bad.map((b) => b.line)).toEqual([4, 5, 6]);
  });
});

describe('lockedChanges', () => {
  const used = new Set(['t1p1']);
  const locked = (change: (s: Setup) => void) => lockedChanges(valid(), edit(change), used);

  it('names each locked item that changed', () => {
    expect(locked((s) => (s.format = 'rr'))).toEqual(['format']);
    expect(locked((s) => (s.thirdPlace = true))).toEqual(['thirdPlace']);
    expect(locked((s) => (s.fields = 1))).toEqual(['fields']);
    expect(locked((s) => s.teams.pop())).toEqual(['teams']);
    expect(locked((s) => s.teams.push(team(5)))).toEqual(['teams']);
    expect(locked((s) => s.teams.reverse())).toEqual(['teams']);
    expect(locked((s) => s.teams[0]!.players.shift())).toEqual(['playerRemoved']);
    expect(locked((s) => s.teams[1]!.players.push(s.teams[0]!.players.shift()!))).toEqual(['playerRemoved']);
  });

  it('allows edits that do not touch results', () => {
    expect(
      locked((s) => {
        s.name = 'Tên khác';
        s.teams[0]!.name = 'Rồng';
        s.teams[0]!.players[0]!.name = 'Duy';
        s.teams[0]!.players[0]!.jersey = '99';
        s.teams[0]!.players.push(player('new', '50'));
        s.teams[0]!.players.splice(1, 1); // never played
        s.standingPoints = { win: 2, draw: 1, loss: 0 };
        s.mvp = { ...s.mvp, td: 10 };
      }),
    ).toEqual([]);
  });
});
