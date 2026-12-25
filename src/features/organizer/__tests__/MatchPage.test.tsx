import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { LEVELS } from '@/domain/statLevels';
import type { Play } from '@/domain/types';
import { t } from '@/i18n/vi';
import { live, makeBundle, rows, withMatch } from '../../shared/__tests__/fixtures';
import { FakeDay, show, tap, useTapClock } from './fakes';

beforeEach(() => {
  vi.restoreAllMocks();
  useTapClock();
});

/** Someone else's change arriving with a read. */
const poll = () => act(async () => void window.dispatchEvent(new Event('online')));

const change = async (label: string, value: string) => {
  const input = await screen.findByLabelText(label);
  await act(async () => {
    fireEvent.change(input, { target: { value } });
  });
};

describe('match link', () => {
  it('shows the QR, copies the link, and warns before making a new one', async () => {
    const api = new FakeDay(makeBundle());
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    show(api, '/m/rr1');
    const link = `${location.origin}/g/tok-rr1`;
    expect(await screen.findByDisplayValue(link)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: t.qr.alt('Lượt 1 Sân 1') })).toBeInTheDocument();
    await tap(t.qr.copy);
    expect(writeText).toHaveBeenCalledWith(link);
    expect(screen.getByRole('status')).toHaveTextContent(t.qr.copied);
    await tap(t.qr.renew);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.qr.renewAsk);
    expect(api.tokens).toBe(0);
    await tap(t.score.confirm);
    expect(screen.getByDisplayValue(`${location.origin}/g/new-1`)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shares its own link where the browser can', async () => {
    const share = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, share });
    show(new FakeDay(makeBundle()), '/m/rr1');
    await tap(t.qr.share);
    expect(share).toHaveBeenCalledWith({
      title: 'Lượt 1 Sân 1',
      text: expect.stringMatching(/^Lượt 1 Sân 1: Cá Mập - /),
      url: `${location.origin}/g/tok-rr1`,
    });
    vi.unstubAllGlobals();
  });

  it('says to copy by hand when there is no clipboard', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    show(new FakeDay(makeBundle()), '/m/rr1');
    await tap(t.qr.copy);
    expect(screen.getByRole('status')).toHaveTextContent(t.qr.copyByHand);
    expect(warn).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('match settings', () => {
  it('warns about a referee booked twice in the round and still saves', async () => {
    const api = new FakeDay(withMatch(makeBundle(), 'rr2', { refMainId: 'ref1' }));
    show(api, '/m/rr1');
    await change(t.info.refMain, 'ref1');
    expect(screen.getByText(t.day.refConflict('Anh Tài', 'Lượt 1 Sân 1, Lượt 1 Sân 2'))).toBeInTheDocument();
    await change(t.info.startTime, '09:30');
    await tap(t.info.save);
    expect(api.patches).toEqual([{ refMainId: 'ref1', startTime: '09:30' }]);
  });

  it('changes the stats level and clock before the start only', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    await tap(t.score.levels.points);
    await tap(screen.getByRole('checkbox', { name: t.info.ownClock }));
    await change(t.score.periodMin, '12');
    await tap(t.info.save);
    expect(api.patches[0]).toMatchObject({
      statsOverride: LEVELS.points,
      clockOverride: { periodMin: 12 },
    });
  });

  it('describes the level chosen for the match, the tournament one until then', async () => {
    show(new FakeDay(makeBundle()), '/m/rr1');
    const picker = await screen.findByRole('group', { name: t.score.level });
    expect(
      within(picker)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Theo giải', 'Chỉ điểm', 'Gọn', 'Cơ bản', 'Đầy đủ']);
    expect(screen.getByText('Cơ bản: thêm người bắt, người chạy.')).toBeInTheDocument();
    await tap(t.score.levels.light);
    expect(screen.getByText('Gọn: thêm flag pull, interception, sack.')).toBeInTheDocument();
    expect(screen.queryByText('Cơ bản: thêm người bắt, người chạy.')).toBeNull();
  });

  it('shows stats and clock read only once the match started', async () => {
    show(new FakeDay(withMatch(makeBundle(), 'rr1', { status: 'live', live })), '/m/rr1');
    expect(await screen.findByText(`${t.score.level}: ${t.score.levels.basic}`)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: t.score.level })).toBeNull();
  });
});

