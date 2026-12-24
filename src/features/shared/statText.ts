/** What a summary of a match counts, in words. */
import type { Recorded } from '@/domain/bundle';
import { points, tds, type StatLine } from '@/domain/stats';
import type { Play } from '@/domain/types';
import { t } from '@/i18n/vi';

/** Plays that still miss a player's name. */
export const unknownCount = (plays: Play[]): number =>
  plays.filter(
    (p) =>
      ('r' in p && p.r === null && !(p.type === 'xp' && p.points === 0)) ||
      ('d' in p && p.d === null) ||
      ('passer' in p && p.passer === null),
  ).length;

/**
 * The stats this player has any of, in words. What the match did not record in full (catches and runs,
 * or incompletions for the passing numbers) would only be that of TDs, so it is left out.
 */
export function statText(line: StatLine, { carries, incompletes }: Recorded): string {
  const s = t.score.stats;
  return [
    line.passTd > 0 && s.passTd(line.passTd),
    tds(line) > 0 && s.td(tds(line)),
    points(line) > 0 && s.points(points(line)),
    incompletes && line.attempts > 0 && s.passing(line.completions, line.attempts),
    carries && line.catches > 0 && s.catches(line.catches),
    carries && line.runs > 0 && s.runs(line.runs),
    line.pulls > 0 && s.pulls(line.pulls),
    line.ints > 0 && s.ints(line.ints),
    line.sacks > 0 && s.sacks(line.sacks),
    line.pbus > 0 && s.pbus(line.pbus),
  ]
    .filter(Boolean)
    .join(' · ');
}
