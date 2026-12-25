/** `/t/:id`: the day of the tournament. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { OrganizerBundle, TournamentAction } from '@/api/contract';
import { pairingConflicts } from '@/domain/bracket';
import { bracketOf, tableOf } from '@/domain/bundle';
import { refConflicts, scheduleOutdated } from '@/domain/schedule';
import { t } from '@/i18n/vi';
import { Champion } from '@/features/shared/Champion';
import { isFinished } from '@/domain/bundle';
import { inDayOrder, matchName } from '@/features/shared/labels';
import { Leaderboards } from '@/features/shared/Leaderboards';
import { MatchCard } from '@/features/shared/MatchCard';
import { StandingsTable } from '@/features/shared/StandingsTable';
import { UpdatedAt } from '@/features/shared/UpdatedAt';
import { useBundle } from '@/features/shared/useBundle';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { Segmented } from '@/ui/Segmented';
import { matchDayApi, type MatchDayApi } from './api';
import { DeleteTournament } from './DeleteTournament';
import { NoBundle, PageShell, StateBanner } from './PageShell';
import { refConflictText } from './refConflictText';
import { ShareView } from './ShareView';
import { TieBreak } from './TieBreak';
import { useAction } from './useAction';

const TABS = ['matches', 'standings', 'players', 'share'] as const;
type Tab = (typeof TABS)[number];

export function TournamentPage({ api = matchDayApi }: { api?: MatchDayApi }) {
  const { id = '' } = useParams();
  return <Day key={id} id={id} api={api} />;
}

function Warnings({ bundle }: { bundle: OrganizerBundle }) {
  const byId = (id: string) => bundle.matches.find((m) => m.id === id)!;
  const overtaken = pairingConflicts(bracketOf(bundle), tableOf(bundle));
  const booked = refConflicts(bundle.matches);
  return (
    <>
      {bundle.state === 'active' && scheduleOutdated(bundle.setup, bundle.matches) && (
        <div role="status" className="flex flex-col items-start rounded-[10px] bg-pick p-3 font-semibold">
          <p>{t.setup.review.outdated}</p>
          <Link
            to={`/t/${bundle.id}/setup/review`}
            className="inline-flex min-h-[46px] items-center underline"
          >
            {t.setup.review.remake}
          </Link>
        </div>
      )}
      {overtaken.map((id) => (
        <p key={id} className="rounded-[10px] bg-pick p-3 text-sm font-semibold">
          {t.day.pairingConflict(matchName(byId(id)))}
        </p>
      ))}
      {booked.map((conflict) => (
        <p
          key={`${conflict.refId}:${conflict.matchIds.join()}`}
          className="rounded-[10px] bg-pick p-3 text-sm font-semibold"
        >
          {refConflictText(bundle, conflict)}
        </p>
      ))}
    </>
  );
}

function Matches({ bundle }: { bundle: OrganizerBundle }) {
  const navigate = useNavigate();
  const ordered = inDayOrder(bundle.matches);
  const rounds = [...new Set(ordered.map((m) => m.round))];
  return rounds.map((round) => (
    <section key={round} className="flex flex-col gap-2">
      <h2 className="font-display text-xl font-bold">{t.day.round(round)}</h2>
      {ordered
        .filter((m) => m.round === round)
        .map((match) => (
          <MatchCard key={match.id} bundle={bundle} match={match} onOpen={(m) => navigate(`/m/${m.id}`)} />
        ))}
    </section>
  ));
}

/**
 * At the foot of the page: putting a tournament away. Deleting one in use is in its settings instead, out
 * of the way of a hurried thumb. A deleted one has only the way back, above.
 */
