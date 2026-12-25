import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { activePlays } from '@/domain/play';
import { DEFAULT_CLOCK } from '@/domain/clock';
import type { Play } from '@/domain/types';
import { db } from '../db';
import {
  beginMatch,
  editPlay,
  insertPlay,
  openMatch,
  readMatch,
  record,
  removePlay,
  setClock,
  setStatus,
  undo,
  useMatch,
} from '../matchStore';
import { flush } from '../sync';
import { context, FakeServer, liveState, resetDb, td } from './fakes';

const T = 'token';
const NOW = 1_000_000;
let server: FakeServer;

beforeEach(async () => {
  await resetDb();
  server = new FakeServer();
});

const state = async () => (await readMatch(T))!;
const scorers = async () => activePlays((await state()).plays).map((p) => (p.type === 'td' ? p.r : p.type));
const open = async (live = liveState()) => {
  expect(await openMatch(T, server)).toBe('write');
  await beginMatch(T, live, NOW);
};

describe('ghi play', () => {
  it('record ba lần rồi undo hai lần còn một; undo để lại tombstone', async () => {
    await open();
    for (const r of ['h1', 'h2', 'a1']) await record(T, td(r), NOW);
    await undo(T);
    await undo(T);
    expect(await scorers()).toEqual(['h1']);
    expect((await state()).plays.map((p) => p.deleted)).toEqual([false, true, true]);
    await record(T, td('a2'), NOW);
    expect(await scorers()).toEqual(['h1', 'a2']);
  });

  it('insert, edit, remove giữ đúng thứ tự và không đụng đồng hồ', async () => {
    await open();
    await record(T, td('h1'), NOW);
    await record(T, td('h2'), NOW);
    const [first] = (await state()).plays;
    const clock = (await state()).match.live!.clockState;
    await insertPlay(T, first!.id, td('a1'));
    await insertPlay(T, null, td('a2'));
    expect(await scorers()).toEqual(['a2', 'h1', 'a1', 'h2']);
    await editPlay(T, first!.id, { type: 'timeout', side: 'home', period: 1 });
    await removePlay(T, (await state()).plays[0]!.id);
    expect(await scorers()).toEqual(['timeout', 'a1', 'h2']);
    expect((await state()).match.live!.clockState).toEqual(clock);
  });

  it('hai lần record song song không mất play nào', async () => {
    await open();
    await Promise.all([record(T, td('h1'), NOW), record(T, td('h2'), NOW)]);
    const { plays } = await state();
    expect(new Set(plays.map((p) => p.ord)).size).toBe(2);
    expect((await scorers()).sort()).toEqual(['h1', 'h2']);
  });

  it('mở lại database vẫn còn play, đồng hồ, trạng thái', async () => {
    await open();
    await record(T, td('h1'), NOW);
    const before = await state();
    db.close();
    await db.open();
    expect(await state()).toEqual(before);
    expect(before.match.status).toBe('live');
    expect(before.match.live!.clockState.runningSince).toBe(NOW);
  });

  it('từ chối khi mode không phải write, chưa bắt đầu, hoặc đã xác nhận', async () => {
    await openMatch(T, server);
    await expect(record(T, td(), NOW)).rejects.toThrow('scheduled');
    await beginMatch(T, liveState(), NOW);
    await db.matches.update(T, { mode: 'taken' });
    await expect(record(T, td(), NOW)).rejects.toThrow('taken');
    await db.matches.update(T, { mode: 'write' });
    await setStatus(T, 'review');
    await expect(record(T, td(), NOW)).rejects.toThrow('review');
    await insertPlay(T, null, td('h1'));
    await setStatus(T, 'final');
    await expect(undo(T)).rejects.toThrow('final');
    await expect(setStatus(T, 'live')).rejects.toThrow('final');
    expect(await scorers()).toEqual(['h1']);
  });

  it('không xác nhận trận loại trực tiếp đang hòa', async () => {
    server.ctx = context('final');
    await open();
    await expect(setStatus(T, 'final')).rejects.toThrow('level');
    await record(T, td('h1'), NOW);
    await setStatus(T, 'final');
    expect((await state()).match.status).toBe('final');
  });
});

