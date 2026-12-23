import type { ApiErrorCode } from '@/api/contract';
import type { MatchStatus } from '@/domain/types';
import { t } from '@/i18n/vi';
import { ErrorBanner } from '@/ui/ErrorBanner';

export interface SyncBadgeProps {
  unsent: number;
  matchUnsent: boolean;
  status: MatchStatus;
  problem: ApiErrorCode | 'unknown' | null;
}

export function SyncBadge({ unsent, matchUnsent, status, problem }: SyncBadgeProps) {
  const sent = unsent === 0 && !matchUnsent;
  let text = t.score.allSent;
  if (!sent) {
    if (status === 'final') text = t.score.keepOpen;
    else text = unsent > 0 ? t.score.unsent(unsent) : t.score.unsentChange;
  }
  // A refusal matters while something is held back; a refused heartbeat withholds nothing. A deleted
  // tournament matters at once: whatever is recorded from now on stays here.
  const gone = problem === 'gone';
  const refused = problem !== null && (!sent || problem === 'tie' || gone);
  return (
    <div className="shrink-0 px-1.5 pt-1">
      {refused ? (
        // One box, not two lines: the player grid below needs the height.
        <ErrorBanner className="leading-tight">
          {gone
            ? t.score.gone
            : `${text.replace(/\.$/, '')}. ${problem === 'tie' ? t.score.problemTie : t.score.problem}`}
        </ErrorBanner>
      ) : (
        <p
          role="status"
          className={`rounded-md px-2 py-0.5 text-center text-sm font-semibold ${
            sent ? 'text-turf' : 'bg-pick text-ink'
          }`}
        >
          {text}
        </p>
      )}
    </div>
  );
}
