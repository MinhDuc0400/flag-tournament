import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import type { Play } from '@/domain/types';
import { db } from '@/score/db';
import type { FakeServer } from '@/score/__tests__/fakes';
import { readMatch } from '@/score/matchStore';
import { button, emptyDb, findButton, makeServer, recorded, renderScore, tap, useTapClock } from './helpers';

beforeEach(async () => {
  vi.restoreAllMocks();
  useTapClock();
  await emptyDb();
});

const s = t.score;
const pull: Play = { type: 'pull', side: 'home', period: 1, d: 'a4' };
const shows = (text: string | RegExp) => screen.findByText(text);

describe('page states', () => {
  it('needs the network the first time', async () => {
    const server = makeServer();
    server.offline = true;
    renderScore(server);
    expect(await shows(s.offlineNew)).toBeInTheDocument();
    server.offline = false;
    await tap(s.retry);
    expect(await findButton(s.actions.pull)).toBeInTheDocument();
  });

  it('asks search engines to stay away', async () => {
    const view = renderScore(makeServer());
    await findButton(s.actions.pull);
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    view.unmount();
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });

  it('says when the link does not work', async () => {
    const server = makeServer();
    server.gone = true;
    renderScore(server);
    expect(await shows(s.notFound)).toBeInTheDocument();
  });

  it('shows a closed match without controls', async () => {
    const server = makeServer({ status: 'final', plays: [pull] });
    renderScore(server);
    expect(await shows(s.summary)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.actions.pull })).toBeNull();
    expect(screen.queryByRole('button', { name: s.resume })).toBeNull();
  });

  it('opens from the copy on the phone without a network', async () => {
    const server = makeServer({ plays: [pull] });
    const first = renderScore(server);
    await findButton(s.actions.pull);
    first.unmount();
    server.offline = true;
    renderScore(server);
    expect(await shows('#4 Huy pull flag')).toBeInTheDocument();
  });
});

describe('a deleted tournament', () => {
  it('tells a new device, and opens once restored', async () => {
    const server = makeServer();
    server.deleted = true;
    renderScore(server);
    expect(await shows(s.goneNew)).toBeInTheDocument();
    server.deleted = false;
    await tap(s.retry);
    expect(await findButton(s.actions.pull)).toBeInTheDocument();
  });

  it('keeps a device that has the match recording, and says why nothing is sent', async () => {
    const server = makeServer({ plays: [pull] });
    const first = renderScore(server);
    await findButton(s.actions.pull);
    first.unmount();
    server.deleted = true;
    renderScore(server);
    expect(await screen.findByRole('alert')).toHaveTextContent(s.gone);
    await tap(s.actions.pull);
    await tap('#4 Huy');
    await recorded(2);
    expect(screen.getByRole('alert')).toHaveTextContent(s.gone);
    server.deleted = false;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(server.plays.size).toBe(2));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(s.allSent));
  });
});

describe('a deleted tournament, on a device that may not write', () => {
  /** This device records, then another one takes the match. */
  async function takenOver() {
    const server = makeServer();
    const view = renderScore(server);
    await findButton(s.actions.pull);
    server.writer = 'someone-else';
    await tap(s.actions.pull);
    await tap('#4 Huy');
    await shows(s.taken);
    return { server, view };
  }

  it('says so when taking over fails for it, not that the network is at fault', async () => {
    const { server } = await takenOver();
    server.deleted = true;
    await tap(s.takeOver);
    await tap(s.confirm);
    expect(await shows(s.goneNew)).toBeInTheDocument();
    expect(screen.queryByText(s.takeOverFailed)).toBeNull();
    server.deleted = false;
    await tap(s.takeOver);
    await tap(s.confirm);
    expect(await findButton(s.actions.pull)).toBeInTheDocument();
  });

  it('says so when the look at the match is refused for it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { server, view } = await takenOver();
    view.unmount();
    server.deleted = true;
    renderScore(server);
    // The takeover screen, once the copy on the phone has been read.
    expect(await shows(s.taken)).toBeInTheDocument();
    expect(await shows(s.goneNew)).toBeInTheDocument();
    expect(screen.queryByText(s.peekFailed)).toBeNull();
    expect(screen.queryByText(s.closed)).toBeNull();
  });

  it('says so on retry from a closed match', async () => {
    const server = makeServer();
    const first = renderScore(server);
    await findButton(s.actions.pull);
    first.unmount();
    server.gone = true;
    renderScore(server);
    expect(await shows(s.closed)).toBeInTheDocument();
    server.gone = false;
    server.deleted = true;
    await tap(s.retry);
    expect(await shows(s.goneNew)).toBeInTheDocument();
    expect(screen.queryByText(s.closed)).toBeNull();
  });
});

