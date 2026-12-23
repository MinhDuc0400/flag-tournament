import { beforeEach, describe, expect, it } from 'vitest';
import { OrganizerBundleSchema } from '@/api/contract';
import { boardsOf, tableOf } from '@/domain/bundle';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { addPlay, alice, create, fill, get, ok, patch, save, schedule, setStatus } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});

describe('bundle', () => {
  it('đọc không đổi cho cùng rev; mỗi API ghi làm rev tăng', async () => {
    const created = await create(t);
    const saved = await ok(await save(t, created, fill(created.setup)));
    const made = await ok(await schedule(t, saved));
    const id = made.matches[0]!.id;
    const patched = await ok(await patch(t, id, { ord: 2 }));
    const tokened = await ok(
      await call(t.app, 'POST', `/api/matches/${id}/token`, { user: alice, body: {} }),
    );
    const revs = [created, saved, made, patched, tokened].map((b) => b.rev);
    expect(revs).toEqual([...new Set(revs)].sort((a, b) => a - b));
    expect((await get(t, created.id)).rev).toBe(tokened.rev);
    expect((await get(t, created.id)).rev).toBe(tokened.rev);
  });

  it('trả play và đúng schema; bảng tính được từ bundle', async () => {
    const created = await create(t);
    const saved = await ok(await save(t, created, fill(created.setup)));
    const made = await ok(await schedule(t, saved));
    const match = made.matches[0]!;
    const player = made.setup.teams[0]!.players[1]!;
    await addPlay(t, match.id, 'pl1', {
      type: 'td',
      r: player.id,
      passer: 'none',
      side: 'home',
      period: 1,
    });
    await setStatus(t, match.id, 'final');
    const b = OrganizerBundleSchema.parse(await get(t, created.id));
    expect(b.matches[0]!.plays).toHaveLength(1);
    expect(tableOf(b).rows[0]).toMatchObject({ teamId: made.setup.teams[0]!.id, pf: 6 });
    expect(boardsOf(b).find((x) => x.key === 'td')?.rows[0]?.playerId).toBe(player.id);
  });
});