describe('settings during a save', () => {
  it('keeps what was edited while the save was on its way', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    await change(t.info.startTime, '09:30');
    const release = api.hold();
    await tap(t.info.save);
    await change(t.info.startTime, '09:45');
    await change(t.info.refMain, 'ref2');
    await release();
    expect(screen.getByLabelText(t.info.startTime)).toHaveValue('09:45');
    expect(screen.getByLabelText(t.info.refMain)).toHaveValue('ref2');
    await tap(t.info.save);
    expect(api.patches[1]).toEqual({ startTime: '09:45', refMainId: 'ref2' });
  });
});

const scoring = () => withMatch(makeBundle(), 'rr1', { status: 'live', live, plays: rows(td) });
const home = () => screen.getByLabelText(t.manual.of('Cá Mập'));

describe('typed result while the score moves', () => {
  const scoreAgain = async (api: FakeDay, over = {}) => {
    api.change(withMatch(api.bundle, 'rr1', { plays: rows(td, td), ...over }));
    await poll();
  };

  it('follows the score until a field is edited', async () => {
    const api = new FakeDay(scoring());
    show(api, '/m/rr1');
    await screen.findByLabelText(t.manual.of('Cá Mập'));
    expect(home()).toHaveValue('6');
    await scoreAgain(api);
    expect(home()).toHaveValue('12');
    await change(t.manual.of('Sao Đỏ'), '3');
    api.change(withMatch(api.bundle, 'rr1', { plays: rows(td, td, td) }));
    await poll();
    expect(home()).toHaveValue('12');
  });

  it('counts typing the number already there as an edit', async () => {
    const api = new FakeDay(scoring());
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '');
    await change(t.manual.of('Cá Mập'), '6');
    await scoreAgain(api);
    expect(home()).toHaveValue('6');
  });

  it('shows old and new numbers before typing over a match confirmed meanwhile', async () => {
    const api = new FakeDay(scoring());
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '20');
    await scoreAgain(api, { status: 'final' });
    await tap(t.manual.save);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.numbers('12–0', '20–0'));
    expect(api.manuals).toEqual([]);
    await tap(t.score.confirm);
    expect(api.manuals).toEqual([{ home: 20, away: 0 }]);
  });

  it('keeps what was typed when the match goes live', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '14');
    api.change(withMatch(api.bundle, 'rr1', { status: 'live', live, plays: rows(td) }));
    await poll();
    expect(home()).toHaveValue('14');
    expect(screen.getByLabelText(t.manual.of('Sao Đỏ'))).toHaveValue('');
    await tap(t.manual.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.manual.needBoth);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.manuals).toEqual([]);
  });

  it('names the teams when typing over a score too', async () => {
    show(new FakeDay(scoring()), '/m/rr1');
    await change(t.manual.of('Cá Mập'), '20');
    await tap(t.manual.save);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.result('Cá Mập', 20, 0, 'Sao Đỏ'));
  });

  it.each([['is final', 'final' as const]])('asks when the match %s', async (_, status) => {
    const api = new FakeDay(withMatch(makeBundle(), 'rr1', { status, plays: rows(td) }));
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '20');
    await tap(t.manual.save);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.saveAsk);
    expect(api.manuals).toEqual([]);
  });
});

