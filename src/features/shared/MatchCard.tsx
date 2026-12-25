import type { Bundle, MatchView } from '@/domain/bundle';
import type { Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { matchName, shownScore, sideName, SIDES, teamColor, winnerOf } from './labels';
import { MatchStatus } from './MatchStatus';

/** The edge and the ground tell unplayed, live and finished apart. */
const CARD: Record<MatchView['status'], string> = {
  scheduled: 'border border-ink/30 bg-white',
  live: 'border-2 border-turf bg-white',
  review: 'border border-ink/30 bg-white',
  final: 'border border-transparent bg-soft',
};

/** Only a finished match has a winner; in a draw both teams weigh the same. */
function resultOf(match: MatchView, side: Side): 'won' | 'lost' | 'drawn' | undefined {
  if (match.status !== 'final') return undefined;
  const winner = winnerOf(match);
  if (!winner) return 'drawn';
  return winner === side ? 'won' : 'lost';
}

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
      className={`flex w-full min-w-0 flex-col gap-1 rounded-[10px] p-2 text-left ${CARD[match.status]}`}
    >
      <span className="flex w-full flex-wrap justify-between gap-x-2 text-sm text-ink/70">
        <span>
          {match.startTime} · {matchName(match)}
          {field}
        </span>
        <MatchStatus match={match} />
      </span>
      {SIDES.map((side) => {
        const id = side === 'home' ? match.homeId : match.awayId;
        const result = resultOf(match, side);
        return (
          <span
            key={side}
            data-result={result}
            className={`flex w-full items-center gap-2 text-lg ${result === 'lost' ? 'font-medium text-ink/70' : 'font-bold'}`}
          >
            {/* No team yet: an empty dashed stripe, not a colour a team could wear. */}
            <span
              aria-hidden="true"
              className={`h-5 w-2 shrink-0 rounded-sm ${id ? '' : 'border border-dashed border-ink/50'}`}
              style={id ? { backgroundColor: teamColor(bundle, id) } : undefined}
            />
            <span className={`min-w-0 flex-1 break-words ${id ? '' : 'font-medium text-ink/70'}`}>
              {sideName(bundle, match, side)}
            </span>
            {score && <span className="font-display text-2xl">{score[side]}</span>}
          </span>
        );
      })}
    </button>
  );
}
