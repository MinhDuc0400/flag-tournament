/** The match day calls in memory, and a router to show a page in. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { vi } from 'vitest';
import { ApiError, NetworkError } from '@/api/client';
import type { OrganizerBundle, PatchMatchBody, TournamentAction } from '@/api/contract';
import { resolvePairings } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import type { PlayRow } from '@/domain/types';
import { withMatch } from '../../shared/__tests__/fixtures';
import type { MatchDayApi } from '../api';
import { MatchPage } from '../MatchPage';
import { TournamentPage } from '../TournamentPage';

export class FakeDay implements MatchDayApi {
  offline = false;
  /** Thrown by the next edit. */
  editErrors: ApiError[] = [];
  /** Run before the next edit is answered: someone else's change. */
  beforeEdit: (() => void) | null = null;
  edits: { rev: number; plays: PlayRow[] }[] = [];
  patches: PatchMatchBody[] = [];
  manuals: { home: number; away: number }[] = [];
  cleared: string[] = [];
  tokens = 0;
  picks: string[][] = [];
  actions: TournamentAction[] = [];

  /** Replies to edits and patches wait for this. */
  private gate: Promise<void> | null = null;

  constructor(public bundle: OrganizerBundle) {}

  /** Holds edits and patches until the returned function is called. */
  hold(): () => Promise<void> {
    let release = () => {};
    this.gate = new Promise((resolve) => (release = resolve));
    return () => act(async () => release());
  }

  change(next: OrganizerBundle): OrganizerBundle {
    this.bundle = { ...next, rev: this.bundle.rev + 1 };
    return this.bundle;
  }

  private read(): OrganizerBundle {
    if (this.offline) throw new NetworkError();
    return structuredClone(this.bundle);
  }
  get = async () => this.read();
  getMatch = async (id: string) => {
    const bundle = this.read();
    if (!bundle.matches.some((m) => m.id === id)) throw new ApiError('not-found', 404);
    return bundle;
  };
  newToken = async (id: string) => {
    const token = `new-${++this.tokens}`;
    return this.change({ ...this.bundle, tokens: { ...this.bundle.tokens, [id]: token } });
  };
  patchMatch = async (id: string, body: PatchMatchBody) => {
    this.patches.push(body);
    await this.gate;
    return this.change(withMatch(this.bundle, id, body));
  };
  setManual = async (id: string, home: number, away: number) => {
    this.manuals.push({ home, away });
    return this.change(withMatch(this.bundle, id, { manual: { home, away }, status: 'final' }));
  };
  clearManual = async (id: string) => {
    this.cleared.push(id);
    return this.change(withMatch(this.bundle, id, { manual: null, status: 'scheduled' }));
  };
  editPlays = async (id: string, rev: number, plays: PlayRow[]) => {
    this.edits.push({ rev, plays });
    await this.gate;
    this.beforeEdit?.();
    this.beforeEdit = null;
    const error = this.editErrors.shift();
    if (error) throw error;
    if (this.offline) throw new NetworkError();
    if (rev !== this.bundle.rev) throw new ApiError('stale', 409);
    return structuredClone(this.change(withMatch(this.bundle, id, { plays })));
  };
  setState = async (_id: string, action: TournamentAction) => {
    this.actions.push(action);
    const state = action === 'archive' ? 'archived' : action === 'delete' ? 'deleted' : 'active';
    return this.change({ ...this.bundle, state });
  };
  setPicks = async (_id: string, order: string[]) => {
    this.picks.push(order);
    const picked = { ...this.bundle, picks: [order] };
    const pairs = resolvePairings(bracketOf(picked), tableOf(picked));
    return this.change(pairs.reduce((b, { id, ...pair }) => withMatch(b, id, pair), picked));
  };
}

export function show(api: FakeDay, path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>trang chủ</p> },
      { path: '/t/:id', element: <TournamentPage api={api} /> },
      { path: '/m/:id', element: <MatchPage api={api} /> },
      { path: '*', element: <p>khác</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);
  return router;
}

// Confirm sheets ignore taps made right after they open; `tap` moves the clock on as a person would.
const realNow = performance.now.bind(performance);
let skew = 0;
export function useTapClock(): void {
  vi.spyOn(performance, 'now').mockImplementation(() => realNow() + skew);
}

export async function tap(name: string | RegExp | HTMLElement): Promise<void> {
  const element = name instanceof HTMLElement ? name : await screen.findByRole('button', { name });
  skew += 400;
  await act(async () => {
    fireEvent.click(element);
  });
}
