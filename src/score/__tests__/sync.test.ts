import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import { activePlays } from '@/domain/play';
import { db } from '../db';
import { beginMatch, editPlay, openMatch, readMatch, record, setStatus, undo } from '../matchStore';
import { backoffDelay, flush, startSync } from '../sync';
import { context, FakeServer, liveState, resetDb, td } from './fakes';

const T = 'token';
const NOW = 1_000_000;
let server: FakeServer;
let stops: (() => void)[] = [];

beforeEach(async () => {
  await resetDb();
  server = new FakeServer();
  await openMatch(T, server);
  await beginMatch(T, liveState(), NOW);
});
afterEach(() => {
  stops.forEach((stop) => stop());
  stops = [];
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const sync = (heartbeatMs = 60_000) => stops.push(startSync(T, server, { heartbeatMs }));
const state = async () => (await readMatch(T))!;
const until = (check: () => unknown) => vi.waitFor(check, { timeout: 4000, interval: 20 });
const allSent = () =>
  until(async () => {
    const s = await state();
    expect([s.unsent, s.matchUnsent, s.match.pending]).toEqual([0, false, null]);
  });
const stored = () => activePlays([...server.plays.values()]).map((p) => (p.type === 'td' ? p.r : p.type));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

it('lùi dần 1, 2, 4… tối đa 15 giây', () => {
  expect([1, 2, 3, 4, 5, 9].map((n) => backoffDelay('retry', n))).toEqual([
    1000, 2000, 4000, 8000, 15000, 15000,
  ]);
  expect(backoffDelay('refused', 10)).toBe(60_000);
});

describe('vòng gửi', () => {
  it('lỗi mạng 3 lần rồi được: mỗi play một bản, gửi lại nguyên văn', async () => {
    await record(T, td('h1'), NOW);
    await record(T, td('h2'), NOW);
    server.faults = ['offline', 'offline', 'offline'];
    sync();
    for (let n = 1; n <= 3; n++) {
      await until(() => expect(server.pushes).toHaveLength(n));
      window.dispatchEvent(new Event('online'));
    }
    await allSent();
    expect(server.writes).toHaveLength(1);
    expect(server.pushes.slice(1)).toEqual(Array(3).fill(server.pushes[0]));
    expect(stored()).toEqual(['h1', 'h2']);
  });

  it('tự gửi lại sau 1 giây, không cần sự kiện nào', async () => {
    server.faults = ['offline'];
    sync();
    await until(() => expect(server.pushes).toHaveLength(2));
  });

  it('gửi khi có thay đổi mà không đợi heartbeat', async () => {
    sync();
    await allSent();
    await record(T, td('h1'), NOW);
    await until(() => expect(stored()).toEqual(['h1']));
  });

  it('sửa play lúc request đang bay thì gửi thêm lần nữa với nội dung mới', async () => {
    await record(T, td('h1'), NOW);
    server.during = async () => {
      server.during = null;
      await editPlay(T, (await state()).plays[0]!.id, td('h2'));
    };
    expect(await flush(T, server)).toBe('more');
    expect((await state()).unsent).toBe(1);
    expect(await flush(T, server)).toBe('sent');
    expect(server.writes.map((w) => w.plays.map((p) => p.data))).toEqual([[td('h1')], [td('h2')]]);
    expect(new Set(server.writes.map((w) => w.pushId)).size).toBe(2);
  });

  it('pushId mới cho mỗi nội dung mới, kể cả heartbeat; heartbeat lặp lại', async () => {
    sync(50);
    await until(() => expect(server.pushes.length).toBeGreaterThanOrEqual(3));
    expect(new Set(server.pushes.map((p) => p.pushId)).size).toBe(server.pushes.length);
  });

  it('mất phản hồi lần gửi final, tải lại trang: cùng pushId, kết thúc sạch, hết heartbeat', async () => {
    await record(T, td('h1'), NOW);
    await setStatus(T, 'review');
    await setStatus(T, 'final');
    server.faults = ['lose-reply'];
    expect(await flush(T, server)).toBe('retry');
    expect(server.status).toBe('final');
    expect((await state()).matchUnsent).toBe(true);

    // A new page: new modules, a new Dexie instance over the same database.
    db.close();
    vi.resetModules();
    const fresh = await import('../sync');
    const freshDb = await import('../db');
    expect(freshDb.db).not.toBe(db);
    stops.push(fresh.startSync(T, server, { heartbeatMs: 30 }));
    await until(async () => expect((await freshDb.db.matches.get(T))!.pending).toBeNull());
    await sleep(150);

    expect(server.pushes.map((p) => p.pushId)).toEqual([server.pushes[0]!.pushId, server.pushes[0]!.pushId]);
    expect(server.pushes[1]).toEqual(server.pushes[0]);
    const match = (await freshDb.db.matches.get(T))!;
    expect([match.mode, match.rev === match.sentRev, match.problem]).toEqual(['write', true, null]);
    freshDb.db.close();
    await db.open();
  });

  it('mất phản hồi final rồi openMatch: closed, không có orphan', async () => {
    await record(T, td('h1'), NOW);
    await setStatus(T, 'final');
    server.faults = ['lose-reply'];
    await flush(T, server);

    expect(await openMatch(T, server)).toBe('closed');
    const s = await state();
    expect([s.unsent, s.matchUnsent, s.orphans, s.match.status]).toEqual([0, false, [], 'final']);
  });

  it('phản hồi có ctx mới thì cập nhật đội hình, không đụng play', async () => {
    await record(T, td('h1'), NOW);
    server.ctx = { ...context(), label: 'mới' };
    await flush(T, server);
    const s = await state();
    expect(s.match.ctx.label).toBe('mới');
    expect(s.plays).toHaveLength(1);
  });

  it('cầu thủ đã rời đội: thay bằng chưa rõ, xóa play qb, gửi lại', async () => {
    await record(T, td('h2'), NOW);
    await record(T, { type: 'qb', side: 'home', period: 1, r: 'h2' }, NOW);
    server.faults = [new ApiError('invalid', 422, { unknownPlayers: ['h2', 'a1'] })];
    expect(await flush(T, server)).toBe('more');
    expect(await flush(T, server)).toBe('sent');

    expect(stored()).toEqual([null]);
    expect(server.live!.startQb).toEqual({ home: 'h1', away: null });
    // Field by field: a random id in the body may well contain "h2".
    const sent = server.writes[0]!;
    const named = [
      ...Object.values(sent.live?.startQb ?? {}),
      ...sent.plays.flatMap((row) => Object.values(row.data)),
    ];
    expect(named).not.toContain('h2');
    expect(server.pushes[1]!.pushId).not.toBe(server.pushes[0]!.pushId);
    expect((await state()).plays).toHaveLength(2);
  });

  it('4xx khác: giữ dữ liệu, ghi problem, gửi lại được', async () => {
    await record(T, td('h1'), NOW);
    server.faults = [new ApiError('invalid', 422)];
    expect(await flush(T, server)).toBe('refused');
    let s = await state();
    expect([s.unsent, s.match.problem, s.match.mode]).toEqual([1, 'invalid', 'write']);
    expect(await flush(T, server)).toBe('sent');
    s = await state();
    expect([s.unsent, s.match.problem]).toEqual([0, null]);
  });

  it('server không nhận final vì hòa: mở lại review để sửa', async () => {
    await setStatus(T, 'final');
    server.faults = [new ApiError('tie', 422)];
    expect(await flush(T, server)).toBe('refused');
    await flush(T, server);
    const { match } = await state();
    expect([match.status, match.problem]).toEqual(['review', 'tie']);
    await setStatus(T, 'live');
    expect((await state()).match.problem).toBeNull();
  });

  it.each([
    ['5xx', new ApiError('unknown', 500)],
    ['trang lạ trả 404', new ApiError('unknown', 404)],
  ])('%s: giữ nguyên push để gửi lại', async (_, fault) => {
    await record(T, td('h1'), NOW);
    server.faults = [fault];
    expect(await flush(T, server)).toBe('retry');
    expect((await state()).match.mode).toBe('write');
    await flush(T, server);
    expect(server.pushes[1]).toEqual(server.pushes[0]);
  });
});

describe('mất quyền ghi', () => {
  it('taken: còn 2 play chưa gửi vào orphans, dừng gửi; force lấy theo server', async () => {
    await record(T, td('h1'), NOW);
    await flush(T, server);
    await record(T, td('h2'), NOW);
    await record(T, td('a1'), NOW);
    server.writer = 'other';
    sync(30);
    await until(async () => expect((await state()).match.mode).toBe('taken'));
    const sent = server.pushes.length;
    await sleep(150);
    expect(server.pushes).toHaveLength(sent);
    expect((await state()).orphans).toHaveLength(2);

    expect(await openMatch(T, server, true)).toBe('write');
    const s = await state();
    expect([s.plays.length, s.orphans.length, s.unsent]).toEqual([1, 2, 0]);
    // The same loop carries on once the device may write again.
    await until(() => expect(server.pushes.length).toBeGreaterThan(sent));
  });

  it('play server đã có y hệt thì không vào orphans', async () => {
    await record(T, td('h1'), NOW);
    server.faults = ['lose-reply'];
    await flush(T, server);
    await record(T, td('h2'), NOW);
    server.writer = 'other';
    // The unanswered push is a replay and accepted; the next one is refused.
    expect(await flush(T, server)).toBe('more');
    expect(await flush(T, server)).toBe('idle');
    expect((await state()).orphans.map((p) => p.data)).toEqual([td('h2')]);
  });

  it('404 khi push: closed, giữ play chưa gửi', async () => {
    await record(T, td('h1'), NOW);
    server.gone = true;
    expect(await flush(T, server)).toBe('idle');
    const s = await state();
    expect([s.match.mode, s.orphans.length, s.plays.length]).toEqual(['closed', 1, 1]);
    expect(await flush(T, server)).toBe('idle');
    expect(server.pushes).toHaveLength(1);
  });

  it('409 closed: chép play chưa gửi vào orphans', async () => {
    await record(T, td('h1'), NOW);
    server.status = 'final';
    await flush(T, server);
    const s = await state();
    expect([s.match.mode, s.orphans.length]).toEqual(['closed', 1]);
  });

  it('409 closed with a typed result: shows it, and keeps the unsent play', async () => {
    await record(T, td('h1'), NOW);
    server.status = 'final';
    server.manual = { home: 14, away: 6 };
    await flush(T, server);
    const s = await state();
    expect([s.match.mode, s.match.status, s.match.manual]).toEqual([
      'closed',
      'final',
      { home: 14, away: 6 },
    ]);
    expect(s.orphans.map((p) => p.data)).toEqual([td('h1')]);
  });
});

describe('hai tab', () => {
  /** Holds the first push until released, and tries a second sender meanwhile. */
  async function race() {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.during = () => gate;
    await record(T, td('h1'), NOW);
    const first = flush(T, server);
    await until(() => expect(server.pushes).toHaveLength(1));
    await record(T, td('h2'), NOW);
    const second = flush(T, server);
    await sleep(300);
    expect(server.pushes).toHaveLength(1);
    release();
    await Promise.all([first, second]);
    expect(stored()).toEqual(['h1', 'h2']);
  }

  it('không có Web Locks: lần gửi sau đợi lần trước', race);

  it('có Web Locks: dùng khóa theo token', async () => {
    const names: string[] = [];
    let tail: Promise<unknown> = Promise.resolve();
    const locks = {
      request: (name: string, run: () => Promise<unknown>) => {
        names.push(name);
        const result = tail.then(run);
        tail = result.catch(() => undefined);
        return result;
      },
    };
    vi.stubGlobal('navigator', { locks });
    await race();
    expect(names).toEqual(['flagt.send.token', 'flagt.send.token']);
  });
});

describe('thứ tự và request đang bay', () => {
  it('seq tăng dần, gửi lại giữ seq, giành lại quyền vẫn tăng tiếp', async () => {
    await record(T, td('h1'), NOW);
    server.faults = ['offline'];
    await flush(T, server);
    await flush(T, server);
    await flush(T, server);
    server.writer = 'other';
    await openMatch(T, server, true);
    await flush(T, server);
    const [a, again, b, c] = server.pushes.map((p) => p.seq);
    expect(again).toBe(a);
    expect(b!).toBeGreaterThan(a!);
    expect(c!).toBeGreaterThan(b!);
  });

  it('push cũ đến muộn không ghi đè', async () => {
    await record(T, td('h1'), NOW);
    await flush(T, server);
    await editPlay(T, (await state()).plays[0]!.id, td('h2'));
    await flush(T, server);
    await server.push(T, { ...server.pushes[0]!, pushId: 'late' });
    expect(stored()).toEqual(['h2']);
  });

  it('hoàn tác lúc bản đầu của play đang bay: sau đó gửi tombstone', async () => {
    await record(T, td('h1'), NOW);
    server.during = async () => {
      server.during = null;
      await undo(T);
    };
    expect(await flush(T, server)).toBe('more');
    expect(await flush(T, server)).toBe('sent');
    expect(stored()).toEqual([]);
    expect((await state()).unsent).toBe(0);
  });

  it('force claim khi còn push chưa có phản hồi: bỏ push đó, không gửi lại', async () => {
    await record(T, td('h1'), NOW);
    server.faults = ['offline'];
    await flush(T, server);
    server.writer = 'other';
    await openMatch(T, server, true);
    await flush(T, server);
    expect(server.pushes[1]!.pushId).not.toBe(server.pushes[0]!.pushId);
    expect(server.pushes[1]!.plays).toEqual([]);
    expect((await state()).orphans).toHaveLength(1);
  });

  it('review về live lúc push đang bay thì gửi tiếp', async () => {
    await setStatus(T, 'review');
    server.during = async () => {
      server.during = null;
      await setStatus(T, 'live');
    };
    expect(await flush(T, server)).toBe('more');
    expect((await state()).matchUnsent).toBe(true);
    expect(await flush(T, server)).toBe('sent');
    expect(server.status).toBe('live');
  });
});
