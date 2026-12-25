import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { LEVELS } from '@/domain/statLevels';
import type { Play } from '@/domain/types';
import { t } from '@/i18n/vi';
import { BoxScore } from '../BoxScore';
import { Champion } from '../Champion';
import { winnerOf } from '../labels';
import { Leaderboards } from '../Leaderboards';
import { MatchCard } from '../MatchCard';
import { StandingsTable } from '../StandingsTable';
import { makeBundle, playRoundRobin, rows, withMatch } from './fixtures';

const td: Play = { type: 'td', side: 'home', period: 1, r: 't1-2', passer: 't1-1' };
const runTd: Play = { type: 'td', side: 'home', period: 2, r: 't1-2', passer: 'none' };

describe('StandingsTable', () => {
  it('keeps rank, team, W-D-L, difference and points on narrow screens; the rest from 640px', () => {
    const bundle = withMatch(makeBundle(), 'rr1', { status: 'final', manual: { home: 12, away: 6 } });
    render(<StandingsTable bundle={bundle} />);
    const s = t.standings;
    const header = (name: string) => screen.getByRole('columnheader', { name });
    for (const name of [s.rank, s.team, s.record, s.diff, s.pts]) {
      expect(header(name).className).not.toMatch(/(^| )hidden( |$)/);
    }
    for (const name of [s.played, s.won, s.drawn, s.lost, s.pf, s.pa]) {
      expect(header(name).className).toContain('hidden sm:table-cell');
    }
    const first = screen.getByRole('row', { name: /Cá Mập/ });
    expect(within(first).getByText('1-0-0')).toBeInTheDocument();
    expect(within(first).getByText('+6')).toBeInTheDocument();
  });

  it('gives tied teams the same rank', () => {
    render(<StandingsTable bundle={makeBundle()} />);
    const ranks = screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.firstElementChild?.textContent);
    expect(ranks).toEqual(['1', '1', '1', '1']);
  });
});

const renderBoards = (bundle: ReturnType<typeof makeBundle>) =>
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Leaderboards bundle={bundle} />
    </MemoryRouter>,
  );

describe('Leaderboards', () => {
  const played = () => {
    let b = makeBundle();
    b = withMatch(b, 'rr1', { status: 'final', plays: rows(td, runTd) });
    return withMatch(b, 'rr2', { status: 'final', manual: { home: 6, away: 0 } });
  };

  it('shows value, average, the note, missing matches and the TD breakdown', () => {
    renderBoards(played());
    expect(screen.getByText(t.boards.averageNote)).toBeInTheDocument();
    const board = screen.getByRole('region', { name: t.boards.names.td });
    expect(within(board).getByText('#2 Người 12')).toBeInTheDocument();
    expect(within(board).getByText(t.boards.perMatch('2,0'))).toBeInTheDocument();
    expect(within(board).getByText(t.boards.tdKinds(1, 1, 0))).toBeInTheDocument();
    // The typed match lacks every stat, so it is named once, above the boards.
    const all = screen.getByText(t.boards.missingAll('Lượt 1 Sân 2'));
    expect(all.closest('section')).toBeNull();
    expect(screen.queryByText(t.boards.missing('Lượt 1 Sân 2'))).toBeNull();
    const sacks = screen.getByRole('region', { name: t.boards.names.sack });
    expect(within(sacks).getByText(t.boards.empty)).toBeInTheDocument();
  });

  it('leaves out the boards of stats the tournament does not record', () => {
    const bundle = makeBundle();
    bundle.setup.stats = LEVELS.points;
    renderBoards(bundle);
    for (const key of ['pull', 'int', 'sack'] as const) {
      expect(screen.queryByRole('region', { name: t.boards.names[key] })).toBeNull();
    }
    expect(screen.getByRole('region', { name: t.boards.names.mvp })).toBeInTheDocument();
  });
});

