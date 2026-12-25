import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { DEFAULT_CLOCK } from '@/domain/clock';
import type { Play } from '@/domain/types';
import { readMatch, record, undo } from '@/score/matchStore';
import { db } from '@/score/db';
import { beep } from '@/lib/beep';
import {
  button,
  findButton,
  makeServer,
  renderScore,
  stored,
  tap,
  useTapClock,
  recorded,
  emptyDb,
} from './helpers';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), primeBeep: vi.fn() }));

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.mocked(beep).mockClear();
  useTapClock();
  await emptyDb();
});

const s = t.score;
const shows = (text: string | RegExp) => screen.findByText(text);
const score = (team: string, points: number) => findButton(new RegExp(`${team}.*: ${points} điểm`));
const pull: Play = { type: 'pull', side: 'home', period: 1, d: 'a4' };

describe('light level', () => {
  it('records a flag pull by a defender in two taps', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.pull);
    expect(await shows(s.ask.pull)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '#7 Duy' })).toBeNull();
    await tap('#4 Huy');
    expect(await shows('#4 Huy pull flag')).toBeInTheDocument();
    expect(await shows(s.homeQuestion)).toBeInTheDocument();
    expect(await stored()).toEqual([pull]);
  });

  it('asks the extra point after a TD, and can turn the TD into a run', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.td);
    expect(await shows(s.ask.td)).toBeInTheDocument();
    await tap('#12 Khoa');
    expect(await score('Cá Mập', 6)).toBeInTheDocument();
    expect(await shows(s.ask.xp)).toBeInTheDocument();
    expect(button(s.points(1))).toHaveAttribute('aria-pressed', 'true');
    await tap(s.runTd('#7'));
    await waitFor(() => expect(screen.queryByRole('button', { name: s.runTd('#7') })).toBeNull());
    expect((await stored())[0]).toMatchObject({ type: 'td', passer: 'none' });

    await tap(s.points(2));
    await tap('#88 Minh');
    expect(await score('Cá Mập', 8)).toBeInTheDocument();
    // The ball goes to the other team.
    expect(await findButton(new RegExp(`Sao Đỏ.*${s.hasBall}`))).toBeInTheDocument();

    await tap(s.undo);
    expect(await shows(s.ask.xp)).toBeInTheDocument();
    await tap(s.xpFailed);
    expect((await recorded(2))[1]).toMatchObject({ type: 'xp', points: 0 });
    expect(await score('Cá Mập', 6)).toBeInTheDocument();
  });

  it('lands on the extra point again after a reload', async () => {
    renderScore(makeServer({ plays: [{ type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' }] }));
    expect(await shows(s.ask.xp)).toBeInTheDocument();
    await tap(s.xpUnknown);
    expect((await recorded(2))[1]).toEqual({ type: 'xp', side: 'home', period: 1, points: 1, r: null });
  });

  it('goes back a question without recording', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.sack);
    await tap(s.back);
    expect(await shows(s.homeQuestion)).toBeInTheDocument();
    expect(await stored()).toEqual([]);
  });

  it('hands the ball over from the footer, and undoes it', async () => {
    renderScore(makeServer());
    await tap(s.changeBall);
    expect(await findButton(new RegExp(`Sao Đỏ.*${s.hasBall}`))).toBeInTheDocument();
    await tap(s.undo);
    expect(await findButton(new RegExp(`Cá Mập.*${s.hasBall}`))).toBeInTheDocument();
  });
});

describe('fast double taps', () => {
  it('takes only the first of two taps on the same cell', async () => {
    renderScore(makeServer({ level: 'full' }));
    await tap(t.score.actions.catch);
    await shows(s.ask.catch);
    const first = () => within(screen.getByTestId('players')).getAllByRole('button')[0]!;
    await tap(first());
    await act(async () => {
      fireEvent.click(first());
    });
    expect(await shows(s.ask.pull)).toBeInTheDocument();
    expect(await stored()).toEqual([]);
  });

  it('records one play when the last question is double tapped', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.pull);
    const cell = await findButton('#4 Huy');
    await tap(cell);
    fireEvent.click(cell);
    await waitFor(async () => expect(await stored()).toHaveLength(1));
    await shows(s.homeQuestion);
    // The home button that appears under the finger ignores the second tap too.
    fireEvent.click(button(t.score.actions.pull));
    expect(screen.queryByText(s.ask.pull)).toBeNull();
  });

  it('ignores a second tap that lands on "unknown" or "out of bounds"', async () => {
    renderScore(makeServer({ level: 'full' }));
    await tap(t.score.actions.sack);
    // No pause: the button sits where a home button was a moment ago.
    fireEvent.click(button(s.unknownPlayer));
    expect(await shows(s.ask.sack)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await stored()).toEqual([]);
  });

  it('does not take a second extra point or a second change of ball', async () => {
    renderScore(makeServer({ plays: [{ type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' }] }));
    const good = await findButton(s.xpUnknown);
    await tap(good);
    fireEvent.click(good);
    await waitFor(async () => expect(await stored()).toHaveLength(2));
    const change = await findButton(s.changeBall);
    await tap(change);
    fireEvent.click(change);
    await waitFor(async () => expect(await stored()).toHaveLength(3));
  });
});

describe('full level plays', () => {
  it('records a catch and who pulled the flag', async () => {
    renderScore(makeServer({ level: 'full' }));
    await tap(t.score.actions.catch);
    await tap('#12 Khoa');
    await tap('#4 Huy');
    expect((await recorded(1))[0]).toEqual({
      type: 'catch',
      side: 'home',
      period: 1,
      r: 'h12',
      d: 'a4',
      passer: 'h7',
    });
  });

  it('records a run that went out of bounds', async () => {
    renderScore(makeServer({ level: 'full' }));
    await tap(t.score.actions.run);
    await tap('#88 Minh');
    await tap(s.out);
    expect((await recorded(1))[0]).toEqual({ type: 'run', side: 'home', period: 1, r: 'h88', d: 'out' });
  });

  it('records an incompletion with and without a breakup', async () => {
    renderScore(makeServer({ level: 'full' }));
    await tap(t.score.actions.incomplete);
    await tap('#11 Đạt');
    await recorded(1);
    await tap(t.score.actions.incomplete);
    await tap(s.nobody);
    expect(await recorded(2)).toEqual([
      { type: 'incomplete', side: 'home', period: 1, d: 'a11', passer: 'h7' },
      { type: 'incomplete', side: 'home', period: 1, d: 'none', passer: 'h7' },
    ]);
  });
});

describe('guards on a live match', () => {
  const td: Play = { type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' };

  it('does not let a double tap on the scorer pick 2 points', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.td);
    await tap('#12 Khoa');
    // No pause: the second tap of a double tap, where the 1/2 choice has appeared.
    fireEvent.click(await findButton(s.points(2)));
    expect(button(s.points(1))).toHaveAttribute('aria-pressed', 'true');
  });

  it('says the extra point is missing before moving to the next half', async () => {
    renderScore(makeServer({ plays: [td] }));
    await tap(s.more);
    await tap(s.nextPeriod);
    expect(await shows(s.nextPeriodXpAsk)).toBeInTheDocument();
    expect(screen.queryByText(s.nextPeriodAsk)).toBeNull();
  });

  it('offers no change of ball while a question is open', async () => {
    renderScore(makeServer());
    const gone = () => expect(screen.queryByRole('button', { name: s.changeBall })).toBeNull();
    await tap(t.score.actions.pull);
    gone();
    await tap(s.back);
    await tap(t.score.actions.more);
    await tap(new RegExp(`${s.changeQb}.*Cá Mập`));
    gone();
    await tap(s.back);
    await tap(t.score.actions.more);
    await tap(s.dtdFor('Sao Đỏ'));
    await tap('#4 Huy');
    expect(await shows(s.ask.fromInt)).toBeInTheDocument();
    gone();
  });

  it('keeps the plays left from a hand-over within reach', async () => {
    const server = makeServer();
    renderScore(server);
    await findButton(t.score.actions.pull);
    expect(screen.queryByRole('button', { name: s.oldPlays(1) })).toBeNull();
    await db.orphans.add({
      token: 'tok',
      id: 'lost',
      ord: 1,
      deleted: false,
      data: pull,
      rev: 1,
      sentRev: 0,
    });
    await tap(s.oldPlays(1));
    const sheet = screen.getByRole('dialog');
    expect(within(sheet).getByText(s.notSent)).toBeInTheDocument();
    expect(within(sheet).getByText('#4 Huy pull flag')).toBeInTheDocument();
  });

  it('says so when a play could not be saved', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.pull);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(db.plays, 'add').mockRejectedValue(new Error('disk full'));
    await tap('#4 Huy');
    expect(await screen.findByRole('alert')).toHaveTextContent(s.writeError);
    expect(await stored()).toEqual([]);
  });
});

describe('points only', () => {
  it('has one TD button per team and no possession', async () => {
    renderScore(makeServer({ level: 'points' }));
    expect(await findButton(s.tdFor('Cá Mập'))).toBeInTheDocument();
    expect(button(s.tdFor('Sao Đỏ'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.changeBall })).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(s.hasBall) })).toBeNull();
    await tap(s.tdFor('Sao Đỏ'));
    await tap('#4 Huy');
    expect(await score('Sao Đỏ', 6)).toBeInTheDocument();
    expect((await stored())[0]).toMatchObject({ side: 'away', passer: 'a9' });
  });

  it('records safety and defensive TD for the chosen team', async () => {
    renderScore(makeServer({ level: 'points' }));
    await tap(s.more);
    await tap(s.safetyFor('Sao Đỏ'));
    await tap('#11 Đạt');
    expect(await score('Sao Đỏ', 2)).toBeInTheDocument();
    await tap(s.more);
    await tap(s.dtdFor('Cá Mập'));
    await tap('#88 Minh');
    expect(await score('Cá Mập', 6)).toBeInTheDocument();
    expect(await shows(s.ask.xp)).toBeInTheDocument();
    await tap('#88 Minh');
    expect(await score('Cá Mập', 7)).toBeInTheDocument();
  });
});

