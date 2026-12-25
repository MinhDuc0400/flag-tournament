/** `/v/:slug/p/:playerId`: one player's numbers over the confirmed matches. */
import { Link, useParams } from 'react-router-dom';
import type { Bundle } from '@/api/contract';
import { playerRecord, type PlayerRecord } from '@/domain/bundle';
import { playerTitle } from '@/domain/player';
import { mvpScore, points, tds } from '@/domain/stats';
import type { ID } from '@/domain/types';
import { matchName, shownScore, sideName, teamColor, teamName } from '@/features/shared/labels';
import { comma } from '@/features/shared/Leaderboards';
import { statText } from '@/features/shared/statText';
import { t } from '@/i18n/vi';
import { BackButton } from './BackButton';
import { useViewerBundle } from './ViewerLayout';

/** Each number the tournament records, by name. */
function numbers(bundle: Bundle, { total, offense, matches }: PlayerRecord) {
  const flags = bundle.setup.stats;
  const { completions, attempts, catches, runs } = offense;
  // A single match may record more than the tournament does.
  const carries = flags.offense || matches.some((m) => m.recorded.carries);
  const list: ([string, string | number, string?] | false)[] = [
    [t.boards.names.passTd, total.passTd],
    [t.boards.names.td, tds(total), t.boards.tdKinds(total.catchTd, total.runTd, total.defTd)],
    [t.boards.names.points, points(total)],
    [t.view.xpSafety, total.xpPoints + total.safetyPoints],
    flags.pull && [t.boards.names.pull, total.pulls],
    flags.int && [t.boards.names.int, total.ints],
    flags.sack && [t.boards.names.sack, total.sacks],
    carries && [t.view.catches, catches],
    carries && [t.view.runs, runs],
    // Attempts are only counted in matches that record incompletions.
    attempts > 0 && [
      t.view.completion,
      t.view.rate(Math.round((completions / attempts) * 100), completions, attempts),
    ],
    flags.pbu && [t.view.pbus, total.pbus],
    [t.view.mvpScore, comma(String(mvpScore(total, bundle.setup.mvp)))],
  ];
  return list.filter((item) => item !== false);
}

function Matches({ bundle, record }: { bundle: Bundle; record: PlayerRecord }) {
  const { slug = '' } = useParams();
  if (record.matches.length === 0) return <p>{t.view.noMatch}</p>;
  return (
    <ul>
      {record.matches.map(({ match, line, incomplete, recorded }) => {
        const score = shownScore(match)!;
        const side = match.homeId === record.teamId ? 'away' : 'home';
        const own = side === 'away' ? 'home' : 'away';
        return (
          <li key={match.id} className="border-t border-ink/15">
            <Link to={`/v/${slug}/m/${match.id}`} className="block min-h-[46px] py-1">
              <span className="block break-words font-semibold">
                {matchName(match)} · {sideName(bundle, match, side)} · {score[own]}–{score[side]}
              </span>
              <span className="block text-sm">{statText(line, recorded) || t.view.nothing}</span>
              {incomplete && (
                <span className="block text-sm font-semibold text-caution">{t.view.incomplete}</span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Player({ bundle, id }: { bundle: Bundle; id: ID }) {
  const record = playerRecord(bundle, id);
  if (!record) return <p className="text-lg font-semibold">{t.view.noPlayer}</p>;
  const { player } = record;
  const missing = record.matches.filter((m) => m.incomplete).map((m) => matchName(m.match));
  return (
    <>
      <header>
        <h1 className="break-words font-display text-3xl font-bold">{playerTitle(player)}</h1>
        <p className="break-words font-semibold" style={{ color: teamColor(bundle, record.teamId) }}>
          {teamName(bundle, record.teamId)}
          {player.isQb && ` · ${t.view.qb}`}
        </p>
      </header>
      <p className="text-sm text-ink/70">{t.view.confirmedOnly}</p>
      {missing.length > 0 && (
        <p className="text-sm font-semibold text-caution">{t.boards.missing(missing.join(', '))}</p>
      )}
      <section aria-label={t.view.numbers}>
        <dl className="grid grid-cols-2 gap-2">
          {numbers(bundle, record).map(([label, value, detail]) => (
            <div key={label} className="flex flex-col rounded-[10px] bg-soft p-2">
              <dt className="text-sm font-semibold">{label}</dt>
              <dd className="font-display text-3xl font-bold">{value}</dd>
              {detail && <dd className="text-sm text-ink/70">{detail}</dd>}
            </div>
          ))}
        </dl>
      </section>
      <section aria-label={t.view.perMatch}>
        <h2 className="font-display text-xl font-bold">{t.view.perMatch}</h2>
        <Matches bundle={bundle} record={record} />
      </section>
    </>
  );
}

export function PlayerPage() {
  const bundle = useViewerBundle();
  const { playerId = '' } = useParams();
  return (
    <>
      <BackButton />
      <Player bundle={bundle} id={playerId} />
    </>
  );
}