describe('another device', () => {
  it('shows the last play and takes over only after confirming', async () => {
    const server = makeServer({ plays: [pull] });
    server.writer = 'someone-else';
    renderScore(server);
    expect(await shows(s.taken)).toBeInTheDocument();
    expect(await shows(/#4 Huy pull flag/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.actions.pull })).toBeNull();
    await tap(s.takeOver);
    expect(server.writer).toBe('someone-else');
    await tap(s.confirm);
    expect(await findButton(s.actions.pull)).toBeInTheDocument();
    expect(server.writer).not.toBe('someone-else');
  });

  it('names a move into overtime as such', async () => {
    const half: Play = { type: 'period', side: 'away', period: 1 };
    const server = makeServer({ plays: [half, { type: 'period', side: 'home', period: 2 }] });
    server.writer = 'someone-else';
    renderScore(server);
    expect(await shows(s.overtime)).toBeInTheDocument();
  });

  it('turns view only when taken over, listing what was not sent', async () => {
    const server = makeServer();
    renderScore(server);
    await findButton(s.actions.pull);
    server.offline = true;
    await tap(s.actions.pull);
    await tap('#4 Huy');
    await shows(s.unsent(1));
    server.writer = 'someone-else';
    server.offline = false;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await shows(s.taken)).toBeInTheDocument();
    expect(await shows(s.notSent)).toBeInTheDocument();
    expect(await shows('#4 Huy pull flag')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.actions.pull })).toBeNull();
    expect(button(s.takeOver)).toBeInTheDocument();
    await waitFor(async () => expect((await readMatch('tok'))!.match.mode).toBe('taken'));
  });
});

