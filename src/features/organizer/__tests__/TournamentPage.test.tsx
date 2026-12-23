import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { t } from '@/i18n/vi';
import { makeBundle, playRoundRobin, rows, withMatch } from '../../shared/__tests__/fixtures';
import { FakeDay, show, tap, useTapClock } from './fakes';

beforeEach(() => {
  vi.restoreAllMocks();
  useTapClock();
});

const allDraws = () =>
  playRoundRobin(makeBundle(), [
    [6, 6],
    [6, 6],
    [6, 6],
    [6, 6],
    [6, 6],
    [6, 6],
  ]);

describe('tournament day', () => {
  it('lists matches by round with the running score, and opens one', async () => {
    const bundle = withMatch(makeBundle(), 'rr1', {
      status: 'live',
      plays: rows({ type: 'td', side: 'away', period: 1, r: null, passer: null }),
    });
    const router = show(new FakeDay(bundle), '/t/x');
    const headings = await screen.findAllByRole('heading', { level: 2 });
    expect(headings.map((h) => h.textContent)).toEqual(
      expect.arrayContaining([t.day.round(1), t.day.round(2)]),
    );
    const card = screen.getByRole('button', { name: /Lượt 1 Sân 1/ });
    expect(card).toHaveTextContent('Sao Đỏ6');
    expect(card).toHaveTextContent(t.status.unconfirmed);
    await tap(card);
    expect(router.state.location.pathname).toBe('/m/rr1');
  });

  it('links to every setup step and shows the view link with its QR', async () => {
    show(new FakeDay(makeBundle()), '/t/x');
    const link = await screen.findByRole('link', { name: t.setup.steps.teams, hidden: true });
    expect(link).toHaveAttribute('href', '/t/x/setup/teams');
    await tap(t.day.tabs.share);
    expect(screen.getByDisplayValue(/\/v\/view-slug$/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: t.qr.alt('Giải mùa đông') })).toBeInTheDocument();
  });

  it('warns of an outdated schedule, double booked referees and overtaken pairings', async () => {
    const bundle = makeBundle();
    bundle.setup.fields = 1;
    let next = withMatch(bundle, 'rr1', { refMainId: 'ref1' });
    next = withMatch(next, 'rr2', { refSideId: 'ref1' });
    next = withMatch(next, 'final', { status: 'live', homeId: 't1', awayId: 't2' });
    show(new FakeDay(next), '/t/x');
    expect(await screen.findByText(t.setup.review.outdated)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.setup.review.remake })).toHaveAttribute(
      'href',
      '/t/x/setup/review',
    );
    expect(screen.getByText(t.day.refConflict('Anh Tài', 'Lượt 1 Sân 1, Lượt 1 Sân 2'))).toBeInTheDocument();
    expect(screen.getByText(t.day.pairingConflict('Chung kết'))).toBeInTheDocument();
  });

  it('asks for the order of a tie, which fills the final, and lets it be chosen again', async () => {
    const api = new FakeDay(allDraws());
    show(api, '/t/x');
    const card = await screen.findByRole('region', { name: t.tie.title });
    for (const team of ['Rồng Xanh', 'Đại Bàng', 'Sao Đỏ', 'Cá Mập']) {
      await tap(within(card).getByRole('button', { name: team }));
    }
    await tap(t.tie.save);
    expect(api.picks).toEqual([['t4', 't3', 't2', 't1']]);
    expect(screen.queryByRole('region', { name: t.tie.title })).toBeNull();
    expect(screen.getByRole('button', { name: /Chung kết/ })).toHaveTextContent('Rồng Xanh');
    await tap(t.tie.again);
    expect(screen.getByRole('region', { name: t.tie.title })).toBeInTheDocument();
  });

  it('does not ask while a round robin match is unfinished', async () => {
    show(new FakeDay(withMatch(allDraws(), 'rr6', { status: 'review' })), '/t/x');
    await screen.findByRole('button', { name: /Chung kết/ });
    expect(screen.queryByRole('region', { name: t.tie.title })).toBeNull();
  });

  it('goes to sign in when the session is gone', async () => {
    const api = new FakeDay(makeBundle());
    api.get = async () => Promise.reject(new ApiError('unauthorized', 401));
    show(api, '/t/x');
    expect(await screen.findByText('trang chủ')).toBeInTheDocument();
  });
});

const finished = () => {
  const bundle = playRoundRobin(makeBundle(), [
    [12, 0],
    [12, 6],
    [12, 6],
    [6, 0],
    [6, 0],
    [6, 0],
  ]);
  const score = { manual: { home: 6, away: 0 }, status: 'final' as const };
  const final = withMatch(bundle, 'final', { ...score, homeId: 't1', awayId: 't2' });
  return withMatch(final, 'third', { ...score, homeId: 't3', awayId: 't4' });
};

const setupLinks = () =>
  screen.queryAllByRole('link', { hidden: true }).filter((a) => a.getAttribute('href')?.includes('/setup/'));