describe('typed result', () => {
  it('starts empty before the match and refuses a missing score', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    expect(await screen.findByLabelText(t.manual.of('Cá Mập'))).toHaveValue('');
    expect(screen.getByLabelText(t.manual.of('Sao Đỏ'))).toHaveValue('');
    const refused = async () => {
      await tap(t.manual.save);
      expect(screen.getByRole('alert')).toHaveTextContent(t.manual.needBoth);
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(api.manuals).toEqual([]);
    };
    await refused();
    await change(t.manual.of('Cá Mập'), '14');
    expect(screen.queryByRole('alert')).toBeNull();
    await refused();
    await change(t.manual.of('Sao Đỏ'), '201');
    expect(screen.queryByRole('alert')).toBeNull();
    await refused();
  });

  it('asks with the teams and numbers, then saves', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '14');
    await change(t.manual.of('Sao Đỏ'), '6');
    await tap(t.manual.save);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.result('Cá Mập', 14, 6, 'Sao Đỏ'));
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.saveAsk);
    expect(api.manuals).toEqual([]);
    await tap(t.score.confirm);
    expect(api.manuals).toEqual([{ home: 14, away: 6 }]);
    expect(screen.getByText(t.box.manual)).toBeInTheDocument();
  });

  it('does not save the old number for a field that was cleared', async () => {
    const api = new FakeDay(withMatch(makeBundle(), 'rr1', { status: 'final', live, plays: rows(td) }));
    show(api, '/m/rr1');
    expect(await screen.findByLabelText(t.manual.of('Cá Mập'))).toHaveValue('6');
    await change(t.manual.of('Cá Mập'), '');
    await tap(t.manual.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.manual.needBoth);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    ['live', { status: 'live' as const, live }, []],
    ['held by a scorer', {}, ['rr1']],
  ])('asks first when the match is %s', async (_, over, held) => {
    const api = new FakeDay({ ...withMatch(makeBundle(), 'rr1', over), held });
    show(api, '/m/rr1');
    await change(t.manual.of('Cá Mập'), '14');
    await change(t.manual.of('Sao Đỏ'), '6');
    await tap(t.manual.save);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.busyAsk);
    expect(api.manuals).toEqual([]);
    await tap(t.score.confirm);
    expect(api.manuals).toHaveLength(1);
  });

  it('refuses a level knockout result', async () => {
    const api = new FakeDay(withMatch(makeBundle(), 'final', { homeId: 't1', awayId: 't2' }));
    show(api, '/m/final');
    await change(t.manual.of('Cá Mập'), '0');
    await change(t.manual.of('Sao Đỏ'), '0');
    await tap(t.manual.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.manual.tie);
    expect(api.manuals).toEqual([]);
  });

  it('is cleared after a warning about where the match goes', async () => {
    const api = new FakeDay(
      withMatch(makeBundle(), 'rr1', { status: 'final', manual: { home: 1, away: 0 } }),
    );
    show(api, '/m/rr1');
    await tap(t.manual.clear);
    expect(screen.getByRole('dialog')).toHaveTextContent(t.manual.clearToScheduled);
    await tap(t.score.confirm);
    expect(api.cleared).toEqual(['rr1']);
  });
});

const td: Play = { type: 'td', side: 'home', period: 1, r: 't1-2', passer: 't1-1' };
const xp: Play = { type: 'xp', side: 'home', period: 1, points: 1, r: 't1-3' };
const final = () => withMatch(makeBundle(), 'rr1', { status: 'final', live, plays: rows(td, xp) });

/** Opens the editor and removes the extra point: 7-0 becomes 6-0. */
async function removeXp() {
  await tap(t.edit.start);
  await tap(/Extra point 1 điểm/);
  await tap(t.score.deletePlay);
  await tap(within(screen.getByRole('dialog')).getByRole('button', { name: t.score.deletePlay }));
}
const scoreText = () => screen.getByRole('group', { name: t.day.score }).textContent;
const save = () => tap(t.edit.save);