describe('more', () => {
  it('asks "from interception?" after a defensive TD', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    await tap(s.dtdFor('Sao Đỏ'));
    await tap('#4 Huy');
    await tap(s.fromIntYes);
    expect((await recorded(1))[0]).toEqual({
      type: 'dtd',
      side: 'home',
      period: 1,
      d: 'a4',
      fromInt: true,
      passer: 'h7',
    });
  });

  it('changes the quarterback', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    await tap(new RegExp(`${s.changeQb}.*Cá Mập`));
    await tap('#12 Khoa');
    expect((await recorded(1))[0]).toEqual({ type: 'qb', side: 'home', period: 1, r: 'h12' });
    await tap(t.score.actions.td);
    await tap('#88 Minh');
    expect(await findButton(s.runTd('#12'))).toBeInTheDocument();
  });

  it('counts timeouts down and greys them out', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    const name = new RegExp(`Timeout.*Cá Mập`);
    expect(await findButton(name)).toHaveTextContent(s.left(1));
    await tap(name);
    await recorded(1);
    await tap(t.score.actions.more);
    expect(await findButton(name)).toBeDisabled();
    expect(button(name)).toHaveTextContent(s.left(0));
  });

  it('adjusts the score only with a reason', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    await tap(s.adjust);
    expect(button(s.save)).toBeDisabled();
    await tap(s.minusOne);
    await tap(s.minusOne);
    fireEvent.change(screen.getByLabelText(s.reason), { target: { value: 'Phạt' } });
    await tap('Sao Đỏ');
    await tap(s.save);
    expect((await recorded(1))[0]).toEqual({
      type: 'adjust',
      side: 'away',
      period: 1,
      delta: -1,
      reason: 'Phạt',
    });
  });

  it('sets the clock by hand', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    await tap(s.setTime);
    fireEvent.change(screen.getByLabelText(s.minutes), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(s.seconds), { target: { value: '30' } });
    await tap(s.save);
    expect(await findButton(/3:30/)).toBeInTheDocument();
  });

  it('moves to the next half after confirming: full time, stopped, break counting down', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.more);
    await tap(s.nextPeriod);
    expect(await stored()).toEqual([]);
    await tap(s.confirm);
    const clock = await findButton(/Nghỉ [45]:\d\d/);
    expect(clock).toHaveTextContent('15:00');
    expect((await stored())[0]).toEqual({ type: 'period', side: 'away', period: 1 });
    await tap(clock);
    await waitFor(() => expect(screen.queryByText(/Nghỉ/)).toBeNull());
    expect((await readMatch('tok'))!.match.live?.clockState.runningSince).not.toBeNull();
    // The last regular period offers no next one.
    await tap(t.score.actions.more);
    await findButton(s.endMatch);
    expect(screen.queryByRole('button', { name: s.nextPeriod })).toBeNull();
  });

  it('drops the question to move on when another tab already did', async () => {
    renderScore(makeServer({ live: { clock: { ...DEFAULT_CLOCK, periods: 4 } } }));
    await tap(t.score.actions.more);
    await tap(s.nextPeriod);
    await act(() => record('tok', { type: 'period', side: 'away', period: 1 }, Date.now()));
    await waitFor(() => expect(screen.queryByRole('button', { name: s.confirm })).toBeNull());
    expect(await stored()).toHaveLength(1);
  });

  it('ends the match after confirming, with the clock stopped', async () => {
    renderScore(makeServer({ live: { clockState: { runningSince: Date.now(), remainingMs: 60_000 } } }));
    await tap(t.score.actions.more);
    await tap(s.endMatch);
    await tap(s.confirm);
    expect(await shows(s.summary)).toBeInTheDocument();
    expect((await readMatch('tok'))!.match).toMatchObject({
      status: 'review',
      live: { clockState: { runningSince: null } },
    });
  });
});