describe('đồng hồ', () => {
  const stopEvery = liveState({ clock: { ...DEFAULT_CLOCK, mode: 'stopEvery' } });

  it('record tự dừng theo autoStops', async () => {
    await open(stopEvery);
    await record(T, td(), NOW + 60_000);
    expect((await state()).match.live!.clockState).toEqual({
      runningSince: null,
      remainingMs: 14 * 60_000,
    });
  });

  it('play period lưu hiệp vừa hết, đặt lại đồng hồ, tính giờ nghỉ; undo bỏ giờ nghỉ', async () => {
    await open();
    const period: Play = { type: 'period', side: 'away', period: 9 };
    await record(T, period, NOW);
    let { match, plays } = await state();
    expect(plays[0]!.data.period).toBe(1);
    expect(match.live!.clockState).toEqual({ runningSince: null, remainingMs: 15 * 60_000 });
    expect(match.live!.breakUntil).toBe(NOW + 5 * 60_000);

    await setClock(T, { runningSince: NOW, remainingMs: 1000 });
    expect((await state()).match.live!.breakUntil).toBeNull();

    await record(T, period, NOW);
    ({ match, plays } = await state());
    // Overtime comes next: no break.
    expect([plays[1]!.data.period, match.live!.breakUntil]).toEqual([2, null]);

    await setClock(T, { runningSince: NOW, remainingMs: 1000 });
    await undo(T);
    ({ match } = await state());
    expect([match.live!.breakUntil, match.live!.clockState.runningSince]).toEqual([null, null]);
  });
});

describe('openMatch', () => {
  it('mất mạng: đã mở thì ghi tiếp từ máy, chưa mở thì offline-new', async () => {
    await open();
    server.offline = true;
    expect(await openMatch(T, server)).toBe('write');
    expect(await openMatch('other', server)).toBe('offline-new');
  });

  it('5xx coi như mất mạng; 404 không có dữ liệu là not-found', async () => {
    await open();
    server.claim = () => Promise.reject(new ApiError('unknown', 500));
    expect(await openMatch(T, server)).toBe('write');
    server.claim = () => Promise.reject(new ApiError('not-found', 404));
    expect(await openMatch('other', server)).toBe('not-found');
  });

  it('claim lại giữ play và trạng thái chưa gửi', async () => {
    await open();
    await record(T, td('h1'), NOW);
    await flush(T, server);
    await record(T, td('h2'), NOW);
    await setStatus(T, 'review');
    const [sent] = (await state()).plays;
    server.plays.set(sent!.id, { ...server.plays.get(sent!.id)!, data: td('a1') });
    server.plays.set('extra', { id: 'extra', ord: 9, deleted: false, data: td('a2') });

    expect(await openMatch(T, server)).toBe('write');
    expect(await scorers()).toEqual(['a1', 'h2', 'a2']);
    const after = await state();
    expect([after.match.status, after.unsent, after.matchUnsent]).toEqual(['review', 1, true]);
  });

  it('máy khác đang ghi: taken, play chưa gửi vào orphans; giành lại lấy theo server', async () => {
    await open();
    await record(T, td('h1'), NOW);
    await flush(T, server);
    await record(T, td('h2'), NOW);
    await record(T, td('a1'), NOW);
    server.writer = 'other';

    expect(await openMatch(T, server)).toBe('taken');
    expect((await state()).match.mode).toBe('taken');
    expect((await state()).orphans).toHaveLength(2);

    expect(await openMatch(T, server, true)).toBe('write');
    const after = await state();
    expect([await scorers(), after.orphans.length, after.unsent]).toEqual([['h1'], 2, 0]);
  });

  it('mất phản hồi khi giành quyền: mở lại không trộn play cũ vào', async () => {
    await open();
    await record(T, td('h1'), NOW);
    server.writer = 'other';
    await flush(T, server);
    // The forced claim reached the server, its answer did not reach this device.
    server.writer = (await state()).match.writerId;

    expect(await openMatch(T, server)).toBe('write');
    const after = await state();
    expect([after.plays.length, after.orphans.length, after.unsent]).toEqual([0, 1, 0]);
  });

  it('lỗi trên máy không bị coi là mất mạng', async () => {
    await open();
    server.claim = () => Promise.reject(new Error('bug'));
    await expect(openMatch(T, server)).rejects.toThrow('bug');
  });

  it('taken mà chưa có dữ liệu trên máy chỉ trả taken', async () => {
    server.writer = 'other';
    expect(await openMatch(T, server)).toBe('taken');
    expect(await readMatch(T)).toBeUndefined();
  });

  it('server đã final: lưu bản để xem, trả closed; mở lại được khi ban tổ chức mở trận', async () => {
    server.seed('final', [{ id: 'p', ord: 1, deleted: false, data: td('h1') }]);
    expect(await openMatch(T, server)).toBe('closed');
    expect((await state()).match.mode).toBe('closed');
    expect(await scorers()).toEqual(['h1']);
    server.status = 'review';
    expect(await openMatch(T, server)).toBe('write');
    expect((await state()).match.status).toBe('review');
  });

  it('link bị thay (404): closed và giữ play chưa gửi', async () => {
    await open();
    await record(T, td('h1'), NOW);
    server.gone = true;
    expect(await openMatch(T, server)).toBe('closed');
    expect((await state()).orphans).toHaveLength(1);
  });
});