describe('editing a finished match', () => {
  it('changes the score only after Save', async () => {
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    expect(scoreText()).toBe('7–0');
    expect(screen.getByText(t.edit.draftScore(6, 0))).toBeInTheDocument();
    expect(api.edits).toEqual([]);
    await save();
    expect(api.edits[0]?.plays.map((p) => p.deleted)).toEqual([false, true]);
    expect(scoreText()).toBe('6–0');
    expect(screen.getByRole('button', { name: t.edit.start })).toBeInTheDocument();
  });

  it('shows one Save while a play is open', async () => {
    show(new FakeDay(final()), '/m/rr1');
    await tap(t.edit.start);
    await tap(/Extra point 1 điểm/);
    expect(screen.getAllByRole('button', { name: t.edit.save })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: t.edit.cancel })).toBeNull();
    await tap(t.score.cancel);
    expect(screen.getByRole('button', { name: t.edit.cancel })).toBeInTheDocument();
  });

  it('has no empty bar under an open play form', async () => {
    show(new FakeDay(final()), '/m/rr1');
    await tap(t.edit.start);
    expect(document.querySelector('.sticky')).not.toBeNull();
    await tap(/Extra point 1 điểm/);
    expect(document.querySelector('.sticky')).toBeNull();
  });

  it('retries with the new revision when this match did not change', async () => {
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    // Another pitch pushed a play: the tournament moved on, this match did not.
    api.beforeEdit = () => api.change(withMatch(api.bundle, 'rr2', { status: 'live' }));
    await save();
    expect(api.edits.map((e) => e.rev)).toEqual([1, 2]);
    expect(scoreText()).toBe('6–0');
  });

  it('keeps the edits and offers a reload when this match changed', async () => {
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    api.beforeEdit = () => api.change(withMatch(api.bundle, 'rr1', { plays: rows(td, xp, td) }));
    await save();
    expect(api.edits).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.changed);
    expect(screen.queryByRole('button', { name: /Extra point 1 điểm/ })).toBeNull();
    expect(screen.getByRole('button', { name: t.edit.save })).toBeDisabled();
    await tap(t.edit.reload);
    await tap(t.score.confirm);
    expect(screen.getByText(t.edit.draftScore(13, 0))).toBeInTheDocument();
  });

  it('explains a level knockout score and players who left', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    api.editErrors = [new ApiError('tie', 422)];
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.tie);
    api.editErrors = [new ApiError('invalid', 422, { unknownPlayers: ['t1-2'] })];
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.unknownPlayers('#2 Người 12'));
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps the edits when the network is gone', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    api.offline = true;
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.offline);
    expect(warn).toHaveBeenCalled();
    expect(screen.getByText(t.edit.draftScore(6, 0))).toBeInTheDocument();
  });

  it('locks the list and Cancel while saving', async () => {
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    const release = api.hold();
    await save();
    expect(screen.queryByRole('button', { name: t.score.insertFirst })).toBeNull();
    expect(screen.queryByRole('button', { name: /pull flag|TD:/ })).toBeNull();
    expect(screen.getByRole('button', { name: t.edit.cancel })).toBeDisabled();
    await release();
    expect(scoreText()).toBe('6–0');
  });

  it('does not promise to discard during a save, and stops retrying once left', async () => {
    const api = new FakeDay(final());
    const router = show(api, '/m/rr1');
    await removeXp();
    const release = api.hold();
    await save();
    await act(async () => {
      await router.navigate('/t/x');
    });
    const sheet = screen.getByRole('dialog');
    expect(sheet).toHaveTextContent(t.edit.leaveSaving);
    expect(sheet).not.toHaveTextContent(t.edit.leaveAsk);
    await tap(t.score.confirm);
    expect(router.state.location.pathname).toBe('/t/x');
    api.change(withMatch(api.bundle, 'rr2', { status: 'live' }));
    await release();
    expect(api.edits).toHaveLength(1);
  });

  it('does not blame the network when the tournament keeps moving', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await removeXp();
    api.editErrors = Array.from({ length: 5 }, () => new ApiError('stale', 409));
    await save();
    expect(api.edits).toHaveLength(5);
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.busy);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the changed-elsewhere warning on screen while a play is open', async () => {
    const api = new FakeDay(final());
    show(api, '/m/rr1');
    await tap(t.edit.start);
    await tap(/Extra point 1 điểm/);
    api.change(withMatch(api.bundle, 'rr1', { plays: rows(td, xp, td) }));
    await poll();
    expect(screen.getByRole('alert')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent(t.edit.changed);
  });

  it('counts input in an open play form as unsaved', async () => {
    const router = show(new FakeDay(final()), '/m/rr1');
    await tap(t.edit.start);
    await tap(/Extra point 1 điểm/);
    await tap(t.score.points(2));
    await act(async () => {
      await router.navigate('/t/x');
    });
    expect(router.state.location.pathname).toBe('/m/rr1');
    expect(screen.getByRole('dialog')).toHaveTextContent(t.edit.leaveAsk);
  });

  it('leaves freely from a form nothing was entered in', async () => {
    const router = show(new FakeDay(final()), '/m/rr1');
    await tap(t.edit.start);
    await tap(/Extra point 1 điểm/);
    await tap(t.score.points(2));
    await tap(t.score.cancel);
    await tap(t.score.insertFirst);
    await act(async () => {
      await router.navigate('/t/x');
    });
    expect(router.state.location.pathname).toBe('/t/x');
  });

  it('asks before leaving or cancelling with unsaved edits', async () => {
    const router = show(new FakeDay(final()), '/m/rr1');
    await removeXp();
    await act(async () => {
      await router.navigate('/t/x');
    });
    expect(router.state.location.pathname).toBe('/m/rr1');
    const sheet = screen.getByRole('dialog');
    expect(sheet).toHaveTextContent(t.edit.leaveAsk);
    await tap(within(sheet).getByRole('button', { name: t.score.cancel }));
    await tap(t.edit.cancel);
    await tap(t.score.confirm);
    expect(screen.getByRole('button', { name: t.edit.start })).toBeInTheDocument();
    expect(scoreText()).toBe('7–0');
  });
});

