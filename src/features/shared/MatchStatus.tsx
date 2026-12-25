/** A match's status, coloured by how much it needs a look. */
import type { MatchView } from '@/domain/bundle';
import { statusLabel } from './labels';

export function MatchStatus({ match }: { match: MatchView }) {
  const tone =
    match.status === 'live'
      ? 'rounded-md bg-turf px-2 font-bold text-white'
      : match.status === 'review'
        ? 'rounded-md bg-pick px-2 font-bold text-ink'
        : 'font-semibold';
  return <span className={tone}>{statusLabel(match)}</span>;
}