describe('useMatch', () => {
  it('cập nhật theo database, sắp theo ord, đếm phần chưa gửi', async () => {
    const hook = renderHook(() => useMatch(T));
    expect(hook.result.current).toBeUndefined();
    await open();
    await record(T, td('h1'), NOW);
    await insertPlay(T, null, td('h2'));
    await waitFor(() => expect(hook.result.current?.unsent).toBe(2));
    expect(hook.result.current!.plays.map((p) => p.data.type === 'td' && p.data.r)).toEqual(['h2', 'h1']);
    expect(hook.result.current!.matchUnsent).toBe(true);
  });
});

describe('không hỏi được server', () => {
  const lostFinal = async () => {
    await open();
    await record(T, td('h1'), NOW);
    await setStatus(T, 'final');
    server.faults = ['lose-reply'];
    await flush(T, server);
    db.close();
    await db.open();
    server.peekOffline = true;
  };

  it('final đã lưu, mất phản hồi, peek lỗi: chưa bỏ play nào, lần sau thì sạch', async () => {
    await lostFinal();
    expect(await openMatch(T, server)).toBe('closed');
    let s = await state();
    expect([s.match.mode, s.orphans, s.plays.length]).toEqual(['closed', [], 1]);
    await expect(record(T, td(), NOW)).rejects.toThrow('closed');
    expect(await flush(T, server)).toBe('retry');

    server.peekOffline = false;
    expect(await flush(T, server)).toBe('idle');
    s = await state();
    expect([s.match.mode, s.orphans, s.unsent, s.matchUnsent]).toEqual(['closed', [], 0, false]);
  });

  it('như trên, giải quyết bằng openMatch', async () => {
    await lostFinal();
    await openMatch(T, server);
    server.peekOffline = false;
    expect(await openMatch(T, server)).toBe('closed');
    const s = await state();
    expect([s.orphans, s.unsent, s.matchUnsent]).toEqual([[], 0, false]);
  });

  it.each(['openMatch', 'flush'])(
    'push đã lưu, mất phản hồi, máy khác giành quyền, peek lỗi: không có orphan giả (%s)',
    async (path) => {
      await open();
      await record(T, td('h1'), NOW);
      server.faults = ['lose-reply'];
      await flush(T, server);
      server.writer = 'other';
      server.lastPushId = 'theirs';
      server.peekOffline = true;
      if (path === 'openMatch') expect(await openMatch(T, server)).toBe('taken');
      else expect(await flush(T, server)).toBe('retry');
      expect((await state()).orphans).toEqual([]);
      expect((await state()).plays).toHaveLength(1);

      server.peekOffline = false;
      expect(await flush(T, server)).toBe('idle');
      const s = await state();
      expect([s.match.mode, s.orphans, s.unsent]).toEqual(['taken', [], 0]);
    },
  );

  it('có bản server thì xóa cả orphan cũ đã có trên đó', async () => {
    await open();
    await record(T, td('h1'), NOW);
    const [mine] = (await state()).plays;
    server.gone = true;
    await flush(T, server);
    expect((await state()).orphans).toHaveLength(1);
    server.gone = false;
    server.plays.set(mine!.id, { id: mine!.id, ord: mine!.ord, deleted: false, data: mine!.data });
    expect(await openMatch(T, server)).toBe('write');
    expect((await state()).orphans).toEqual([]);
  });

  it('hai phiên bản khác nhau của một play đều được giữ trong orphans', async () => {
    await open();
    await record(T, td('h1'), NOW);
    server.gone = true;
    await flush(T, server);
    server.gone = false;
    await db.matches.update(T, { mode: 'write' });
    await editPlay(T, (await state()).plays[0]!.id, td('h2'));
    server.gone = true;
    await flush(T, server);
    await db.matches.update(T, { mode: 'write' });
    await flush(T, server);
    expect((await state()).orphans.map((p) => p.data)).toEqual([td('h1'), td('h2')]);
  });
});

