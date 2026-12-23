import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/testDb';
import { createNeonDb, rowsOf } from '../client';

describe('server db', () => {
  it('migrations create the auth and tournament tables on PGlite', async () => {
    const db = await createTestDb();
    const res = await db.execute(
      sql`select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const names = rowsOf<{ table_name: string }>(res).map((r) => r.table_name);
    expect(names.sort()).toEqual([
      'account',
      'matches',
      'people',
      'plays',
      'referees',
      'roster',
      'session',
      'teams',
      'tournaments',
      'user',
      'verification',
    ]);
  });

  it('the Neon client supports transactions', () => {
    const neonDb = createNeonDb('postgres://u:p@localhost/db') as unknown as {
      session: { constructor: { name: string } };
      $client: { end: () => Promise<void> };
    };
    // neon-serverless session (neon-http throws on transaction())
    expect(neonDb.session.constructor.name).toBe('NeonSession');
    void neonDb.$client.end().catch(() => undefined);
  });
});