describe('a missing match', () => {
  it('says so', async () => {
    show(new FakeDay(makeBundle()), '/m/nope');
    expect(await screen.findByText(t.day.matchNotFound)).toBeInTheDocument();
  });

  it('says so once a match on screen is gone', async () => {
    const api = new FakeDay(makeBundle());
    show(api, '/m/rr1');
    await screen.findByRole('button', { name: t.qr.copy });
    api.change({ ...api.bundle, matches: [] });
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(screen.getByText(t.day.matchNotFound)).toBeInTheDocument();
  });
});

describe('a tournament put away', () => {
  it.each(['archived', 'deleted'] as const)(
    'shows a match of an %s one without any control',
    async (state) => {
      show(new FakeDay({ ...final(), state }), '/m/rr1');
      expect(await screen.findByText(t.state[state])).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: t.day.playList })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t.edit.start })).toBeNull();
      expect(screen.queryByRole('heading', { name: t.manual.title })).toBeNull();
      expect(screen.queryByRole('heading', { name: t.qr.scorer })).toBeNull();
      expect(screen.queryByRole('button', { name: t.info.save })).toBeNull();
      expect(screen.queryByRole('button', { name: t.state.restore })).toBeNull();
      expect(screen.queryByRole('button', { name: t.state.unarchive })).toBeNull();
    },
  );

  it('gives no scorer link for a match not yet played in a deleted one', async () => {
    show(new FakeDay({ ...makeBundle(), state: 'deleted' }), '/m/rr1');
    expect(await screen.findByText(t.state.deleted)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('says why a change was refused and reads the tournament again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(makeBundle());
    api.newToken = async () => {
      api.change({ ...api.bundle, state: 'deleted' });
      throw new ApiError('read-only', 409);
    };
    show(api, '/m/rr1');
    await tap(t.qr.renew);
    await tap(t.score.confirm);
    expect(screen.getByRole('alert')).toHaveTextContent(t.state.readOnly);
    expect(await screen.findByText(t.state.deleted)).toBeInTheDocument();
  });

  it('keeps play edits on screen but unsavable when saving is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const api = new FakeDay(final());
    api.beforeEdit = () => {
      api.change({ ...api.bundle, state: 'archived' });
      api.editErrors.push(new ApiError('read-only', 409));
    };
    show(api, '/m/rr1');
    await removeXp();
    await tap(t.edit.save);
    expect(screen.getByRole('alert')).toHaveTextContent(t.state.readOnly);
    expect(screen.getByText(t.state.archived)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.edit.save })).toBeDisabled();
    expect(api.edits).toHaveLength(1);
  });
});
