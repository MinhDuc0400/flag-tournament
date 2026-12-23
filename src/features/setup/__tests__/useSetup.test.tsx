import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Setup } from '@/domain/setup';
import { RETRY_MS, useSetup } from '../useSetup';
import { FakeOrganizer, fullSetup, player } from './fakes';

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const named = (name: string) => (s: Setup) => ({ ...s, name });
const addPlayer = (s: Setup): Setup => ({
  ...s,
  teams: s.teams.map((t, i) => (i === 0 ? { ...t, players: [...t.players, player('99', 'Mới')] } : t)),
});

async function open(api: FakeOrganizer) {
  const hook = renderHook(() => useSetup('t1', api));
  await wait();
  const type = async (change: (s: Setup) => Setup) => {
    act(() => hook.result.current.update(change));
  };
  return { ...hook, type, state: () => hook.result.current };
}

describe('useSetup', () => {
  it('saves 600 ms after typing stops', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    await type(named('G'));
    await wait(500);
    await type(named('Gi'));
    await wait(500);
    expect(api.saves).toHaveLength(0);
    await wait(100);
    expect(api.saves.map((s) => s.setup.name)).toEqual(['Gi']);
    expect(state().saveState).toBe('saved');
    expect(localStorage.length).toBe(0);
  });

  it('keeps edits made during a save, sends one request at a time and merges person ids', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    const release = api.hold();
    await type(addPlayer);
    await wait(600);
    await type(named('Sau'));
    await wait(2000);
    expect(api.saves).toHaveLength(1);
    await act(async () => release());
    await wait(600);
    expect(api.saves.map((s) => [s.rev, s.setup.name])).toEqual([
      [1, ''],
      [2, 'Sau'],
    ]);
    expect(state().setup?.name).toBe('Sau');
    expect(state().setup?.teams[0]?.players[0]?.personId).toMatch(/^person-/);
    expect(api.saves[1]?.setup.teams[0]?.players[0]?.personId).toMatch(/^person-/);
  });

  it('flushes at once when the page is hidden or left', async () => {
    const api = new FakeOrganizer();
    const { type, unmount } = await open(api);
    await type(named('Ẩn'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(api.saves).toHaveLength(1);
    await wait();
    await type(named('Rời'));
    unmount();
    await wait();
    expect(api.saves).toHaveLength(2);
    vi.restoreAllMocks();
  });

  it('keeps the draft offline, and restores it in a new tab', async () => {
    const api = new FakeOrganizer();
    const first = await open(api);
    api.offline = true;
    await first.type(named('Mất mạng'));
    await wait(600);
    expect(first.state().saveState).toBe('offline');
    first.unmount();
    api.offline = false;
    const second = await open(api);
    expect(second.state().setup?.name).toBe('Mất mạng');
    await wait(600);
    expect(api.bundle.setup.name).toBe('Mất mạng');
    expect(second.state().saveState).toBe('saved');
  });

  it('retries by itself once the network is back', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.offline = true;
    await type(named('Lại'));
    await wait(600);
    api.offline = false;
    await wait(5000);
    expect(state().saveState).toBe('saved');
  });

  it('never overwrites a setup changed elsewhere, until reloaded', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.edit(named('Máy kia'));
    await type(named('Máy này'));
    await wait(600);
    expect(state().saveState).toBe('stale');
    await type(named('Nữa'));
    await wait(10_000);
    expect(api.saves).toHaveLength(1);
    expect(api.bundle.setup.name).toBe('Máy kia');
    await act(async () => state().reload());
    await wait();
    expect(state().saveState).toBe('saved');
    expect(state().setup?.name).toBe('Máy kia');
    expect(localStorage.length).toBe(0);
  });

  it('treats a draft as stale when the server setup moved on', async () => {
    const api = new FakeOrganizer();
    const first = await open(api);
    api.offline = true;
    await first.type(named('Nháp'));
    await wait(600);
    first.unmount();
    api.offline = false;
    api.edit(named('Máy kia'));
    const second = await open(api);
    await wait(2000);
    expect(second.state().saveState).toBe('stale');
    expect(second.state().setup?.name).toBe('Máy kia');
    expect(api.bundle.setup.name).toBe('Máy kia');
  });

  it('carries on when only matches moved the revision (scoring bumps it)', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.edit((s) => s);
    await type(named('Vẫn lưu'));
    await wait(600);
    expect(api.bundle.setup.name).toBe('Vẫn lưu');
    expect(state().saveState).toBe('saved');
  });

  it('is not stale over its own save whose reply was lost', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.dropReply = true;
    await type(addPlayer);
    await wait(600);
    await type(named('Tiếp'));
    await wait(600);
    expect(state().saveState).toBe('saved');
    expect(api.bundle.setup.name).toBe('Tiếp');
  });

  it('puts back what is locked and saves the rest', async () => {
    const api = new FakeOrganizer(fullSetup());
    api.schedule();
    const { type, state } = await open(api);
    const used = api.bundle.setup.teams[0]!.players[0]!;
    api.schedule('live', [{ type: 'pull', side: 'home', period: 1, d: used.id }]);
    await type((s) => ({
      ...s,
      name: 'Đổi tên',
      fields: 1,
      teams: s.teams.map((t) => ({ ...t, players: t.players.filter((p) => p.id !== used.id) })),
    }));
    await wait(600);
    expect(state().rejected).toEqual({ kind: 'locked', keys: ['fields', 'playerRemoved'] });
    expect(state().setup?.fields).toBe(2);
    expect(state().setup?.teams[0]?.players.map((p) => p.id)).toContain(used.id);
    expect(api.bundle.setup.name).toBe('Đổi tên');
    expect(state().saveState).toBe('saved');
  });

  it('reports a signed out session and keeps the draft', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.unauthorized = true;
    await type(named('Hết phiên'));
    await wait(600);
    expect(state().load).toBe('signed-out');
    expect(localStorage.length).toBe(1);
  });

  it('is not stale after a lost reply and a long time offline', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    api.dropReply = true;
    await type(named('Đã tới máy chủ'));
    await wait(600);
    api.offline = true;
    for (let i = 0; i < 8; i++) {
      await type(named(`Sửa ${i}`));
      await wait(RETRY_MS);
    }
    await wait(10 * RETRY_MS);
    api.offline = false;
    await wait(RETRY_MS);
    expect(state().saveState).toBe('saved');
    expect(api.bundle.setup.name).toBe('Sửa 7');
  });

  it('waits for quiet again after a save, unless flushing', async () => {
    const api = new FakeOrganizer();
    const { type, state } = await open(api);
    let release = api.hold();
    await type(named('A'));
    await wait(600);
    await type(named('AB'));
    await act(async () => release());
    await wait(500);
    expect(api.saves).toHaveLength(1);
    await wait(100);
    expect(api.saves).toHaveLength(2);

    release = api.hold();
    await type(named('C'));
    await wait(600);
    await type(named('CD'));
    act(() => void state().flush());
    await act(async () => release());
    await wait();
    expect(api.saves.map((s) => s.setup.name)).toEqual(['A', 'AB', 'C', 'CD']);
  });

  it('does not turn stale when an autosave is due while the schedule is being made', async () => {
    const api = new FakeOrganizer(fullSetup());
    const { type, state } = await open(api);
    const release = api.holdSchedule();
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = state().makeSchedule([]);
    });
    await wait();
    await type(named('Trong lúc tạo'));
    await wait(600);
    await act(async () => release());
    await wait(600);
    expect(await result).toBeNull();
    await type(named('Sau đó'));
    await wait(600);
    expect(state().saveState).toBe('saved');
    expect(api.bundle.setup.name).toBe('Sau đó');
  });

  it('does not remake a schedule the organizer has not seen', async () => {
    const api = new FakeOrganizer(fullSetup());
    const { type, state } = await open(api);
    api.schedule();
    api.edit((s) => s);
    const make = async () => {
      let result: unknown;
      await act(async () => {
        result = await state().makeSchedule([]);
      });
      return result;
    };
    expect(await make()).toBe('changed');
    expect(state().bundle?.matches).toHaveLength(7);
    // The same when the newer schedule arrives with the save made just before.
    api.schedule('scheduled', [], 'x');
    api.edit((s) => s);
    await type(named('Đổi'));
    let result: unknown;
    await act(async () => {
      result = await state().makeSchedule(state().bundle!.matches.map((m) => m.id));
    });
    expect(result).toBe('changed');
    expect(api.scheduled).toEqual([]);
  });

  it('leaves the unsaved draft of another tab alone', async () => {
    const api = new FakeOrganizer();
    const other = await open(api);
    const mine = await open(api);
    api.offline = true;
    await other.type(named('Tab kia'));
    await wait(600);
    api.offline = false;
    await mine.type(named('Tab này'));
    await wait(600);
    expect(api.bundle.setup.name).toBe('Tab này');
    const drafts = Object.keys(localStorage).map((key) => localStorage.getItem(key));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toContain('Tab kia');
  });

  it('leaves no draft behind after being passed from page to page', async () => {
    const api = new FakeOrganizer();
    api.failSaves = true;
    for (const name of ['Trang 1', 'Trang 2']) {
      const page = await open(api);
      await page.type(named(name));
      await wait(600);
      page.unmount();
      await wait(100);
    }
    api.failSaves = false;
    const third = await open(api);
    await wait(600);
    third.unmount();
    await wait();
    expect(api.bundle.setup.name).toBe('Trang 2');
    const fourth = await open(api);
    expect(fourth.state().saveState).toBe('saved');
    expect(fourth.state().setup?.name).toBe('Trang 2');
    expect(localStorage.length).toBe(0);
  });
});
