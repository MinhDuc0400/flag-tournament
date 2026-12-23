import { beforeEach, describe, expect, it } from 'vitest';
import { OrganizerBundleSchema } from '@/api/contract';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { claim } from '../../score/__tests__/helpers';
import { alice, bob, ok, scheduled } from './helpers';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});

const getMatch = (id: string, user = alice) => call(t.app, 'GET', `/api/matches/${id}`, { user });

describe('GET /api/matches/:id', () => {
  it('returns the bundle of the tournament that has the match', async () => {
    const made = await scheduled(t);
    const found = OrganizerBundleSchema.parse(await ok(await getMatch(made.matches[2]!.id)));
    expect(found).toEqual(made);
  });

  it("hides someone else's match and a missing one, and needs a session", async () => {
    const made = await scheduled(t);
    const id = made.matches[0]!.id;
    expect((await getMatch(id, bob)).status).toBe(404);
    expect((await getMatch('nope')).status).toBe(404);
    expect((await call(t.app, 'GET', `/api/matches/${id}`)).status).toBe(401);
  });

  it('lists the matches a scorer holds, until the link is replaced', async () => {
    const made = await scheduled(t);
    const id = made.matches[0]!.id;
    expect(made.held).toEqual([]);
    expect((await claim(t, made.tokens[id]!, 'A')).status).toBe(200);
    expect((await ok(await getMatch(id))).held).toEqual([id]);
    const renewed = await call(t.app, 'POST', `/api/matches/${id}/token`, { user: alice, body: {} });
    expect((await ok(renewed)).held).toEqual([]);
  });
});