function Closing({
  bundle,
  busy,
  onAction,
}: {
  bundle: OrganizerBundle;
  busy: boolean;
  onAction: (action: TournamentAction) => void;
}) {
  const [asking, setAsking] = useState(false);
  const archivable = bundle.state === 'active' && isFinished(bundle);
  if (!archivable && bundle.state !== 'archived') return null;
  return (
    <section className="mt-3 flex flex-col gap-2 border-t border-ink/20 pt-3">
      {archivable && (
        <>
          <p className="text-sm">{t.state.archiveHint}</p>
          <Button disabled={busy} onClick={() => setAsking(true)}>
            {t.state.archive}
          </Button>
        </>
      )}
      {bundle.state === 'archived' && (
        <DeleteTournament bundle={bundle} busy={busy} onDelete={() => onAction('delete')} />
      )}
      {asking && (
        <ConfirmSheet
          title={t.state.archive}
          question={t.state.archiveAsk}
          onConfirm={() => {
            setAsking(false);
            onAction('archive');
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

function Day({ id, api }: { id: string; api: MatchDayApi }) {
  const load = useCallback(() => api.get(id), [api, id]);
  const { bundle, error, loadedAt, reload, put } = useBundle<OrganizerBundle>(load);
  const [search, setSearch] = useSearchParams();
  const tab: Tab = TABS.find((name) => name === search.get('tab')) ?? 'matches';
  const action = useAction(() => void reload());
  const navigate = useNavigate();
  // Sent here by a setup screen whose change was refused.
  const refused = (useLocation().state as { readOnly?: boolean } | null)?.readOnly === true;

  /** False once this page has been left. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  if (!bundle) return <NoBundle error={error} notFound={t.day.notFound} retry={() => void reload()} />;

  const scheduled = bundle.matches.length > 0;
  const active = bundle.state === 'active';
  const setState = (next: TournamentAction) =>
    void action.run(async () => {
      const reply = await api.setState(bundle.id, next);
      // A deleted tournament is left behind: it is now under "deleted" on the home page.
      if (next !== 'delete') put(reply);
      else if (here.current) navigate('/');
    });
  return (
    <PageShell back="/" label={t.setup.list}>
      <header>
        <h1 className="break-words font-display text-3xl font-bold text-turf">
          {bundle.setup.name.trim() || t.home.unnamed}
        </h1>
        <p className="text-sm text-ink/70">{bundle.setup.date.split('-').reverse().join('/')}</p>
      </header>
      <UpdatedAt error={error} loadedAt={loadedAt} />
      <StateBanner state={bundle.state}>
        <Button
          className="bg-white"
          disabled={action.busy}
          onClick={() => setState(bundle.state === 'deleted' ? 'restore' : 'unarchive')}
        >
          {bundle.state === 'deleted' ? t.state.restore : t.state.unarchive}
        </Button>
      </StateBanner>
      {/* What says nothing can be changed goes once the tournament is back. */}
      {refused && !active && <ErrorBanner>{t.state.readOnly}</ErrorBanner>}
      <Champion bundle={bundle} />
      <Warnings bundle={bundle} />
      {action.error && !(active && action.error === t.state.readOnly) && (
        <ErrorBanner>{action.error}</ErrorBanner>
      )}
      {active && (
        <TieBreak
          bundle={bundle}
          busy={action.busy}
          onPick={(order) => action.run(async () => put(await api.setPicks(bundle.id, order)))}
        />
      )}
      {/* Smaller text so that four tabs stay on one line. */}
      <div className="text-sm">
        <Segmented
          label={t.day.tabList}
          value={tab}
          options={TABS.map((value) => ({ value, label: t.day.tabs[value] }))}
          onChange={(value) => setSearch({ tab: value }, { replace: true })}
        />
      </div>
      {tab === 'matches' && (scheduled ? <Matches bundle={bundle} /> : <p>{t.day.noSchedule}</p>)}
      {tab === 'standings' && <StandingsTable bundle={bundle} />}
      {tab === 'players' && <Leaderboards bundle={bundle} />}
      {tab === 'share' && <ShareView bundle={bundle} />}
      {active && (
        <details className="rounded-[10px] border border-ink/20 px-3">
          <summary className="flex min-h-[46px] cursor-pointer items-center font-semibold">
            {t.day.setup}
          </summary>
          <ul className="grid grid-cols-2 gap-2 pb-3">
            {(Object.keys(t.setup.steps) as (keyof typeof t.setup.steps)[]).map((step) => (
              <li key={step}>
                <Link
                  to={`/t/${bundle.id}/setup/${step}`}
                  className="flex min-h-[46px] items-center rounded-[10px] bg-soft px-2 text-sm font-semibold"
                >
                  {t.setup.steps[step]}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-col border-t border-ink/20 py-3">
            <DeleteTournament bundle={bundle} busy={action.busy} onDelete={() => setState('delete')} />
          </div>
        </details>
      )}
      <Closing bundle={bundle} busy={action.busy} onAction={setState} />
    </PageShell>
  );
}
