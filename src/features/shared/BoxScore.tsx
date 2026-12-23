/** One match in numbers: score by period, what each team did, then each player. */
import { effectiveClock, recordsOffense, type Bundle, type MatchView } from '@/domain/bundle';
import { activePlays, other, scoreByPeriod } from '@/domain/play';
import { emptyLine, matchStats } from '@/domain/stats';
import type { ID, Play, Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { periodName } from '@/features/score/labels';
import { sideName, SIDES, teamColor } from './labels';
import { statText, unknownCount } from './statText';

const asTeam = (side: Side): ID => `team:${side}`;

/** The play with each player replaced by their team, so unknown players count for it too. */
function byTeam(play: Play): Play {
  const offense = asTeam(play.side);
  const defense = asTeam(other(play.side));
  const copy = { ...play };
  // An extra point's `side` is the kicking team, so its scorer is on it like a receiver is.
  if ('r' in copy && copy.type !== 'qb') copy.r = offense;
  if ('d' in copy && copy.d !== 'out' && copy.d !== 'none') copy.d = defense;
  if ('passer' in copy && copy.passer !== 'none') copy.passer = offense;
  return copy;
}

export function BoxScore({ bundle, match }: { bundle: Bundle; match: MatchView }) {
  const plays = activePlays(match.plays);
  const { periods } = effectiveClock(bundle, match);
  const offense = recordsOffense(bundle, match);
  const byPeriod = scoreByPeriod(plays);
  const stats = matchStats(plays);
  const totals = matchStats(plays.map(byTeam));
  const unknown = unknownCount(plays);
  const players = (side: Side) => {
    const id = side === 'home' ? match.homeId : match.awayId;
    const roster = bundle.setup.teams.find((team) => team.id === id)?.players ?? [];
    // Someone can be in the numbers with nothing to show: an intercepted QB while offense is off.
    return roster.flatMap((player) => {
      const line = stats.get(player.id);
      const text = line ? statText(line, offense) : '';
      return text ? [{ ...player, text }] : [];
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {match.manual ? (
        <p className="rounded-[10px] bg-pick p-2 text-center font-semibold">{t.box.manual}</p>
      ) : (
        byPeriod.length > 0 && (
          <table aria-label={t.score.byPeriod} className="w-full table-fixed text-center">
            <thead>
              <tr className="text-sm">
                <th className="w-1/3 text-left">{t.score.periodColumn}</th>
                {SIDES.map((side) => (
                  <th key={side} className="break-words">
                    {sideName(bundle, match, side)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {byPeriod.map((points, i) => (
                <tr key={i} className="border-t border-ink/15">
                  <th className="py-1 text-left font-semibold">{periodName(i + 1, periods)}</th>
                  <td className="font-display text-xl font-bold">{points.home}</td>
                  <td className="font-display text-xl font-bold">{points.away}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )
      )}
      {unknown > 0 && <p className="text-sm font-semibold">{t.score.unknownCount(unknown)}</p>}
      {stats.size === 0 && totals.size === 0 ? (
        <p>{t.score.noStats}</p>
      ) : (
        <>
          <section aria-label={t.box.totals}>
            <h3 className="font-display text-xl font-bold">{t.box.totals}</h3>
            {SIDES.map((side) => (
              <div key={side} className="border-t border-ink/15 py-1">
                <p className="break-words font-semibold">{sideName(bundle, match, side)}</p>
                <p className="text-sm">{statText(totals.get(asTeam(side)) ?? emptyLine(), offense)}</p>
              </div>
            ))}
          </section>
          <section>
            <h3 className="font-display text-xl font-bold">{t.score.playerStats}</h3>
            {SIDES.map((side) => {
              const list = players(side);
              if (list.length === 0) return null;
              const id = side === 'home' ? match.homeId : match.awayId;
              return (
                <div key={side} className="mt-1">
                  <h4 className="break-words font-semibold" style={{ color: teamColor(bundle, id) }}>
                    {sideName(bundle, match, side)}
                  </h4>
                  <ul>
                    {list.map((player) => (
                      <li key={player.id} className="border-t border-ink/15 py-1">
                        <p className="break-words font-semibold">
                          #{player.jersey} {player.name}
                        </p>
                        <p className="text-sm">{player.text}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </section>
        </>
      )}
    </div>
  );
}
