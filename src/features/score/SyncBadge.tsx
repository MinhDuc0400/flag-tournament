import type { ApiErrorCode } from '@/api/contract';
import type { MatchStatus } from '@/domain/types';
import { t } from '@/i18n/vi';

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
  // A refusal matters while something is held back; a refused heartbeat withholds nothing.
  const refused = problem !== null && (!sent || problem === 'tie');
  return (
    <div className="shrink-0 px-1.5 pt-1">
      {refused ? (
        // One box, not two lines: the player grid below needs the height.
        <p
          role="alert"
          className="rounded-md bg-[#b22a12] px-2 py-0.5 text-sm font-semibold leading-tight text-white"
        >
          {text.replace(/\.$/, '')}. {problem === 'tie' ? t.score.problemTie : t.score.problem}
        </p>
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