describe('Leaderboards, missing matches and order', () => {
  const region = (key: keyof typeof t.boards.names) =>
    screen.getByRole('region', { name: t.boards.names[key] });

  it('names a match missing from one board only on that board', () => {
    let b = withMatch(makeBundle(), 'rr1', {
      status: 'final',
      statsOverride: LEVELS.light,
      plays: rows(td),
    });
    b = withMatch(b, 'rr2', { status: 'final', manual: { home: 6, away: 0 } });
    renderBoards(b);
    expect(screen.getByText(t.boards.missingAll('Lượt 1 Sân 2'))).toBeInTheDocument();
    const light = t.boards.missing('Lượt 1 Sân 1');
    expect(within(region('catch')).getByText(light)).toBeInTheDocument();
    expect(screen.getAllByText(light)).toHaveLength(1);
    expect(within(region('mvp')).queryByText(/Thiếu stats/)).toBeNull();
  });

  it('puts the boards asked about most first, without the ones not recorded', () => {
    const bundle = makeBundle();
    const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    const order = ['catch', 'pull', 'td', 'passTd', 'points', 'int', 'sack', 'mvp'] as const;
    const first = renderBoards(bundle);
    expect(headings()).toEqual(order.map((key) => t.boards.names[key]));
    first.unmount();
    bundle.setup.stats = LEVELS.points;
    renderBoards(bundle);
    expect(headings()).toEqual(
      (['td', 'passTd', 'points', 'mvp'] as const).map((key) => t.boards.names[key]),
    );
  });
});

