import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { BundleSchema, type Bundle, type OrganizerBundle, type SessionUser } from '@/api/contract';
import { people } from '../../db/schema';
import { call, createTestApp } from '../../test/client';
import type { TestApp } from '../../test/client';
import { body, claim, push, pushed, row, td, tokenOf, matchByKey } from '../../score/__tests__/helpers';
import { create, fill, ok, patch, save, schedule } from './helpers';

/** Distinctive values, so finding one in a response cannot be chance. */
const owner: SessionUser = { id: 'owner-secret-id', name: 'Chủ giải', email: 'owner-secret@b.test' };

let t: TestApp;
let org: OrganizerBundle;
let token: string;
beforeEach(async () => {
  t = await createTestApp();
  const made = await create(t, owner);
  const saved = await ok(await save(t, made, fill(made.setup), owner));
  const planned = await ok(await schedule(t, saved, owner));
  token = tokenOf(planned, 'rr1');
  const refs = planned.setup.referees;
  await ok(
    await patch(t, matchByKey(planned, 'rr1').id, { refMainId: refs[0]!.id, refSideId: refs[1]!.id }, owner),
  );
  expect((await claim(t, token, 'writer-secret')).status).toBe(200);
  const scorer = planned.setup.teams[0]!.players[1]!.id;
  await pushed(
    await push(
      t,
      token,
      body({ writerId: 'writer-secret', pushId: 'push-secret', plays: [row('p1', td('home', scorer))] }),
    ),
  );
  await ok(
    await call(t.app, 'POST', `/api/matches/${matchByKey(planned, 'rr2').id}/manual`, {
      user: owner,
      body: { home: 12, away: 6 },
    }),
  );
  org = await ok(await call(t.app, 'GET', `/api/tournaments/${planned.id}`, { user: owner }));
});

const fetchPublic = (ifNoneMatch?: string, slug = org.viewSlug) =>
  call(t.app, 'GET', `/api/public/${slug}`, {
    headers: ifNoneMatch === undefined ? {} : { 'if-none-match': ifNoneMatch },
  });

const CACHE = 'public, max-age=0, s-maxage=3';

describe('publicBundle', () => {
  it('không cần đăng nhập; trả đủ dữ liệu giải với ETag theo rev', async () => {
    const res = await fetchPublic();
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"v2-${org.rev}"`);
    expect(res.headers.get('cache-control')).toBe(CACHE);
    expect(res.headers.get('set-cookie')).toBeNull();
    const shown = (await res.json()) as Bundle;
    expect(BundleSchema.parse(shown)).toEqual(shown);
    const { viewSlug: _viewSlug, tokens: _tokens, held: _held, state: _state, ...rest } = org;
    expect(shown).toEqual({
      ...rest,
      setup: {
        ...rest.setup,
        teams: rest.setup.teams.map((team) => ({
          ...team,
          players: team.players.map((p) => ({ ...p, personId: null })),
        })),
      },
    });
  });

  it('không lộ email, id chủ giải, link tài biên, writerId hay personId', async () => {
    const text = await (await fetchPublic()).text();
    const personIds = (await t.db.select({ id: people.id }).from(people)).map((p) => p.id);
    expect(personIds).toHaveLength(20);
    const secrets = [
      owner.email,
      owner.id,
      org.viewSlug,
      ...Object.values(org.tokens),
      ...personIds,
      'writer-secret',
      'push-secret',
      'viewSlug',
      'tokens',
      'scorerToken',
      'writerId',
      '"held"',
      'ownerId',
      'lastPushId',
    ];
    for (const secret of secrets) expect(text).not.toContain(secret);
    expect(text.match(/"personId":(?!null)/)).toBeNull();
  });

  it('a body cached before the flags changed shape is sent again', async () => {
    const res = await fetchPublic(`"${org.rev}"`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as Bundle).setup.stats).toHaveProperty('incomplete');
    expect((await fetchPublic(res.headers.get('etag')!)).status).toBe(304);
  });

  it('slug sai: 404 và không được cache', async () => {
    for (const slug of ['nope', '%00']) {
      for (const tag of [undefined, '*']) {
        const res = await fetchPublic(tag, slug);
        expect(res.status).toBe(404);
        expect(res.headers.get('cache-control')).toBe('no-store');
        expect(res.headers.get('etag')).toBeNull();
      }
    }
  });

  it('If-None-Match trùng: 304 thân rỗng, giữ ETag và Cache-Control', async () => {
    const etag = `"v2-${org.rev}"`;
    for (const tag of [etag, `W/${etag}`, `"0", W/${etag}`, `"0",${etag}`, '*']) {
      const res = await fetchPublic(tag);
      expect([tag, res.status]).toEqual([tag, 304]);
      expect(await res.text()).toBe('');
      expect(res.headers.get('etag')).toBe(etag);
      expect(res.headers.get('cache-control')).toBe(CACHE);
    }
    for (const tag of [`"${org.rev - 1}"`, String(org.rev), '']) {
      expect([tag, (await fetchPublic(tag)).status]).toEqual([tag, 200]);
    }
  });

  it('304 chỉ đọc hàng tournaments', async () => {
    for (const table of ['teams', 'roster', 'referees', 'matches', 'plays']) {
      await t.db.execute(sql.raw(`alter table ${table} rename to ${table}_gone`));
    }
    expect((await fetchPublic(`"v2-${org.rev}"`)).status).toBe(304);
  });

  it('sau một push có play: ETag cũ nhận 200 với play mới', async () => {
    const etag = (await fetchPublic()).headers.get('etag')!;
    await pushed(await push(t, token, body({ writerId: 'writer-secret', plays: [row('p2', td(), 2)] })));
    const res = await fetchPublic(etag);
    expect(res.status).toBe(200);
    expect(res.headers.get('etag')).toBe(`"v2-${org.rev + 1}"`);
    const shown = (await res.json()) as Bundle;
    expect(shown.rev).toBe(org.rev + 1);
    expect(shown.matches.find((m) => m.key === 'rr1')!.plays.map((p) => p.id)).toEqual(['p1', 'p2']);
  });
});
