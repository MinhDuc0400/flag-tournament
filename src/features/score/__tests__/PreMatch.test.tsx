import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '@/i18n/vi';
import { LEVELS } from '@/domain/statLevels';
import { readMatch } from '@/score/matchStore';
import { primeBeep } from '@/lib/beep';
import { isInAppBrowser } from '@/lib/inAppBrowser';
import { button, findButton, makeServer, renderScore, tap, useTapClock, emptyDb } from './helpers';

vi.mock('@/lib/beep', () => ({ beep: vi.fn(), primeBeep: vi.fn() }));

beforeEach(async () => {
  vi.restoreAllMocks();
  useTapClock();
  await emptyDb();
});

const s = t.score;
const live = async () => (await readMatch('tok'))!.match.live;

describe('before the match', () => {
  it('fills in the quarterbacks and asks who attacks first', async () => {
    renderScore(makeServer({ status: 'scheduled' }));
    expect(await screen.findByLabelText(s.qbOf('Cá Mập'))).toHaveValue('h7');
    expect(screen.getByLabelText(s.qbOf('Sao Đỏ'))).toHaveValue('a9');
    expect(button(s.begin)).toBeDisabled();
    await tap('Sao Đỏ');
    fireEvent.change(screen.getByLabelText(s.qbOf('Cá Mập')), { target: { value: '' } });
    await tap(s.begin);
    expect(await findButton(s.actions.catch)).toBeInTheDocument();
    expect(await live()).toMatchObject({ first: 'away', startQb: { home: null, away: 'a9' } });
    expect((await live())?.clockState.runningSince).not.toBeNull();
    expect(primeBeep).toHaveBeenCalled();
  });

  it('lets the level and the clock be changed, offline too', async () => {
    const server = makeServer({ status: 'scheduled' });
    renderScore(server);
    await findButton(s.begin);
    server.offline = true;
    await tap(s.levels.points);
    // Points only: nobody is asked who attacks first.
    expect(screen.queryByText(s.firstOffense)).toBeNull();
    await tap(new RegExp(s.clockRules));
    fireEvent.change(screen.getByLabelText(s.periodMin), { target: { value: '12' } });
    await tap(s.done);
    await tap(s.begin);
    await findButton(s.tdFor('Cá Mập'));
    expect(await live()).toMatchObject({ first: null, stats: LEVELS.points, clock: { periodMin: 12 } });
  });

  const picker = () =>
    within(screen.getByRole('group', { name: s.level }))
      .getAllByRole('button')
      .map((b) => b.textContent);

  it('offers the four levels and says what the chosen one records', async () => {
    renderScore(makeServer({ status: 'scheduled' }));
    await findButton(s.begin);
    expect(picker()).toEqual(['Chỉ điểm', 'Gọn', 'Cơ bản', 'Đầy đủ']);
    for (const [name, hint] of [
      ['Chỉ điểm', 'Chỉ điểm: chỉ TD, extra point, safety.'],
      ['Gọn', 'Gọn: thêm flag pull, interception, sack.'],
      ['Cơ bản', 'Cơ bản: thêm người bắt, người chạy.'],
      ['Đầy đủ', 'Đầy đủ: thêm ném trượt, phá bóng.'],
    ] as const) {
      await tap(name);
      expect(screen.getByText(hint)).toBeInTheDocument();
    }
  });

  it('adds the tournament own flags as a fifth choice, without a description', async () => {
    const base = makeServer({ status: 'scheduled' });
    const defaults = { ...base.ctx.defaults, stats: { ...LEVELS.light, sack: false } };
    renderScore(makeServer({ status: 'scheduled', ctx: { defaults } }));
    await findButton(s.begin);
    expect(picker()).toEqual(['Chỉ điểm', 'Gọn', 'Cơ bản', 'Đầy đủ', 'Theo giải']);
    expect(screen.queryByText(/^(Chỉ điểm|Gọn|Cơ bản|Đầy đủ): /)).toBeNull();
  });

  it('records catches at basic, with no pull flag button, and edits plays into the same types', async () => {
    renderScore(makeServer({ level: 'basic', plays: [{ type: 'sack', side: 'home', period: 1, d: 'a4' }] }));
    await findButton(s.actions.catch);
    for (const name of [s.actions.td, s.actions.run, s.actions.int, s.actions.sack, s.actions.more]) {
      expect(button(name)).toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: s.actions.pull })).toBeNull();
    expect(screen.queryByRole('button', { name: s.actions.incomplete })).toBeNull();
    await tap(screen.getAllByRole('button', { name: new RegExp(s.openLog) })[0]!);
    await tap(within(within(screen.getByRole('dialog')).getByRole('listitem')).getByRole('button'));
    const types = within(screen.getByLabelText(s.field.type))
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value);
    expect(types.slice(0, 5)).toEqual(['catch', 'td', 'run', 'int', 'sack']);
    expect(types).not.toContain('pull');
    expect(types).not.toContain('incomplete');
  });

  it('offers a long name from the given name', async () => {
    renderScore(makeServer({ status: 'scheduled' }));
    expect((await screen.findAllByRole('option', { name: '#21 Hoàng Bảo' })).length).toBeGreaterThan(0);
    expect(screen.queryByRole('option', { name: /Nguyễn/ })).toBeNull();
  });

  it('cannot start without both teams', async () => {
    renderScore(makeServer({ status: 'scheduled', ctx: { away: null } }));
    expect(await findButton(s.begin)).toBeDisabled();
    expect(screen.getByText(s.teamsUnknown)).toBeInTheDocument();
  });

  it('reminds in-app browsers to open in Safari or Chrome', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Zalo iOS');
    renderScore(makeServer({ status: 'scheduled' }));
    expect(await screen.findByText(s.inApp)).toBeInTheDocument();
  });

  it.each([
    ['Mozilla Zalo/23', true],
    ['Mozilla [FBAN/FBIOS;FBAV/1]', true],
    ['Mozilla [FB_IAB/Messenger;FBAV/4]', true],
    ['Mozilla Instagram 300', true],
    ['Mozilla Line/13.1', true],
    ['Mozilla/5.0 (iPhone) Version/17 Mobile Safari/604.1', false],
    ['Mozilla/5.0 (Linux; Android) Chrome/120 Mobile', false],
  ])('isInAppBrowser(%s) is %s', (ua, expected) => {
    expect(isInAppBrowser(ua)).toBe(expected);
  });
});