describe('a typed result', () => {
  const typed = (server: FakeServer, home: number, away: number) => {
    server.status = 'final';
    server.manual = { home, away };
  };
  const tile = (name: string, points: number) =>
    screen.findByRole('group', { name: s.scoreLabel(name, points) });
  const comeBackOnline = () =>
    act(async () => {
      window.dispatchEvent(new Event('online'));
    });

  it('shows it on a device that opens the link for the first time', async () => {
    const server = makeServer({ status: 'scheduled' });
    typed(server, 14, 6);
    renderScore(server);
    expect(await screen.findByRole('heading', { name: s.typedTitle })).toBeInTheDocument();
    expect(await tile('Cá Mập', 14)).toBeInTheDocument();
    expect(await tile('Sao Đỏ', 6)).toBeInTheDocument();
    expect(screen.getByText(s.typedNote)).toBeInTheDocument();
    expect(button(s.checkAgain)).toBeInTheDocument();
    expect(screen.queryByText(s.confirmed)).toBeNull();
  });

  it('shows a 0-0 result', async () => {
    const server = makeServer({ status: 'scheduled' });
    typed(server, 0, 0);
    renderScore(server);
    expect(await tile('Cá Mập', 0)).toBeInTheDocument();
    expect(await tile('Sao Đỏ', 0)).toBeInTheDocument();
  });

  it('replaces the page open before the start at the next send', async () => {
    const server = makeServer({ status: 'scheduled' });
    renderScore(server);
    await findButton(s.begin);
    typed(server, 14, 6);
    await comeBackOnline();
    expect(await screen.findByRole('heading', { name: s.typedTitle })).toBeInTheDocument();
    expect(await tile('Cá Mập', 14)).toBeInTheDocument();
  });

  it('wins over the score of the plays in a started match', async () => {
    // The plays say 0-2: a safety scores for the side that was not on offense.
    const server = makeServer({ plays: [{ type: 'safety', side: 'home', period: 1, d: 'a4' }] });
    const first = renderScore(server);
    await findButton(s.actions.pull);
    first.unmount();
    typed(server, 14, 6);
    renderScore(server);
    expect(await tile('Cá Mập', 14)).toBeInTheDocument();
    expect(await tile('Sao Đỏ', 6)).toBeInTheDocument();
    expect(screen.queryByText(s.confirmed)).toBeNull();
    expect(screen.queryByRole('table', { name: s.byPeriod })).toBeNull();
    expect(screen.getByRole('region', { name: s.playList })).toBeInTheDocument();
  });

  it('lists a play that was not sent, together with the typed score', async () => {
    const server = makeServer();
    renderScore(server);
    await findButton(s.actions.pull);
    server.offline = true;
    await tap(s.actions.pull);
    await tap('#4 Huy');
    await shows(s.unsent(1));
    typed(server, 14, 6);
    server.offline = false;
    await comeBackOnline();
    expect(await shows(s.notSent)).toBeInTheDocument();
    expect(screen.getByText('#4 Huy pull flag')).toBeInTheDocument();
    expect(await tile('Cá Mập', 14)).toBeInTheDocument();
  });

  it('lets the device record again once the result is cleared', async () => {
    const server = makeServer({ status: 'scheduled' });
    typed(server, 14, 6);
    renderScore(server);
    await findButton(s.checkAgain);
    server.status = 'scheduled';
    server.manual = null;
    await tap(s.checkAgain);
    expect(await findButton(s.begin)).toBeInTheDocument();
  });

  it('offers to confirm when clearing it leaves plays to review', async () => {
    const server = makeServer({ plays: [pull] });
    typed(server, 14, 6);
    renderScore(server);
    await findButton(s.checkAgain);
    server.status = 'review';
    server.manual = null;
    await tap(s.checkAgain);
    expect(await findButton(s.confirmResult)).toBeInTheDocument();
  });

  it('offers to take over when the cleared match went to another device first', async () => {
    const server = makeServer({ plays: [pull] });
    typed(server, 14, 6);
    renderScore(server);
    await findButton(s.checkAgain);
    server.status = 'review';
    server.manual = null;
    server.writer = 'someone-else';
    await tap(s.checkAgain);
    expect(await findButton(s.takeOver)).toBeInTheDocument();
    expect(screen.queryByText(s.typedTitle)).toBeNull();
  });

  it('still offers it when the first look after that did not get through', async () => {
    const server = makeServer({ plays: [pull] });
    typed(server, 14, 6);
    renderScore(server);
    await findButton(s.checkAgain);
    server.status = 'review';
    server.manual = null;
    server.writer = 'someone-else';
    // The claim is refused, and the read that follows it is lost.
    server.peekOffline = true;
    await tap(s.checkAgain);
    await waitFor(async () => expect((await readMatch('tok'))!.match.mode).toBe('taken'));
    server.peekOffline = false;
    await tap(s.checkAgain);
    expect(await findButton(s.takeOver)).toBeInTheDocument();
  });

  it('says when checking again finds the tournament deleted', async () => {
    const server = makeServer({ status: 'scheduled' });
    typed(server, 14, 6);
    renderScore(server);
    await findButton(s.checkAgain);
    server.deleted = true;
    await tap(s.checkAgain);
    expect(await shows(s.goneNew)).toBeInTheDocument();
    expect(await tile('Cá Mập', 14)).toBeInTheDocument();
    server.deleted = false;
    server.status = 'scheduled';
    server.manual = null;
    await tap(s.checkAgain);
    expect(await findButton(s.begin)).toBeInTheDocument();
    expect(screen.queryByText(s.goneNew)).toBeNull();
  });

  it('is not blank without a network on a phone that did not store the score', async () => {
    const server = makeServer({ status: 'scheduled' });
    server.status = 'final';
    const first = renderScore(server);
    await screen.findByRole('heading', { name: s.closedTitle });
    first.unmount();
    await db.matches.toCollection().modify((row) => {
      delete (row as Partial<typeof row>).manual;
    });
    server.offline = true;
    renderScore(server);
    expect(await screen.findByRole('heading', { name: s.closedTitle })).toBeInTheDocument();
    expect(screen.getByText('Cá Mập')).toBeInTheDocument();
    expect(screen.getByText('Sao Đỏ')).toBeInTheDocument();
    expect(screen.getByText(s.closedNote)).toBeInTheDocument();
    expect(button(s.checkAgain)).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByText(s.checkHint)).toBeNull();
  });
});
