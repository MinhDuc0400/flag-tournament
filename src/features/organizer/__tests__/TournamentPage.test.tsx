import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { t } from '@/i18n/vi';
import { makeBundle, playRoundRobin, rows, withMatch } from '../../shared/__tests__/fixtures';
import { FakeDay, show, tap, useTapClock } from './fakes';

beforeEach(() => {
  vi.restoreAllMocks();
  useTapClock();
});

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

  const allDraws = () =>
    playRoundRobin(makeBundle(), [
      [6, 6],
      [6, 6],
      [6, 6],
      [6, 6],
      [6, 6],
      [6, 6],
    ]);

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
