/** Renders the scorer page over the real store, against the fake server. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { expect, vi } from 'vitest';
import type { ScoreContext, ScoreTeam } from '@/api/contract';
import { activePlays } from '@/domain/play';
import { LEVELS } from '@/domain/statLevels';
import type { LiveState, MatchStatus, Play, PlayRow, StatLevel } from '@/domain/types';
import { context, FakeServer, liveState } from '@/score/__tests__/fakes';
import { db } from '@/score/db';
import { readMatch } from '@/score/matchStore';
import { ScorePage } from '../ScorePage';

const team = (id: string, name: string, color: string, players: [string, string][]): ScoreTeam => ({
  id,
  name,
  color,
  players: players.map(([jersey, player], i) => ({
    id: `${id}${jersey}`,
    name: player,
    jersey,
    isQb: i === 0,
  })),
});

export const home = team('h', 'Cá Mập', '#1446b4', [
  ['7', 'Duy'],
  ['12', 'Khoa'],
  ['88', 'Minh'],
  ['21', 'Nguyễn Hoàng Bảo'],
]);
export const away = team('a', 'Sao Đỏ', '#b22a12', [
  ['9', 'Sơn'],
  ['4', 'Huy'],
  ['11', 'Đạt'],
  ['23', 'Kiệt'],
]);

export function makeServer(
  opts: {
    level?: StatLevel;
    status?: MatchStatus;
    plays?: Play[];
    live?: Partial<LiveState>;
    ctx?: Partial<ScoreContext>;
  } = {},
): FakeServer {
  const { level = 'light', status = 'live', plays = [] } = opts;
  const server = new FakeServer();
  server.ctx = { ...context(), home, away, ...opts.ctx };
  const rows: PlayRow[] = plays.map((data, i) => ({ id: `p${i + 1}`, ord: i + 1, deleted: false, data }));
  const live =
    status === 'scheduled'
      ? null
      : liveState({
          stats: LEVELS[level],
          first: level === 'points' ? null : 'home',
          startQb: { home: 'h7', away: 'a9' },
          ...opts.live,
        });
  server.seed(status, rows, live);
  return server;
}

// The tap guard reads performance.now(); `tap` moves it on as a person's pause between taps would.
const realNow = performance.now.bind(performance);
let skew = 0;
export function useTapClock(): void {
  vi.spyOn(performance, 'now').mockImplementation(() => realNow() + skew);
}

const rendered: FakeServer[] = [];

export function renderScore(server: FakeServer) {
  rendered.push(server);
  const router = createMemoryRouter([{ path: '/g/:token', element: <ScorePage api={server} /> }], {
    initialEntries: ['/g/tok'],
  });
  return render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);
}

export const button = (name: string | RegExp): HTMLElement => screen.getByRole('button', { name });
export const findButton = (name: string | RegExp): Promise<HTMLElement> =>
  screen.findByRole('button', { name });

/** A tap made after a normal pause. */
export async function tap(name: string | RegExp | HTMLElement): Promise<void> {
  const element = name instanceof HTMLElement ? name : await findButton(name);
  skew += 400;
  await act(async () => {
    fireEvent.click(element);
  });
}

export const stored = async (): Promise<Play[]> => activePlays((await readMatch('tok'))!.plays);

/** Empties the database without closing it: a send left over from the last test may still be running. */
export async function emptyDb(): Promise<void> {
  // An open or a send of an earlier test can still be waiting for the send lock, and every test uses the same
  // token. Out of reach, its server cannot answer into the next test's database.
  for (const server of rendered.splice(0)) server.offline = true;
  await Promise.all(db.tables.map((table) => table.clear()));
  localStorage.clear();
}

/** The recorded plays, once there are `count` of them: writes finish after the tap returns. */
export async function recorded(count: number): Promise<Play[]> {
  await waitFor(async () => expect(await stored()).toHaveLength(count));
  return stored();
}