describe('ban tổ chức mở lại trận', () => {
  it.each(['review', 'scheduled'] as const)(
    'mở lại về %s: lấy theo server, không tự gửi play đã để riêng',
    async (status) => {
      await open();
      await record(T, td('h1'), NOW);
      server.status = 'final';
      await flush(T, server);
      expect((await state()).match.mode).toBe('closed');

      server.seed(status, [], status === 'review' ? liveState() : null);
      server.writer = null;
      server.pushes = [];
      expect(await openMatch(T, server)).toBe('write');
      let s = await state();
      expect([s.plays, s.orphans.length, s.match.status]).toEqual([[], 1, status]);

      if (status === 'review') await setStatus(T, 'live');
      else await beginMatch(T, liveState(), NOW);
      await record(T, td('a1'), NOW);
      expect(await flush(T, server)).toBe('sent');
      s = await state();
      expect([s.unsent, s.matchUnsent, s.orphans.length]).toEqual([0, false, 1]);
      expect([...server.plays.values()].map((p) => p.data)).toEqual([td('a1')]);
    },
  );
});

describe('hoàn tác sang hiệp', () => {
  const period: Play = { type: 'period', side: 'away', period: 1 };

  it('đồng hồ trở lại như trước khi sang hiệp, ở trạng thái dừng, cả sau khi mở lại trang', async () => {
    await open();
    await record(T, period, NOW + 60_000);
    await flush(T, server);
    await openMatch(T, server);
    await undo(T);
    const { match } = await state();
    expect(match.live!.clockState).toEqual({ runningSince: null, remainingMs: 14 * 60_000 });
    expect(match.live!.breakUntil).toBeNull();
    expect(JSON.stringify(server.pushes)).not.toContain('clockBefore');
  });

  it('không có đồng hồ cũ thì chỉ dừng đồng hồ', async () => {
    await open();
    await insertPlay(T, null, period);
    await undo(T);
    const { clockState } = (await state()).match.live!;
    expect(clockState.runningSince).toBeNull();
  });
});

describe('the typed result', () => {
  it('reads as null from a row stored before it was kept', async () => {
    await openMatch(T, server);
    await db.matches.toCollection().modify((row) => {
      delete (row as Partial<typeof row>).manual;
    });
    expect((await state()).match.manual).toBeNull();
  });

  it('is null when the server does not send one', async () => {
    const claim = server.claim.bind(server);
    vi.spyOn(server, 'claim').mockImplementation(async (...args) => {
      const snap: Partial<Awaited<ReturnType<typeof claim>>> = await claim(...args);
      delete snap.manual;
      return snap as Awaited<ReturnType<typeof claim>>;
    });
    await openMatch(T, server);
    expect((await db.matches.toArray())[0]).toHaveProperty('manual', null);
  });
});
