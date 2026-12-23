import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

async function restricted(code: string): Promise<boolean> {
  const [res] = await new ESLint().lintText(code, { filePath: 'src/domain/probe.ts' });
  return (res?.messages ?? []).some((m) => m.ruleId?.startsWith('no-restricted-'));
}

describe('src/domain boundary', () => {
  it.each([
    'react',
    'react-dom/client',
    'dexie',
    'dexie-react-hooks',
    '@/score/db',
    '@/features/score/ScorePage',
    '../score/db',
    '../../server/env',
    'server/env',
  ])('forbids importing %s', { timeout: 30_000 }, async (source) => {
    expect(await restricted(`import '${source}';\n`)).toBe(true);
  });

  it('forbids DOM globals and allows pure imports', { timeout: 30_000 }, async () => {
    expect(await restricted('export const a = window.innerWidth;\n')).toBe(true);
    expect(await restricted("import './types';\nimport 'zod';\nimport '@/i18n/vi';\n")).toBe(false);
  });
});
