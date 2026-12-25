import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { activePlays, ordBetween, possession, scoreOf } from '@/domain/play';
import { LEVELS } from '@/domain/statLevels';
import type { LiveState, Play, PlayRow, StatFlags } from '@/domain/types';
import { PlayLog } from '../PlayLog';
import {
  away,
  findButton,
  home,
  makeServer,
  renderScore,
  stored,
  tap,
  useTapClock,
  emptyDb,
} from './helpers';

beforeEach(async () => {
  vi.restoreAllMocks();
  useTapClock();
  await emptyDb();
});

const s = t.score;
const plays: Play[] = [
  { type: 'td', side: 'home', period: 1, r: 'h12', passer: 'h7' },
  { type: 'xp', side: 'home', period: 1, points: 1, r: 'h88' },
  { type: 'period', side: 'away', period: 1 },
  { type: 'pull', side: 'away', period: 2, d: 'h12' },
];

let current: PlayRow[] = [];
/** The in-memory list the organizer screen will use: no store behind it. */
interface HostProps {
  readOnly?: boolean;
  flags?: StatFlags;
  initial?: Play[];
  live?: Pick<LiveState, 'first' | 'startQb'>;
}
function Host({ readOnly = false, flags = LEVELS.full, initial = plays, live }: HostProps) {
  const [rows, setRows] = useState<PlayRow[]>(
    initial.map((data, i) => ({ id: `p${i + 1}`, ord: i + 1, deleted: false, data })),
  );
  current = rows;
  return (
    <PlayLog
      plays={rows}
      live={live}
      flags={flags}
      teams={{ home, away }}
      readOnly={readOnly}
      onEdit={(id, data) => setRows((all) => all.map((r) => (r.id === id ? { ...r, data } : r)))}
      onRemove={(id) => setRows((all) => all.map((r) => (r.id === id ? { ...r, deleted: true } : r)))}
      onInsert={(afterId, data) =>
        setRows((all) => {
          const at = all.findIndex((r) => r.id === afterId);
          const ord = ordBetween(all[at]?.ord ?? null, all[at + 1]?.ord ?? null);
          return [...all, { id: `n${all.length}`, ord, deleted: false, data }].sort((a, b) => a.ord - b.ord);
        })
      }
    />
  );
}

const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const data = () => activePlays(current);
const row = (text: RegExp) => findButton(text);

