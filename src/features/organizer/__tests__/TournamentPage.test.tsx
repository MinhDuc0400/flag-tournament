import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { t } from '@/i18n/vi';
import { matchName, sideName } from '../../shared/labels';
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

const openShare = async (api: FakeDay) => {
  show(api, '/t/x?tab=share');
  await screen.findByDisplayValue(/\/v\/view-slug$/);
};
const scorerLinks = () => screen.getByRole('region', { name: t.qr.scorer });

describe('scorer links in the share tab', () => {
  afterEach(() => void vi.unstubAllGlobals());

  const booked = () => withMatch(makeBundle(), 'rr1', { refMainId: 'ref1', refSideId: 'ref2' });

  it('lists every match still to be confirmed, in the order of the matches tab', async () => {
    const bundle = withMatch(booked(), 'rr2', { status: 'review' });
    await openShare(new FakeDay(bundle));
    const items = within(scorerLinks()).getAllByRole('listitem');
    const ordered = [...bundle.matches].sort(
      (a, b) => a.round - b.round || a.ord - b.ord || a.field - b.field,
    );
    expect(items.map((item) => within(item).getByRole('link').textContent)).toEqual(ordered.map(matchName));
    const sides = (i: number) =>
      `${sideName(bundle, ordered[i]!, 'home')} - ${sideName(bundle, ordered[i]!, 'away')}`;
    expect(items[0]).toHaveTextContent(`${ordered[0]!.startTime} · Lượt 1 Sân 1`);
    expect(items[0]).toHaveTextContent(sides(0));
    expect(items[0]).toHaveTextContent('Anh Tài, Chị Lan');
    expect(items[1]).not.toHaveTextContent(/Anh Tài|Chị Lan/);
    // Undecided: the places in the table, not teams.
    expect(items.at(-1)).toHaveTextContent(`${t.slot.rank(1)} - ${t.slot.rank(2)}`);
  });

  it('drops a confirmed match', async () => {
    await openShare(new FakeDay(withMatch(makeBundle(), 'rr1', { status: 'final' })));
    expect(within(scorerLinks()).queryByRole('link', { name: 'Lượt 1 Sân 1' })).toBeNull();
    expect(within(scorerLinks()).getByRole('link', { name: 'Lượt 1 Sân 2' })).toBeInTheDocument();
  });

  it('is absent once every match is confirmed', async () => {
    const bundle = makeBundle();
    const matches = bundle.matches.map((m) => ({ ...m, status: 'final' as const }));
    await openShare(new FakeDay({ ...bundle, matches }));
    expect(screen.queryByRole('region', { name: t.qr.scorer })).toBeNull();
  });

  it('is absent from an archived tournament, which still has the viewer link', async () => {
    await openShare(new FakeDay({ ...makeBundle(), state: 'archived' }));
    expect(screen.queryByRole('region', { name: t.qr.scorer })).toBeNull();
  });

  it('copies the link of a match, and opens the match from its name', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await openShare(new FakeDay(makeBundle()));
    await tap(t.qr.copyOf('Lượt 1 Sân 1'));
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/g/tok-rr1`);
    expect(within(scorerLinks()).getAllByRole('listitem')[0]).toHaveTextContent(t.qr.copied);
    expect(within(scorerLinks()).getByRole('link', { name: 'Lượt 1 Sân 1' })).toHaveAttribute(
      'href',
      '/m/rr1',
    );
  });

  it('stops saying a link was copied once the match has a new one', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: async () => {} } });
    const api = new FakeDay(makeBundle());
    await openShare(api);
    await tap(t.qr.copyOf('Lượt 1 Sân 1'));
    api.change({ ...api.bundle, tokens: { ...api.bundle.tokens, rr1: 'other' } });
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(within(scorerLinks()).queryByRole('status')).toBeNull();
  });

  it('points to the match when it cannot copy', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    await openShare(new FakeDay(makeBundle()));
    await tap(t.qr.copyOf('Lượt 1 Sân 1'));
    expect(within(scorerLinks()).getAllByRole('listitem')[0]).toHaveTextContent(t.qr.copyInMatch);
  });

  it('offers no sharing where the browser cannot', async () => {
    await openShare(new FakeDay(makeBundle()));
    expect(screen.queryByRole('button', { name: new RegExp(`^${t.qr.shareShort}`) })).toBeNull();
  });

  it('shares the link with the match written out', async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, share });
    const bundle = makeBundle();
    const match = bundle.matches.find((m) => m.key === 'rr1')!;
    await openShare(new FakeDay(bundle));
    await tap(t.qr.shareOf('Lượt 1 Sân 1'));
    expect(share).toHaveBeenCalledWith({
      title: 'Lượt 1 Sân 1',
      text: `Lượt 1 Sân 1, ${match.startTime}: ${sideName(bundle, match, 'home')} - ${sideName(bundle, match, 'away')}`,
      url: `${location.origin}/g/tok-rr1`,
    });
    expect(within(scorerLinks()).queryByRole('status')).toBeNull();
  });

  it.each([
    ['AbortError', null],
    ['NotAllowedError', t.qr.shareFailed],
  ])('after a share ending in %s says %s', async (name, said) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const share = vi.fn(async () => Promise.reject(new DOMException('no', name)));
    vi.stubGlobal('navigator', { ...navigator, share });
    await openShare(new FakeDay(makeBundle()));
    await tap(t.qr.shareOf('Lượt 1 Sân 1'));
    expect(within(scorerLinks()).queryByRole('status')?.textContent ?? null).toBe(said);
  });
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

const settings = async () => (await screen.findByText(t.day.setup)).closest('details')!;
const openSetup = async () => {
  const details = await settings();
  act(() => void (details.open = true));
};
const deleteButton = () => screen.getByRole('button', { name: t.state.delete, hidden: true });

describe('archiving and deleting', () => {
  it.each(['matches', 'standings', 'players', 'share'])(
    'keeps delete in the settings of a tournament in use (%s tab)',
    async (tab) => {
      show(new FakeDay(makeBundle()), `/t/x?tab=${tab}`);
      expect(await settings()).toContainElement(deleteButton());
    },
  );

  it('leaves archiving in sight and delete in the settings of a finished one', async () => {
    show(new FakeDay(finished()), '/t/x');
    const details = await settings();
    expect(details).toContainElement(deleteButton());
    expect(details).not.toContainElement(screen.getByRole('button', { name: t.state.archive }));
  });

  it('has delete at the foot of an archived one, which has no settings', async () => {
    show(new FakeDay({ ...makeBundle(), state: 'archived' }), '/t/x');
    expect(await screen.findByText(t.state.archived)).toBeInTheDocument();
    expect(document.querySelector('details')).toBeNull();
    expect(screen.getByRole('button', { name: t.state.delete })).toBeInTheDocument();
  });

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
    await openSetup();
    await tap(t.state.delete);
    expect(screen.queryByRole('button', { name: t.state.archive })).toBeNull();
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteUnfinishedAsk);
    expect(screen.getByRole('dialog')).not.toHaveTextContent(t.state.deleteScoring);
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: t.state.delete }));
    expect(api.actions).toEqual(['delete']);
    expect(router.state.location.pathname).toBe('/');
  });

  it.each(['live', 'review'] as const)('says a match is being recorded (%s)', async (status) => {
    show(new FakeDay(withMatch(makeBundle(), 'rr1', { status })), '/t/x');
    await openSetup();
    await tap(t.state.delete);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteUnfinishedAsk);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.state.deleteScoring);
  });

  it('asks more gently about a finished one', async () => {
    show(new FakeDay(finished()), '/t/x');
    await openSetup();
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
    await openSetup();
    await tap(t.state.delete);
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: t.state.delete }));
    await act(async () => {
      await router.navigate('/m/rr1');
    });
    await act(async () => release());
    expect(api.actions).toEqual(['delete']);
    expect(router.state.location.pathname).toBe('/m/rr1');
  });
});
