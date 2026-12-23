/** `/v/:slug/m/:matchId`: the score, the numbers and every play, newest first. */
import { useParams } from 'react-router-dom';
import type { Bundle, MatchView } from '@/api/contract';
import { effectiveClock, effectiveFlags } from '@/domain/bundle';
import { PlayLog } from '@/features/score/PlayLog';
import { BoxScore } from '@/features/shared/BoxScore';
import { matchName, shownScore, sideName, SIDES, statusLabel, teamColor } from '@/features/shared/labels';
import { teamsForLog } from '@/features/shared/teamsForLog';
import { t } from '@/i18n/vi';
import { BackButton } from './BackButton';
import { useViewerBundle } from './ViewerLayout';

function Score({ bundle, match }: { bundle: Bundle; match: MatchView }) {
  const score = shownScore(match);
  const field = match.stage === 'rr' ? '' : ` · ${t.day.field(match.field)}`;
  return (
    <section aria-label={t.day.score} className="flex flex-col gap-1 rounded-[10px] bg-soft p-3">
      <p className="text-sm text-ink/70">
        {match.startTime}
        {field}
      </p>
      {SIDES.map((side) => (
        <p key={side} className="flex items-center gap-2 text-xl font-bold">
          <span
            aria-hidden="true"
            className="h-8 w-2 shrink-0 rounded-sm"
            style={{ backgroundColor: teamColor(bundle, side === 'home' ? match.homeId : match.awayId) }}
          />
          <span className="min-w-0 flex-1 break-words">{sideName(bundle, match, side)}</span>
          {score && <span className="font-display text-5xl">{score[side]}</span>}
        </p>
      ))}
      <p className={match.status === 'live' ? 'font-bold text-[#b22a12]' : 'font-semibold'}>
        {statusLabel(match)}
      </p>
    </section>
  );
}

function Plays({ bundle, match }: { bundle: Bundle; match: MatchView }) {
  const teams = teamsForLog(bundle, match);
  // A typed result with no play has nothing to list.
  if (!teams || (match.manual && match.plays.every((p) => p.deleted))) return null;
  return (
    <section aria-label={t.score.playList} className="flex flex-col gap-1">
      <h2 className="font-display text-xl font-bold">{t.score.playList}</h2>
      <p className="break-words text-sm text-ink/70">{t.view.scoreOrder(teams.home.name, teams.away.name)}</p>
      <PlayLog
        plays={match.plays}
        flags={effectiveFlags(bundle, match)}
        teams={teams}
        periods={effectiveClock(bundle, match).periods}
        readOnly
        newestFirst
      />
    </section>
  );
}

export function ViewerMatch() {
  const bundle = useViewerBundle();
  const { matchId } = useParams();
  const match = bundle.matches.find((m) => m.id === matchId);
  if (!match) {
    return (
      <>
        <BackButton />
        <p className="text-lg font-semibold">{t.day.matchNotFound}</p>
      </>
    );
  }
  return (
    <>
      <BackButton />
      <h1 className="font-display text-3xl font-bold">{matchName(match)}</h1>
      <Score bundle={bundle} match={match} />
      {shownScore(match) && (
        <>
          <BoxScore bundle={bundle} match={match} />
          <Plays bundle={bundle} match={match} />
        </>
      )}
    </>
  );
}
