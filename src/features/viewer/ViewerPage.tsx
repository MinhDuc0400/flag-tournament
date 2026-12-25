/** The tournament's four tabs. The tab is in the URL, so going back returns to it. */
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Bundle, MatchView } from '@/api/contract';
import { Champion } from '@/features/shared/Champion';
import { teamColor, teamName } from '@/features/shared/labels';
import { Leaderboards } from '@/features/shared/Leaderboards';
import { MatchCard } from '@/features/shared/MatchCard';
import { StandingsTable } from '@/features/shared/StandingsTable';
import { t } from '@/i18n/vi';
import { Segmented } from '@/ui/Segmented';
import { useViewerBundle } from './ViewerLayout';

const TABS = ['matches', 'standings', 'players', 'teams'] as const;
type Tab = (typeof TABS)[number];

interface Opens {
  match: (match: MatchView) => void;
  player: (playerId: string) => void;
}

/** Matches being played first, then the others by round. */
function Schedule({ bundle, open }: { bundle: Bundle; open: Opens }) {
  if (bundle.matches.length === 0) return <p>{t.day.noSchedule}</p>;
  const ordered = [...bundle.matches].sort((a, b) => a.round - b.round || a.ord - b.ord || a.field - b.field);
  const rest = ordered.filter((m) => m.status !== 'live');
  const groups = [
    { title: t.view.playingNow, matches: ordered.filter((m) => m.status === 'live') },
    ...[...new Set(rest.map((m) => m.round))].map((round) => ({
      title: t.day.round(round),
      matches: rest.filter((m) => m.round === round),
    })),
  ];
  return groups
    .filter((group) => group.matches.length > 0)
    .map((group) => (
      <section key={group.title} className="flex flex-col gap-2">
        <h2 className="font-display text-xl font-bold">{group.title}</h2>
        {group.matches.map((match) => (
          <MatchCard key={match.id} bundle={bundle} match={match} onOpen={open.match} />
        ))}
      </section>
    ));
}

function Rosters({ bundle, open }: { bundle: Bundle; open: Opens }) {
  return bundle.setup.teams.map((team) => (
    <section key={team.id} aria-label={teamName(bundle, team.id)}>
      <h2
        className="break-words border-l-4 pl-2 font-display text-2xl font-bold"
        style={{ borderColor: teamColor(bundle, team.id) }}
      >
        {teamName(bundle, team.id)}
      </h2>
      <ul>
        {[...team.players]
          .sort((a, b) => Number(a.jersey) - Number(b.jersey))
          .map((player) => (
            <li key={player.id} className="border-t border-ink/15">
              <button
                type="button"
                onClick={() => open.player(player.id)}
                className="flex min-h-[46px] w-full items-center gap-2 text-left"
              >
                <span className="w-9 shrink-0 font-display text-xl font-bold">{player.jersey}</span>
                <span className="min-w-0 flex-1 break-words font-semibold">{player.name}</span>
                {player.isQb && (
                  <span className="shrink-0 rounded bg-soft px-2 text-sm font-bold">{t.view.qb}</span>
                )}
              </button>
            </li>
          ))}
      </ul>
    </section>
  ));
}

export function ViewerPage() {
  const bundle = useViewerBundle();
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const tab: Tab = TABS.find((name) => name === search.get('tab')) ?? 'matches';
  const open: Opens = {
    match: (match) => navigate(`/v/${slug}/m/${match.id}`),
    player: (id) => navigate(`/v/${slug}/p/${id}`),
  };
  return (
    <>
      <header>
        <h1 className="break-words font-display text-3xl font-bold text-turf">
          {bundle.setup.name.trim() || t.home.unnamed}
        </h1>
        <p className="text-sm text-ink/70">{bundle.setup.date.split('-').reverse().join('/')}</p>
      </header>
      <Champion bundle={bundle} />
      {/* Smaller text so that four tabs stay on one line. */}
      <div className="text-sm">
        <Segmented
          label={t.day.tabList}
          value={tab}
          options={TABS.map((value) => ({ value, label: t.view.tabs[value] }))}
          onChange={(value) => setSearch({ tab: value }, { replace: true })}
        />
      </div>
      {tab === 'matches' && <Schedule bundle={bundle} open={open} />}
      {tab === 'standings' && <StandingsTable bundle={bundle} />}
      {tab === 'players' && (
        <>
          <p className="text-sm font-semibold">{t.view.confirmedOnly}</p>
          <Leaderboards bundle={bundle} onPlayer={open.player} />
        </>
      )}
      {tab === 'teams' && <Rosters bundle={bundle} open={open} />}
    </>
  );
}