describe('archiving and deleting', () => {
  it('offers archive only once finished, after a confirm, and stays on the page', async () => {
    const api = new FakeDay(finished());
    const router = show(api, '/t/x');
    expect(await screen.findByText(t.state.archiveHint)).toBeInTheDocument();
    await tap(t.state.archive);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.archiveAsk);
    expect(api.actions).toEqual([]);
    await tap(t.score.confirm);
    expect(api.actions).toEqual(['archive']);
    expect(screen.getByText(t.state.archived)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/t/x');
  });

  it('can only delete an unfinished one, warns that it is, and goes home', async () => {
    const api = new FakeDay(makeBundle());
    const router = show(api, '/t/x');
    await tap(t.state.delete);
    expect(screen.queryByRole('button', { name: t.state.archive })).toBeNull();
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteUnfinishedAsk);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(t.state.deleteScoring);
    await tap(t.score.confirm);
    expect(api.actions).toEqual(['delete']);
    expect(router.state.location.pathname).toBe('/');
  });

  it.each(['live', 'review'] as const)('says a match is being recorded (%s)', async (status) => {
    show(new FakeDay(withMatch(makeBundle(), 'rr1', { status })), '/t/x');
    await tap(t.state.delete);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteUnfinishedAsk);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteScoring);
  });

  it('asks more gently about a finished one', async () => {
    show(new FakeDay(finished()), '/t/x');
    await tap(t.state.delete);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteAsk);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(t.state.deleteUnfinishedAsk);
  });

  it('is view only when archived, and can be taken out again', async () => {
    const bundle = allDraws();
    bundle.setup.fields = 1;
    const api = new FakeDay({ ...bundle, state: 'archived' });
    show(api, '/t/x');
    expect(await screen.findByText(t.state.archived)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: t.tie.title })).toBeNull();
    expect(setupLinks()).toEqual([]);
    expect(screen.queryByText(t.setup.review.outdated)).toBeNull();
    expect(screen.queryByRole('button', { name: t.state.archive })).toBeNull();
    expect(screen.getByRole('button', { name: t.state.delete })).toBeInTheDocument();
    await tap(t.day.tabs.share);
    expect(screen.getByDisplayValue(/\/v\/view-slug$/)).toBeInTheDocument();
    await tap(t.state.unarchive);
    expect(api.actions).toEqual(['unarchive']);
    expect(screen.queryByText(t.state.archived)).toBeNull();
    expect(screen.getByRole('region', { name: t.tie.title })).toBeInTheDocument();
  });

  it('shows no links when deleted, and can be restored', async () => {
    const api = new FakeDay({ ...makeBundle(), state: 'deleted' });
    show(api, '/t/x?tab=share');
    expect(await screen.findByText(t.state.deleted)).toBeInTheDocument();
    expect(screen.getByText(t.state.linksOff)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
    expect(setupLinks()).toEqual([]);
    expect(screen.queryByRole('button', { name: t.state.delete })).toBeNull();
    await tap(t.state.restore);
    expect(api.actions).toEqual(['restore']);
    expect(screen.getByDisplayValue(/\/v\/view-slug$/)).toBeInTheDocument();
  });

  it('says why a change was refused and reads the tournament again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(allDraws());
    api.setPicks = async () => {
      api.change({ ...api.bundle, state: 'archived' });
      throw new ApiError('read-only', 409);
    };
    show(api, '/t/x');
    const card = await screen.findByRole('region', { name: t.tie.title });
    for (const team of ['Rồng Xanh', 'Đại Bàng', 'Sao Đỏ', 'Cá Mập']) {
      await tap(within(card).getByRole('button', { name: team }));
    }
    await tap(t.tie.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.state.readOnly);
    expect(await screen.findByText(t.state.archived)).toBeInTheDocument();
  });

  it.each(['archived', 'deleted'] as const)(
    'drops the message brought from setup once no longer %s',
    async (state) => {
      const api = new FakeDay({ ...makeBundle(), state });
      const router = show(api, '/');
      await act(async () => {
        await router.navigate('/t/x', { state: { readOnly: true } });
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(t.state.readOnly);
      await tap(state === 'archived' ? t.state.unarchive : t.state.restore);
      expect(screen.queryByText(t.state.readOnly)).toBeNull();
    },
  );

  it('drops a refusal left over once another device has brought the tournament back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(allDraws());
    api.setPicks = async () => {
      api.change({ ...api.bundle, state: 'archived' });
      throw new ApiError('read-only', 409);
    };
    show(api, '/t/x');
    const card = await screen.findByRole('region', { name: t.tie.title });
    for (const team of ['Rồng Xanh', 'Đại Bàng', 'Sao Đỏ', 'Cá Mập']) {
      await tap(within(card).getByRole('button', { name: team }));
    }
    await tap(t.tie.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.state.readOnly);
    api.change({ ...api.bundle, state: 'active' });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByText(t.state.readOnly)).toBeNull();
  });

  it('does not pull the user home once they have left during a delete', async () => {
    const api = new FakeDay(makeBundle());
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = api.setState;
    api.setState = async (id, action) => {
      await gate;
      return real(id, action);
    };
    const router = show(api, '/t/x');
    await tap(t.state.delete);
    await tap(t.score.confirm);
    await act(async () => {
      await router.navigate('/m/rr1');
    });
    await act(async () => release());
    expect(api.actions).toEqual(['delete']);
    expect(router.state.location.pathname).toBe('/m/rr1');
  });
});
