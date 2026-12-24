/** What the chosen level records; nothing to say about a tournament's own mix of flags. */
import { levelOf } from '@/domain/statLevels';
import type { StatFlags } from '@/domain/types';
import { t } from '@/i18n/vi';

export function LevelHint({ flags }: { flags: StatFlags }) {
  const level = levelOf(flags);
  return level === 'custom' ? null : <p className="text-sm text-ink/70">{t.score.levelHints[level]}</p>;
}