describe('play list', () => {
  it('changes the player and the passer, and turns a TD into a run', async () => {
    render(<Host />);
    await tap(await row(/TD: #12 Khoa/));
    choose(s.field.tdBy, 'h88');
    choose(s.field.passer, 'none');
    await tap(s.save);
    expect(data()[0]).toEqual({ type: 'td', side: 'home', period: 1, r: 'h88', passer: 'none' });
  });

  it('changes the type and the points; the score follows, possession does not', async () => {
    render(<Host />);
    await tap(await row(/Extra point 1/));
    await tap(s.points(2));
    await tap(s.save);
    expect(scoreOf(data())).toEqual({ home: 8, away: 0 });
    await tap(await row(/TD: #12 Khoa/));
    choose(s.field.type, 'int');
    choose(s.field.intBy, 'a4');
    await tap(s.save);
    expect(data()[0]).toMatchObject({ type: 'int', d: 'a4', passer: 'h7' });
    expect(scoreOf(data())).toEqual({ home: 2, away: 0 });
    expect(possession(data(), 'home')).toBe('away');
  });

  it('deletes a play', async () => {
    render(<Host />);
    await tap(await row(/Extra point 1/));
    await tap(s.deletePlay);
    await tap(within(screen.getByRole('dialog')).getByRole('button', { name: s.deletePlay }));
    expect(data()).toHaveLength(3);
    expect(scoreOf(data())).toEqual({ home: 6, away: 0 });
  });

  it('inserts a missed play after a row, in the period of that row', async () => {
    render(<Host />);
    await tap(await row(/TD: #12 Khoa/));
    await tap(s.insertAfter);
    choose(s.field.type, 'safety');
    await tap('Sao Đỏ');
    choose(s.field.safetyBy, 'a11');
    await tap(s.save);
    expect(data()[1]).toEqual({ type: 'safety', side: 'home', period: 1, d: 'a11' });
  });

  it('puts a play after a half marker in the new half, and can insert before the first row', async () => {
    render(<Host />);
    await tap(await row(/Sang hiệp 2/));
    expect(screen.queryByRole('button', { name: s.deletePlay })).toBeNull();
    await tap(s.insertAfter);
    choose(s.field.type, 'sack');
    await tap(s.save);
    expect(data()[3]).toMatchObject({ type: 'sack', period: 2 });
    await tap(s.insertFirst);
    choose(s.field.type, 'adjust');
    expect(screen.getByRole('button', { name: s.save })).toBeDisabled();
    choose(s.field.delta, '3');
    choose(s.reason, 'Phạt');
    await tap(s.save);
    expect(data()[0]).toEqual({ type: 'adjust', side: 'home', period: 1, delta: 3, reason: 'Phạt' });
  });

  it('needs a player for a quarterback change', async () => {
    render(<Host />);
    await tap(s.insertFirst);
    choose(s.field.type, 'qb');
    expect(screen.getByRole('button', { name: s.save })).toBeDisabled();
    choose(s.field.newQb, 'h12');
    await tap(s.save);
    expect(data()[0]).toEqual({ type: 'qb', side: 'home', period: 1, r: 'h12' });
  });

  it('records nobody, not an unknown player, for what this level does not ask', async () => {
    render(<Host flags={LEVELS.light} />);
    await tap(s.insertFirst);
    expect(screen.getByLabelText(s.field.type)).toHaveValue('pull');
    cleanup();
    render(<Host flags={{ ...LEVELS.full, pull: false, pbu: false }} />);
    await tap(s.insertFirst);
    choose(s.field.type, 'incomplete');
    await tap(s.save);
    expect(data()[0]).toMatchObject({ type: 'incomplete', d: 'none' });
    await tap(s.insertFirst);
    choose(s.field.type, 'run');
    await tap(s.save);
    expect(data()[0]).toMatchObject({ type: 'run', d: 'out' });
  });

  it('starts a new play on the team that had the ball there, and a QB who scores ran it in', async () => {
    render(<Host />);
    await tap(await row(/#12 Khoa pull flag/));
    await tap(s.insertAfter);
    choose(s.field.type, 'td');
    choose(s.field.tdBy, 'a9');
    choose(s.field.passer, 'a9');
    await tap(s.save);
    expect(data().at(-1)).toEqual({ type: 'td', side: 'away', period: 2, r: 'a9', passer: 'none' });
  });

  it('keeps the team on offense when a play becomes a safety or a defensive TD', async () => {
    for (const type of ['safety', 'dtd']) {
      render(<Host />);
      await tap(await row(/TD: #12 Khoa/));
      await tap(s.insertAfter);
      choose(s.field.type, type);
      // Cá Mập had the ball, so the points go to Sao Đỏ.
      expect(screen.getByRole('button', { name: 'Sao Đỏ' })).toHaveAttribute('aria-pressed', 'true');
      await tap(s.save);
      expect(data()[1]).toMatchObject({ type, side: 'home' });
      cleanup();
    }
  });

  it('keeps the team and the defender when a sack becomes a safety', async () => {
    render(<Host />);
    await tap(s.insertFirst);
    choose(s.field.type, 'sack');
    choose(s.field.sackBy, 'a4');
    await tap(s.save);
    await tap(await row(/#4 Huy sack/));
    choose(s.field.type, 'safety');
    await tap(s.save);
    expect(data()[0]).toEqual({ type: 'safety', side: 'home', period: 1, d: 'a4' });
    expect(scoreOf(data()).away).toBe(2);
  });

  it('gives an extra point inserted after a defensive TD to the team that scored it', async () => {
    render(
      <Host initial={[{ type: 'dtd', side: 'home', period: 1, d: 'a4', fromInt: false, passer: 'h7' }]} />,
    );
    await tap(await row(/TD phòng thủ/));
    await tap(s.insertAfter);
    choose(s.field.type, 'xp');
    await tap(s.save);
    // Cá Mập was on offense, so Sao Đỏ scored and kicks.
    expect(data()[1]).toMatchObject({ type: 'xp', side: 'away' });
  });

  it('names the current quarterback when a run TD becomes a pass play', async () => {
    for (const type of ['int', 'catch']) {
      render(
        <Host
          live={{ first: 'home', startQb: { home: 'h88', away: 'a9' } }}
          initial={[{ type: 'td', side: 'home', period: 1, r: 'h12', passer: 'none' }]}
        />,
      );
      await tap(await row(/TD: #12 Khoa/));
      choose(s.field.type, type);
      await tap(s.save);
      expect(data()[0]).toMatchObject({ type, passer: 'h88' });
      cleanup();
    }
  });

  it('puts a play before the first row on the team that started with the ball', async () => {
    render(<Host live={{ first: 'away', startQb: { home: 'h7', away: 'a9' } }} />);
    await tap(s.insertFirst);
    await tap(s.save);
    expect(data()[0]).toMatchObject({ type: 'catch', side: 'away', passer: 'a9' });
  });

  it('inserts one play when saved twice while the first is being written', async () => {
    let finish = () => {};
    const onInsert = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<PlayLog plays={[]} flags={LEVELS.full} teams={{ home, away }} onInsert={onInsert} />);
    await tap(s.insertFirst);
    const save = screen.getByRole('button', { name: s.save });
    await tap(save);
    await tap(save);
    expect(onInsert).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    expect(screen.getByRole('button', { name: s.insertFirst })).toBeInTheDocument();
  });

  it('offers nothing to change when read only', async () => {
    render(<Host readOnly />);
    expect(screen.getByText(/TD: #12 Khoa/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('play list while scoring', () => {
  it('opens from the score and edits the stored match without moving the ball', async () => {
    renderScore(
      makeServer({
        plays: [
          { type: 'int', side: 'home', period: 1, d: 'a4', passer: 'h7' },
          { type: 'pull', side: 'away', period: 1, d: 'h12' },
        ],
      }),
    );
    await tap(await findButton(new RegExp(`Cá Mập.*: 0 điểm`)));
    await tap(await row(/#4 Huy interception/));
    await act(async () => choose(s.field.type, 'sack'));
    choose(s.field.sackBy, 'a4');
    await tap(s.save);
    expect((await stored())[0]).toMatchObject({ type: 'sack', d: 'a4' });
    expect(await findButton(new RegExp(`Sao Đỏ.*${s.hasBall}`))).toBeInTheDocument();
  });
});