describe('stale questions', () => {
  it('closes a player question when the plays change underneath', async () => {
    renderScore(makeServer({ plays: [pull] }));
    await tap(t.score.actions.pull);
    await shows(s.ask.pull);
    await act(() => undo('tok'));
    expect(await shows(s.homeQuestion)).toBeInTheDocument();
    expect(await stored()).toEqual([]);
  });
});

describe('while taps are ignored', () => {
  it('marks the question and the footer, not the clock', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.pull);
    const area = screen.getByTestId('players').closest('[data-settling]');
    expect(area).not.toBeNull();
    expect(button(s.undo).closest('[data-settling]')).toBe(area);
    expect(button(new RegExp(s.startClock)).closest('[data-settling]')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('players').closest('[data-settling]')).toBeNull());
  });
});

describe('clock and sync', () => {
  it('beeps once when time runs out and stays in the period', async () => {
    renderScore(makeServer({ live: { clockState: { runningSince: Date.now(), remainingMs: 300 } } }));
    const clock = await findButton(/0:01/);
    await waitFor(() => expect(clock).toHaveTextContent('0:00'), { timeout: 2000 });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(beep).toHaveBeenCalledTimes(1);
    expect(clock).toHaveAttribute('data-time-up', 'true');
    // Yellow: red means an error or a deletion, and a team may be red.
    expect(clock).toHaveClass('bg-pick');
    expect(clock).not.toHaveClass('bg-danger');
    expect(await stored()).toEqual([]);
  });

  it('shows overtime without a clock', async () => {
    const period: Play = { type: 'period', side: 'away', period: 1 };
    renderScore(makeServer({ plays: [period, { type: 'period', side: 'home', period: 2 }] }));
    expect((await screen.findAllByText(s.overtime))[0]).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /15:00/ })).toBeNull();
  });

  it('keeps the open question when the clock is stopped or started', async () => {
    renderScore(makeServer());
    await tap(t.score.actions.pull);
    await tap(/15:00/);
    await waitFor(async () =>
      expect((await readMatch('tok'))!.match.live?.clockState.runningSince).not.toBeNull(),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText(s.ask.pull)).toBeInTheDocument();
  });

  it('says how many plays are waiting and then that all are sent', async () => {
    const server = makeServer();
    renderScore(server);
    await findButton(t.score.actions.pull);
    expect(await shows(s.allSent)).toBeInTheDocument();
    server.offline = true;
    await tap(t.score.actions.pull);
    await tap('#4 Huy');
    expect(await shows(s.unsent(1))).toBeInTheDocument();
    server.offline = false;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await shows(s.allSent)).toBeInTheDocument();
  });

  it('explains a refusal and that the plays are still on the phone', async () => {
    const server = makeServer();
    const { ApiError } = await import('@/api/client');
    renderScore(server);
    await findButton(t.score.actions.pull);
    server.faults = [new ApiError('invalid', 422), new ApiError('invalid', 422)];
    await tap(t.score.actions.pull);
    await tap('#4 Huy');
    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(s.problem);
  });
});