describe('Leaderboards, short boards', () => {
  const PLAYERS = ['t1-1', 't1-2', 't1-3', 't1-4', 't1-5', 't2-1', 't2-2'];

  /** The sack board holds one player for each value. */
  const sacks = (values: number[]) => {
    const plays = values.flatMap((value, i) =>
      Array.from({ length: value }, (): Play => ({ type: 'sack', side: 'home', period: 1, d: PLAYERS[i]! })),
    );
    renderBoards(withMatch(makeBundle(), 'rr1', { status: 'final', plays: rows(...plays) }));
    return within(screen.getByRole('region', { name: t.boards.names.sack }));
  };
  const ranks = (board: ReturnType<typeof sacks>) =>
    board.queryAllByRole('listitem').map((row) => row.querySelector('span')!.textContent);

  it.each([
    [[5, 4, 3, 2, 1], ['1', '2', '3'], null, 5],
    [[5, 4, 2, 2, 1], ['1', '2', '3', '3'], null, 5],
    [[1, 1, 1, 1, 1, 1, 1], ['1', '1', '1', '1', '1'], [2, 1], 7],
    [[5, 4, 3], ['1', '2', '3'], null, null],
  ] as const)('shows the top of %j', (values, shown, tie, all) => {
    const board = sacks([...values]);
    expect(ranks(board)).toEqual(shown);
    if (tie) expect(board.getByText(t.boards.moreTied(tie[0], tie[1]))).toBeInTheDocument();
    else expect(board.queryByText(/cùng hạng/)).toBeNull();
    if (all === null) expect(board.queryByRole('button')).toBeNull();
    else expect(board.getByRole('button')).toHaveTextContent(t.boards.showAll(all));
  });

  it('shows every row on request, and goes back', () => {
    const board = sacks([1, 1, 1, 1, 1, 1, 1]);
    const toggle = board.getByRole('button');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAccessibleName(new RegExp(t.boards.names.sack));
    fireEvent.click(toggle);
    expect(ranks(board)).toHaveLength(7);
    expect(board.queryByText(/cùng hạng/)).toBeNull();
    expect(board.getByRole('button')).toHaveTextContent(t.boards.showLess);
    expect(board.getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(board.getByRole('button'));
    expect(ranks(board)).toHaveLength(5);
  });
});

describe('MatchCard', () => {
  it('marks a match that is not confirmed and names empty slots', () => {
    const bundle = withMatch(makeBundle(), 'rr1', { status: 'live', plays: rows(td) });
    const open = vi.fn();
    render(<MatchCard bundle={bundle} match={bundle.matches[0]!} onOpen={open} />);
    const card = screen.getByRole('button');
    expect(card).toHaveTextContent(t.status.unconfirmed);
    expect(card).toHaveTextContent('Cá Mập6');
    fireEvent.click(card);
    expect(open).toHaveBeenCalledWith(bundle.matches[0]);
  });

  it('labels the slots of matches still to be decided', () => {
    const rr = makeBundle('rrFinal');
    render(<MatchCard bundle={rr} match={rr.matches.at(-1)!} onOpen={() => {}} />);
    expect(screen.getByText('Hạng 1 vòng tròn')).toBeInTheDocument();
    const semi = makeBundle('semiFinal');
    render(<MatchCard bundle={semi} match={semi.matches.at(-1)!} onOpen={() => {}} />);
    expect(screen.getByText('Thắng bán kết 1')).toBeInTheDocument();
    expect(screen.getByText('Thắng bán kết 2')).toBeInTheDocument();
  });
});

describe('winnerOf', () => {
  const winner = (patch: Parameters<typeof withMatch>[2]) =>
    winnerOf(withMatch(makeBundle(), 'rr1', patch).matches[0]!);
  const awayTd: Play = { type: 'td', side: 'away', period: 1, r: null, passer: null };

  it('names the side ahead of a final match, from plays or a typed result', () => {
    expect(winner({ status: 'final', plays: rows(td) })).toBe('home');
    expect(winner({ status: 'final', plays: rows(awayTd) })).toBe('away');
    expect(winner({ status: 'final', manual: { home: 12, away: 6 } })).toBe('home');
    expect(winner({ status: 'final', manual: { home: 6, away: 12 } })).toBe('away');
  });

  it('is null for a draw and for a match not finished', () => {
    expect(winner({ status: 'final', plays: rows(td, awayTd) })).toBeNull();
    expect(winner({ status: 'final', manual: { home: 0, away: 0 } })).toBeNull();
    expect(winner({})).toBeNull();
    expect(winner({ status: 'live', plays: rows(td) })).toBeNull();
    expect(winner({ status: 'review', plays: rows(td) })).toBeNull();
  });
});

describe('MatchCard results', () => {
  const card = (patch: Parameters<typeof withMatch>[2]) => {
    const bundle = withMatch(makeBundle(), 'rr1', patch);
    const { container } = render(<MatchCard bundle={bundle} match={bundle.matches[0]!} onOpen={() => {}} />);
    return {
      text: container.textContent,
      results: [...container.querySelectorAll('[data-result]')].map((row) => row.getAttribute('data-result')),
    };
  };

  it('marks the winner and the loser of a finished match', () => {
    expect(card({ status: 'final', manual: { home: 12, away: 6 } }).results).toEqual(['won', 'lost']);
  });

  it('shows a typed 0-0 as a draw with a score', () => {
    const { results, text } = card({ status: 'final', manual: { home: 0, away: 0 } });
    expect(results).toEqual(['drawn', 'drawn']);
    expect(text).toContain('Cá Mập0');
    expect(text).toContain('Sao Đỏ0');
  });

  it('names no winner while a match is being played', () => {
    const { results, text } = card({ status: 'live', plays: rows(td) });
    expect(results).toEqual([]);
    expect(text).toContain('Cá Mập6');
  });

  it('shows no number before the start', () => {
    const { results, text } = card({});
    expect(results).toEqual([]);
    expect(text).toContain('Cá MậpSao Đỏ');
  });

  it('leaves the stripe of an undecided side without a colour', () => {
    const bundle = makeBundle('rrFinal');
    render(<MatchCard bundle={bundle} match={bundle.matches.at(-1)!} onOpen={() => {}} />);
    const name = screen.getByText('Hạng 1 vòng tròn');
    const stripe = name.parentElement!.firstElementChild as HTMLElement;
    expect(stripe.style.backgroundColor).toBe('');
  });
});

describe('Champion', () => {
  const all = (scores: [number, number][]) => playRoundRobin(makeBundle('rr'), scores);

  it('shows nothing while matches remain', () => {
    const { container } = render(<Champion bundle={makeBundle('rr')} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('names the winner, or every team sharing first place', () => {
    render(
      <Champion
        bundle={all([
          [6, 0],
          [6, 0],
          [6, 0],
          [6, 0],
          [6, 0],
          [6, 0],
        ])}
      />,
    );
    expect(screen.getByRole('region', { name: t.champion.one })).toHaveTextContent('Cá Mập');
    render(
      <Champion
        bundle={all([
          [6, 6],
          [6, 6],
          [6, 6],
          [6, 6],
          [6, 6],
          [6, 6],
        ])}
      />,
    );
    const shared = screen.getByRole('region', { name: t.champion.shared });
    expect(shared).toHaveTextContent('Cá Mập, Sao Đỏ, Đại Bàng, Rồng Xanh');
  });
});

describe('BoxScore', () => {
  it('shows periods, team totals including unknown players, player lines and the unknown count', () => {
    const unknown: Play = { type: 'pull', side: 'away', period: 1, d: null };
    const bundle = withMatch(makeBundle(), 'rr1', { status: 'final', plays: rows(td, unknown, runTd) });
    render(<BoxScore bundle={bundle} match={bundle.matches[0]!} />);
    const periods = screen.getByRole('table', { name: t.score.byPeriod });
    expect(within(periods).getByRole('row', { name: /Hiệp 2/ })).toHaveTextContent('60');
    const totals = screen.getByRole('region', { name: t.box.totals });
    expect(totals).toHaveTextContent(t.score.stats.pulls(1));
    expect(totals).toHaveTextContent(t.score.stats.td(2));
    expect(screen.getByText('#1 Người 11')).toBeInTheDocument();
    expect(screen.getByText(t.score.unknownCount(1))).toBeInTheDocument();
  });

  it.each([
    ['light', false, false],
    ['basic', true, false],
    ['full', true, true],
  ] as const)('at %s, shows completions and catches only when recorded', (level, carries, incompletes) => {
    const bundle = withMatch(makeBundle(), 'rr1', {
      status: 'final',
      statsOverride: LEVELS[level],
      plays: rows(td, runTd),
    });
    render(<BoxScore bundle={bundle} match={bundle.matches[0]!} />);
    const totals = screen.getByRole('region', { name: t.box.totals });
    const passer = screen.getByText('#1 Người 11').parentElement!;
    const scorer = screen.getByText('#2 Người 12').parentElement!;
    for (const [element, text, recorded] of [
      [totals, t.score.stats.passing(1, 1), incompletes],
      [totals, t.score.stats.catches(1), carries],
      [totals, t.score.stats.runs(1), carries],
      [passer, t.score.stats.passing(1, 1), incompletes],
      [scorer, t.score.stats.catches(1), carries],
      [scorer, t.score.stats.runs(1), carries],
    ] as const) {
      if (recorded) expect(element).toHaveTextContent(text);
      else expect(element).not.toHaveTextContent(text);
    }
    expect(passer).toHaveTextContent(t.score.stats.passTd(1));
    expect(scorer).toHaveTextContent(t.score.stats.td(2));
  });

  it('leaves out a player with nothing to show, such as a QB intercepted while offense is off', () => {
    const int: Play = { type: 'int', side: 'home', period: 1, d: 't2-2', passer: 't1-1' };
    const bundle = withMatch(makeBundle(), 'rr1', {
      status: 'final',
      statsOverride: LEVELS.light,
      plays: rows(int),
    });
    render(<BoxScore bundle={bundle} match={bundle.matches[0]!} />);
    expect(screen.getByText('#2 Người 22')).toBeInTheDocument();
    expect(screen.queryByText('#1 Người 11')).toBeNull();
    expect(screen.queryByRole('heading', { level: 4, name: 'Cá Mập' })).toBeNull();
  });

  it('says a typed result has no stats and shows no period table', () => {
    const bundle = withMatch(makeBundle(), 'rr1', { status: 'final', manual: { home: 20, away: 0 } });
    render(<BoxScore bundle={bundle} match={bundle.matches[0]!} />);
    expect(screen.getByText(t.box.manual)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
