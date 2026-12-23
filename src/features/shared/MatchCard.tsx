import type { Bundle, MatchView } from '@/domain/bundle';
import { t } from '@/i18n/vi';
import { matchName, shownScore, sideName, SIDES, statusLabel, teamColor } from './labels';

export function MatchCard({
  bundle,
  match,
  onOpen,
}: {
  bundle: Bundle;
  match: MatchView;
  onOpen: (match: MatchView) => void;
}) {
  const score = shownScore(match);
  // A round robin label already says its field.
  const field = match.stage === 'rr' ? '' : ` · ${t.day.field(match.field)}`;
  return (
    <button
      type="button"
      onClick={() => onOpen(match)}
      className="flex w-full min-w-0 flex-col gap-1 rounded-[10px] bg-soft p-2 text-left"
    >
      <span className="flex w-full flex-wrap justify-between gap-x-2 text-sm text-ink/70">
        <span>
          {match.startTime} · {matchName(match)}
          {field}
        </span>
        <span className={match.status === 'live' ? 'font-bold text-[#b22a12]' : 'font-semibold'}>
          {statusLabel(match)}
        </span>
      </span>
      {SIDES.map((side) => (
        <span key={side} className="flex w-full items-center gap-2 text-lg font-bold">
          <span
            aria-hidden="true"
            className="h-5 w-2 shrink-0 rounded-sm"
            style={{ backgroundColor: teamColor(bundle, side === 'home' ? match.homeId : match.awayId) }}
          />
          <span className="min-w-0 flex-1 break-words">{sideName(bundle, match, side)}</span>
          {score && <span className="font-display text-2xl">{score[side]}</span>}
        </span>
      ))}
    </button>
  );
}
