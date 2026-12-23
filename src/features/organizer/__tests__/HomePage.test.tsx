import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { FakeOrganizer } from '../../setup/__tests__/fakes';
import type { AuthActions } from '../auth';
import { HomePage } from '../HomePage';

beforeEach(() => {
  vi.restoreAllMocks();
});

const auth = (testAllowed = false): AuthActions => ({
  testAllowed: vi.fn(async () => testAllowed),
  google: vi.fn(async () => {}),
  test: vi.fn(async () => {}),
  signOut: vi.fn(async () => {}),
});

function show(api: FakeOrganizer, actions = auth()) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <HomePage api={api} auth={actions} /> },
      { path: '*', element: <p>khác</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} future={{ v7_startTransition: true }} />);
  return router;
}

const click = async (name: string | RegExp) => {
  const button = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
};

const signedOut = () => {
  const api = new FakeOrganizer();
  api.unauthorized = true;
  return api;
};

describe('home', () => {
  it('offers Google sign-in, and test sign-in only when the server allows it', async () => {
    const actions = auth();
    show(signedOut(), actions);
    await click(t.signIn.google);
    expect(actions.google).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: t.signIn.test })).toBeNull();
  });

  it('signs in as the tester and shows the list', async () => {
    const api = signedOut();
    const actions = auth(true);
    vi.mocked(actions.test).mockImplementation(async () => {
      api.unauthorized = false;
    });
    show(api, actions);
    await click(t.signIn.test);
    expect(await screen.findByRole('button', { name: t.home.create })).toBeInTheDocument();
  });

  it('reminds in-app browsers instead of showing the Google button', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Zalo iOS');
    show(signedOut());
    expect(await screen.findByText(t.score.inApp)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.signIn.google })).toBeNull();
  });

  it('links each tournament to where it is, and signs out', async () => {
    const api = new FakeOrganizer();
    const item = {
      date: '2026-12-24',
      started: false,
      scheduled: false,
      finished: false,
      state: 'active' as const,
    };
    api.items = [
      { ...item, id: 'a', name: 'Nháp' },
      { ...item, id: 'b', name: 'Có lịch', scheduled: true },
      { ...item, id: 'c', name: 'Đang đá', scheduled: true, started: true },
    ];
    const actions = auth();
    show(api, actions);
    const href = async (name: string) =>
      (await screen.findByRole('link', { name: new RegExp(name) })).getAttribute('href');
    expect(await href('Nháp')).toBe('/t/a/setup/info');
    expect(await href('Có lịch')).toBe('/t/b');
    expect(await href('Đang đá')).toBe('/t/c');
    await click(t.home.signOut);
    expect(actions.signOut).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: t.signIn.google })).toBeInTheDocument();
  });

  it('creates a tournament and goes straight to its first step', async () => {
    const router = show(new FakeOrganizer());
    await click(t.home.create);
    expect(router.state.location.pathname).toBe('/t/t1/setup/info');
  });

  it('keeps archived and deleted tournaments apart, folded away, and opens their page', async () => {
    const api = new FakeOrganizer();
    const item = { date: '2026-12-24', started: false, scheduled: false, finished: false };
    api.items = [
      { ...item, id: 'a', name: 'Cũ', scheduled: true, finished: true, state: 'archived' },
      { ...item, id: 'b', name: 'Bỏ', state: 'deleted' },
    ];
    show(api);
    expect(await screen.findByText(t.home.empty)).toBeInTheDocument();
    for (const [title, name, to] of [
      [t.home.archivedSection(1), 'Cũ', '/t/a'],
      [t.home.deletedSection(1), 'Bỏ', '/t/b'],
    ] as const) {
      const details = screen.getByText(title).closest('details')!;
      expect(details.open).toBe(false);
      expect(within(details).getByRole('link', { name: new RegExp(name), hidden: true })).toHaveAttribute(
        'href',
        to,
      );
    }
  });

  it('shows no section for what there is none of', async () => {
    const api = new FakeOrganizer();
    api.items = [
      {
        id: 'a',
        name: 'Nay',
        date: '2026-12-24',
        started: false,
        scheduled: true,
        finished: false,
        state: 'active',
      },
    ];
    show(api);
    await screen.findByRole('link', { name: /Nay/ });
    expect(screen.queryByText(t.home.empty)).toBeNull();
    expect(document.querySelector('details')).toBeNull();
  });
});
