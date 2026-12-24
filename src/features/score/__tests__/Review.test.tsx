import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import type { Play } from '@/domain/types';
import { context } from '@/score/__tests__/fakes';
import { readMatch } from '@/score/matchStore';
import { button, findButton, makeServer, renderScore, stored, tap, useTapClock, emptyDb } from './helpers';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), primeBeep: vi.fn() }));

beforeEach(async () => {
  vi.restoreAllMocks();
  useTapClock();
  await emptyDb();
});

const s = t.score;
const played: Play[] = [
  { type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' },
  { type: 'xp', side: 'home', period: 1, points: 1, r: null },
  { type: 'period', side: 'away', period: 1 },
  { type: 'td', side: 'away', period: 2, r: null, passer: 'a9' },
];
const tied: Play[] = [
  { type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' },
  { type: 'period', side: 'away', period: 1 },
  { type: 'td', side: 'away', period: 2, r: 'a4', passer: 'a9' },
];

describe('summary', () => {
  it('shows the score, the score by period, player stats and unknown plays', async () => {
    renderScore(makeServer({ status: 'review', plays: played }));
    expect(await screen.findByText(s.summary)).toBeInTheDocument();
    expect(screen.getByLabelText('Cá Mập: 7 điểm')).toBeInTheDocument();
    expect(screen.getByLabelText('Sao Đỏ: 6 điểm')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: s.byPeriod });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('#12 Khoa').parentElement).toHaveTextContent('1 TD');
    expect(screen.getByText('#7 Duy').parentElement).toHaveTextContent('1 TD ném');
    expect(screen.getByText(s.unknownCount(2))).toBeInTheDocument();
  });

  it('leaves out a player with nothing to show, such as a QB intercepted while offense is off', async () => {
    const int: Play = { type: 'int', side: 'home', period: 1, d: 'a4', passer: 'h7' };
    renderScore(makeServer({ status: 'review', plays: [int] }));
    expect(await screen.findByText('#4 Huy')).toBeInTheDocument();
    expect(screen.queryByText('#7 Duy')).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: 'Cá Mập' })).toBeNull();
  });

  it.each([
    ['light', false, false],
    ['basic', true, false],
    ['full', true, true],
  ] as const)(
    'at %s, shows completions and catches only when recorded',
    async (level, carries, incompletes) => {
      renderScore(makeServer({ level, status: 'review', plays: played }));
      const passer = (await screen.findByText('#7 Duy')).parentElement!;
      const scorer = screen.getByText('#12 Khoa').parentElement!;
      for (const [element, text, recorded] of [
        [passer, s.stats.passing(1, 1), incompletes],
        [scorer, s.stats.catches(1), carries],
      ] as const) {
        if (recorded) expect(element).toHaveTextContent(text);
        else expect(element).not.toHaveTextContent(text);
      }
    },
  );

  it('can go on scoring', async () => {
    renderScore(makeServer({ status: 'review', plays: played }));
    await tap(s.resume);
    // The last TD still owes its extra point.
    expect(await screen.findByText(s.ask.xp)).toBeInTheDocument();
  });

  it('confirms, and keeps saying so while something is unsent', async () => {
    const server = makeServer({ status: 'review', plays: played });
    renderScore(server);
    await findButton(s.confirmResult);
    server.offline = true;
    await tap(s.confirmResult);
    expect(await screen.findByText(s.keepOpen)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.confirmResult })).toBeNull();
    expect(screen.queryByRole('button', { name: s.resume })).toBeNull();
    // View only: the play log is there with nothing to press.
    expect(screen.getByText(/TD: #12 Khoa/).closest('button')).toBeNull();
    server.offline = false;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(server.status).toBe('final'));
    expect(await screen.findByText(s.allSent)).toBeInTheDocument();
  });

  it('offers overtime instead of confirming a level knockout match', async () => {
    renderScore(makeServer({ status: 'review', plays: tied, ctx: { stage: context('final').stage } }));
    await findButton(s.playOvertime);
    expect(screen.queryByRole('button', { name: s.confirmResult })).toBeNull();
    await tap(s.playOvertime);
    expect((await screen.findAllByText(s.overtime))[0]).toBeInTheDocument();
    expect((await stored()).at(-1)).toEqual({ type: 'period', side: 'home', period: 2 });
    expect((await readMatch('tok'))!.match.status).toBe('live');
  });

  it('lets a level round robin match be confirmed', async () => {
    renderScore(makeServer({ status: 'review', plays: tied }));
    expect(await findButton(s.confirmResult)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: s.playOvertime })).toBeNull();
  });

  it('opens an editable play list', async () => {
    renderScore(makeServer({ status: 'review', plays: played }));
    await tap(s.playList);
    expect(button(/TD: #12 Khoa/)).toBeInTheDocument();
  });
});
