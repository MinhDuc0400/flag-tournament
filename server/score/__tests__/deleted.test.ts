/** The scorer link of a tournament that is deleted or archived. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { OrganizerBundle, TournamentAction } from '@/api/contract';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { alice, get, ok, scheduled } from '../../tournaments/__tests__/helpers';
import { body, claim, matchByKey, peek, push, pushed, refused, row, tokenOf } from './helpers';

let t: TestApp;
let b: OrganizerBundle;
let token: string;
beforeEach(async () => {
  t = await createTestApp();
  b = await scheduled(t);
  token = tokenOf(b, 'rr1');
  expect((await claim(t, token, 'A')).status).toBe(200);
});

const act = async (action: TournamentAction) =>
  ok(await call(t.app, 'POST', `/api/tournaments/${b.id}/state`, { user: alice, body: { action } }));

describe('giải đã xóa', () => {
  it('mọi lời gọi của tài biên nhận 410, không ghi gì; khôi phục thì chạy lại', async () => {
    const first = body({ plays: [row('p1')] });
    await pushed(await push(t, token, first));
    const deleted = await act('delete');

    await refused(await peek(t, token), 410, 'gone');
    await refused(await peek(t, token, 'A'), 410, 'gone');
    await refused(await claim(t, token, 'A'), 410, 'gone');
    await refused(await claim(t, token, 'B', true), 410, 'gone');
    await refused(await push(t, token, body({ plays: [row('p2')] })), 410, 'gone');
    await refused(await push(t, token, first), 410, 'gone');
    await refused(await push(t, token, body({ writerId: 'B' })), 410, 'gone');
    const junk = await call(t.app, 'POST', `/api/score/${token}/push`, { body: {} });
    await refused(junk, 410, 'gone');
    expect(await get(t, b.id)).toEqual(deleted);

    await refused(await peek(t, 'no-such-token'), 404, 'not-found');
    await refused(await claim(t, 'no-such-token', 'A'), 404, 'not-found');
    await refused(await push(t, 'no-such-token', body()), 404, 'not-found');

    await act('restore');
    await pushed(await push(t, token, first));
    await pushed(await push(t, token, body({ plays: [row('p2')] })));
    expect(matchByKey(await get(t, b.id), 'rr1').plays).toHaveLength(2);
  });
});

describe('giải đã lưu trữ', () => {
  it('trận đã xong hết nên tài biên thấy đã đóng', async () => {
    for (;;) {
      const next = (await get(t, b.id)).matches.find((m) => m.status !== 'final');
      if (!next) break;
      const seeds = b.setup.teams.map((team) => team.id);
      const stronger = seeds.indexOf(next.homeId!) < seeds.indexOf(next.awayId!);
      await ok(
        await call(t.app, 'POST', `/api/matches/${next.id}/manual`, {
          user: alice,
          body: { home: stronger ? 12 : 0, away: stronger ? 0 : 12 },
        }),
      );
    }
    const archived = await act('archive');
    expect((await peek(t, token)).status).toBe(200);
    await refused(await claim(t, token, 'A'), 409, 'closed');
    await refused(await push(t, token, body({ plays: [row('p1')] })), 409, 'closed');
    expect(await get(t, b.id)).toEqual(archived);
  });
});
