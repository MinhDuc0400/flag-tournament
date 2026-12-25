import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bundle, OrganizerBundle } from '@/api/contract';
import { LEVELS } from '@/domain/statLevels';
import { t } from '@/i18n/vi';
import { routes } from '@/app/router';
import type { Play } from '@/domain/types';
import { live, makeBundle, playRoundRobin, rows, withMatch } from '../../shared/__tests__/fixtures';

const td = (side: 'home' | 'away', r: string | null, passer: string | 'none' | null): Play => ({
  type: 'td',
  side,
  period: 1,
  r,
  passer,
});

/** rr1 (Cá Mập 6–0) confirmed, rr2 being played. */
function day() {
  let b = withMatch(makeBundle(), 'rr1', {
    status: 'final',
    plays: rows(td('home', 't1-2', 't1-1'), {
      type: 'incomplete',
      side: 'home',
      period: 1,
      d: 'none',
      passer: 't1-1',
    }),
  });
  b = withMatch(b, 'rr2', {
    status: 'live',
    plays: rows(td('home', null, null), td('away', null, 'none'), td('away', null, 'none')),
  });
  return b;
}

let served: Bundle;
let reply: () => Response;
let requests: { url: string; init: RequestInit | undefined }[];

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  served = day();
  reply = () => respond(200, served);
  requests = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return Promise.resolve().then(reply);
  });
  // Scroll restoration calls it; jsdom does not implement it.
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(path = '/v/abc') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);
  return router;
}
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
const button = async (name: string | RegExp) => click(await screen.findByRole('button', { name }));
const tab = (name: keyof typeof t.view.tabs) => button(t.view.tabs[name]);
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('viewer', () => {
  it('opens on the schedule, the match being played first, then by round', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Giải mùa đông');
    expect(screen.getByRole('button', { name: t.view.tabs.matches })).toHaveAttribute('aria-pressed', 'true');
    const [first, ...rounds] = headings();
    expect(first).toBe(t.view.playingNow);
    expect(rounds).toEqual(rounds.map((_, i) => t.day.round(i + 1)));
    const cards = screen.getAllByRole('button', { name: /Lượt \d Sân \d|Chung kết/ });
    expect(cards).toHaveLength(7);
    expect(cards[0]).toHaveTextContent(t.status.unconfirmed);
    expect(screen.getByRole('button', { name: /Chung kết/ })).toHaveTextContent(t.slot.rank(1));
    expect(document.title).toBe('Giải mùa đông');
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
  });

  it('names the winners of semi finals that are not decided', async () => {
    served = makeBundle('semiFinal');
    open();
    expect(await screen.findByRole('button', { name: /Chung kết/ })).toHaveTextContent(
      t.slot.winner('bán kết 1'),
    );
  });

  it('has the four tabs and keeps the tab through a match and back', async () => {
    const router = open();
    await tab('standings');
    expect(screen.getByRole('table', { name: t.standings.title })).toBeInTheDocument();
    await tab('players');
    expect(screen.getByText(t.view.confirmedOnly)).toBeInTheDocument();
    await tab('teams');
    const team = screen.getByRole('region', { name: 'Cá Mập' });
    expect(within(team).getAllByRole('button')).toHaveLength(5);
    expect(within(team).getByRole('button', { name: /Người 11/ })).toHaveTextContent(`1Người 11${t.view.qb}`);
    await click(within(team).getByRole('button', { name: /Người 12/ }));
    expect(router.state.location.pathname).toBe('/v/abc/p/t1-2');
    await click(screen.getByRole('button', { name: new RegExp(t.view.back) }));
    expect(router.state.location.search).toBe('?tab=teams');
    await tab('matches');
    await button(/Lượt 1 Sân 1/);
    expect(router.state.location.pathname).toBe('/v/abc/m/rr1');
    await click(screen.getByRole('button', { name: new RegExp(t.view.back) }));
    expect(router.state.location.pathname).toBe('/v/abc');
    expect(router.state.location.search).toBe('?tab=matches');
  });

  it('opens a player from a ranking row', async () => {
    const router = open('/v/abc?tab=players');
    await click((await screen.findAllByRole('button', { name: /Người 12/ }))[0]!);
    expect(router.state.location.pathname).toBe('/v/abc/p/t1-2');
  });

  it('goes to the schedule from a match opened directly', async () => {
    const router = open('/v/abc/m/rr1');
    await button(new RegExp(t.view.back));
    expect(router.state.location.pathname).toBe('/v/abc');
  });

  it('shows the score, status and plays of a live match', async () => {
    served = withMatch(day(), 'rr2', { live });
    open('/v/abc/m/rr2');
    const score = await screen.findByRole('region', { name: t.day.score });
    const match = served.matches.find((m) => m.key === 'rr2')!;
    const name = (id: string | null) => served.setup.teams.find((x) => x.id === id)!.name;
    expect(score).toHaveTextContent(`${name(match.homeId)}6`);
    expect(score).toHaveTextContent(`${name(match.awayId)}12`);
    expect(score).toHaveTextContent(t.status.unconfirmed);
    expect(screen.getByRole('table', { name: t.score.byPeriod })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.box.totals })).toBeInTheDocument();
    const list = within(screen.getByRole('region', { name: t.score.playList })).getAllByRole('listitem');
    expect(list.map((li) => li.textContent)).toEqual([
      expect.stringContaining('6–12'),
      expect.stringContaining('6–6'),
      expect.stringContaining('6–0'),
    ]);
  });

  it('says a typed result has no stats', async () => {
    served = withMatch(day(), 'rr1', { status: 'final', manual: { home: 20, away: 7 }, plays: [] });
    open('/v/abc/m/rr1');
    expect(await screen.findByText(t.box.manual)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.day.score })).toHaveTextContent('Cá Mập20');
  });

  it('shows every recorded number of a player, from confirmed matches', async () => {
    served = day();
    served.setup.stats = LEVELS.full;
    open('/v/abc/p/t1-1');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('#1 Người 11');
    expect(screen.getByText(t.view.confirmedOnly)).toBeInTheDocument();
    const numbers = screen.getByRole('region', { name: t.view.numbers });
    expect(numbers).toHaveTextContent(`${t.boards.names.passTd}1`);
    expect(numbers).toHaveTextContent(`${t.view.completion}50% (1/2)`);
    for (const label of [t.boards.names.pull, t.boards.names.int, t.boards.names.sack, t.view.pbus]) {
      expect(numbers).toHaveTextContent(label);
    }
    expect(screen.getByRole('region', { name: t.view.perMatch })).toHaveTextContent('ném 1/2');
  });

  it('leaves out completion, breakups and the stats the tournament does not record', async () => {
    served.setup.stats = LEVELS.points;
    open('/v/abc/p/t1-1');
    const numbers = await screen.findByRole('region', { name: t.view.numbers });
    for (const label of [t.view.completion, t.view.pbus, t.boards.names.pull, t.boards.names.sack]) {
      expect(numbers).not.toHaveTextContent(label);
    }
  });

  it.each([
    ['light', false],
    ['basic', true],
    ['full', true],
  ] as const)('at %s, lists catches per match only when recorded', async (level, carries) => {
    served.setup.stats = LEVELS.full;
    served = withMatch(served as OrganizerBundle, 'rr1', { statsOverride: LEVELS[level] });
    open('/v/abc/p/t1-2');
    const matches = await screen.findByRole('region', { name: t.view.perMatch });
    if (carries) expect(matches).toHaveTextContent(t.score.stats.catches(1));
    else expect(matches).not.toHaveTextContent(t.score.stats.catches(1));
    // The grid on top counts the same matches.
    const numbers = screen.getByRole('region', { name: t.view.numbers });
    expect(numbers).toHaveTextContent(`${t.view.catches}${carries ? 1 : 0}`);
  });

  it.each([
    ['basic', false],
    ['full', true],
  ] as const)('in a %s tournament, shows the percentage only with incompletions', async (level, shown) => {
    served = day();
    served.setup.stats = LEVELS[level];
    open('/v/abc/p/t1-1');
    const numbers = await screen.findByRole('region', { name: t.view.numbers });
    expect(numbers).toHaveTextContent(t.view.catches);
    if (shown) expect(numbers).toHaveTextContent(t.view.completion);
    else expect(numbers).not.toHaveTextContent(t.view.completion);
  });

  it('shows catches and the percentage from a match that records more than the tournament', async () => {
    served = withMatch(day() as OrganizerBundle, 'rr1', { statsOverride: LEVELS.full });
    served.setup.stats = LEVELS.light;
    open('/v/abc/p/t1-1');
    const numbers = await screen.findByRole('region', { name: t.view.numbers });
    expect(numbers).toHaveTextContent(t.view.catches);
    expect(numbers).toHaveTextContent(t.view.completion);
  });

  it('says so for an unknown player or match', async () => {
    const router = open('/v/abc/p/nobody');
    expect(await screen.findByText(t.view.noPlayer)).toBeInTheDocument();
    await act(async () => {
      await router.navigate('/v/abc/m/nothing');
    });
    expect(screen.getByText(t.day.matchNotFound)).toBeInTheDocument();
  });

  it('keeps a board expanded through a player page and a new bundle, until the tab changes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const sack = (d: string): Play => ({ type: 'sack', side: 'home', period: 1, d });
    const players = ['t2-1', 't2-2', 't2-3', 't2-4', 't2-5'];
    served = withMatch(served as OrganizerBundle, 'rr1', {
      status: 'final',
      plays: rows(...players.flatMap((id, i) => Array.from({ length: 5 - i }, () => sack(id)))),
    });
    const router = open('/v/abc?tab=players');
    const board = () => within(screen.getByRole('region', { name: t.boards.names.sack }));
    await screen.findByRole('heading', { level: 1 });
    await click(board().getByRole('button', { name: new RegExp(t.boards.showAll(5)) }));
    expect(board().getAllByRole('listitem')).toHaveLength(5);
    expect(router.state.location.search).toContain('full=sack');

    await click(board().getByRole('button', { name: /Người 25/ }));
    await button(new RegExp(t.view.back));
    expect(router.state.location.search).toContain('full=sack');
    expect(board().getAllByRole('listitem')).toHaveLength(5);

    served = { ...served, rev: served.rev + 1, setup: { ...served.setup, name: 'Giải mới' } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Giải mới');
    expect(board().getAllByRole('listitem')).toHaveLength(5);

    await tab('matches');
    expect(router.state.location.search).toBe('?tab=matches');
    await tab('players');
    expect(board().getAllByRole('listitem')).toHaveLength(3);
  });

  it('puts the champion and the full ranking on top once finished', async () => {
    served = playRoundRobin(
      makeBundle('rr'),
      Array.from({ length: 6 }, () => [12, 0] as [number, number]),
    );
    open();
    const champion = await screen.findByRole('region', { name: /Vô địch|Đồng vô địch/ });
    expect(within(champion).getAllByRole('listitem')).toHaveLength(4);
  });

  it('says so for a link that leads nowhere', async () => {
    reply = () => respond(404, { error: 'not-found' });
    open();
    expect(await screen.findByText(t.view.notFound)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.score.retry })).toBeNull();
  });

  it('offers a retry when nothing could be loaded', async () => {
    reply = () => {
      throw new TypeError('offline');
    };
    open();
    const retry = await screen.findByRole('button', { name: t.score.retry });
    reply = () => respond(200, served);
    await click(retry);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Giải mùa đông');
  });

  it('reads again every 10 s during a match, and keeps the screen with its age when that fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    await screen.findByRole('heading', { level: 1 });
    reply = () => {
      throw new TypeError('offline');
    };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(requests).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent(/Cập nhật lúc \d\d:\d\d/);
    expect(screen.getByRole('button', { name: /Chung kết/ })).toBeInTheDocument();
  });

  it('calls only the public API, leaving the HTTP cache to revalidate, with no sign in', async () => {
    open();
    for (const name of ['standings', 'players', 'teams', 'matches'] as const) await tab(name);
    await button(/Lượt 1 Sân 1/);
    await button(new RegExp(t.view.back));
    await tab('teams');
    await click(screen.getAllByRole('button', { name: /Người 12/ })[0]!);
    expect(await screen.findByRole('region', { name: t.view.numbers })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Đăng nhập/ })).toBeNull();
    expect(requests.length).toBeGreaterThan(0);
    for (const { url, init } of requests) {
      expect(url).toBe('/api/public/abc');
      expect(init?.method).toBe('GET');
      expect(init?.cache).toBeUndefined();
    }
  });
});
