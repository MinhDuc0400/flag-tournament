import { sql } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../../test/testDb';
import { createNeonDb, createNeonPool, rowsOf } from '../client';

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

  it('survives an idle connection being closed, without logging the connection', () => {
    const url = 'postgres://u:s3cret@localhost/db';
    const pool = createNeonPool(url);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    // pg hangs the client, connection settings and all, on the error it emits.
    const err = Object.assign(new Error('Connection terminated unexpectedly'), {
      client: { connectionString: url },
    });
    expect(() => pool.emit('error', err)).not.toThrow();
    const logged = log.mock.calls.flat().map(String).join('\n');
    expect(logged).toContain('Connection terminated unexpectedly');
    expect(logged).not.toContain('s3cret');
    expect(logged).not.toContain('postgres://');
    expect(log.mock.calls.flat()).not.toContain(err);
    log.mockRestore();
    void pool.end().catch(() => undefined);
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
