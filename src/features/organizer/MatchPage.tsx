/** `/m/:id`: one match, and everything the organizer can do about it. */
import { useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import type { OrganizerBundle } from '@/api/contract';
import { pairingConflicts } from '@/domain/bracket';
import { bracketOf, effectiveClock, effectiveFlags, tableOf, type MatchView } from '@/domain/bundle';
import { t } from '@/i18n/vi';
import { PlayLog } from '@/features/score/PlayLog';
import { BoxScore } from '@/features/shared/BoxScore';
import { matchName, shownScore, sideName, SIDES, statusLabel, teamColor } from '@/features/shared/labels';
import { UpdatedAt } from '@/features/shared/UpdatedAt';
import { useBundle, type UseBundle } from '@/features/shared/useBundle';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { matchDayApi, type MatchDayApi } from './api';
import { EditFinalMatch } from './EditFinalMatch';
import { ManualResult } from './ManualResult';
import { MatchSettings } from './MatchSettings';
import { NoBundle, PageShell, StateBanner } from './PageShell';
import { QrCard } from './QrCard';
import { teamsForLog } from '@/features/shared/teamsForLog';
import { useAction } from './useAction';

export function MatchPage({ api = matchDayApi }: { api?: MatchDayApi }) {
  const { id = '' } = useParams();
  return <Match key={id} id={id} api={api} />;
}

function Match({ id, api }: { id: string; api: MatchDayApi }) {
  const load = useCallback(() => api.getMatch(id), [api, id]);
  const state = useBundle<OrganizerBundle>(load);
  const match = state.bundle?.matches.find((m) => m.id === id);
  // A match that has gone is not shown from the copy held.
  const gone = state.error instanceof ApiError && state.error.status === 404;
  if (!state.bundle || !match || gone) {
    return <NoBundle error={state.error} notFound={t.day.matchNotFound} retry={() => void state.reload()} />;
  }
  return <Loaded {...state} bundle={state.bundle} match={match} api={api} />;
}

function Scoreboard({ bundle, match }: { bundle: OrganizerBundle; match: MatchView }) {
  const score = shownScore(match);
  return (
    <header className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-ink/70">
        {match.startTime} · {matchName(match)}
        {match.stage !== 'rr' && ` · ${t.day.field(match.field)}`} · {statusLabel(match)}
      </p>
      <h1 className="grid grid-cols-2 gap-1.5 font-display text-2xl font-bold">
        {SIDES.map((side) => (
          <span
            key={side}
            style={{ backgroundColor: teamColor(bundle, side === 'home' ? match.homeId : match.awayId) }}
            className="min-w-0 break-words rounded-[10px] px-2 py-1 text-center text-white"
          >
            {sideName(bundle, match, side)}
          </span>
        ))}
      </h1>
      {score && (
        <p role="group" aria-label={t.day.score} className="text-center font-display text-6xl font-bold">
          {score.home}–{score.away}
        </p>
      )}
    </header>
  );
}

function Loaded({
  bundle,
  match,
  api,
  error,
  loadedAt,
  reload,
  put,
}: UseBundle<OrganizerBundle> & { bundle: OrganizerBundle; match: MatchView; api: MatchDayApi }) {
  const [editing, setEditing] = useState(false);
  const action = useAction(() => void reload());
  const change = (request: () => Promise<OrganizerBundle>) => action.run(async () => put(await request()));

  const active = bundle.state === 'active';
  const teams = teamsForLog(bundle, match);
  const overtaken = pairingConflicts(bracketOf(bundle), tableOf(bundle)).includes(match.id);
  const names = { home: sideName(bundle, match, 'home'), away: sideName(bundle, match, 'away') };

  const record = match.status !== 'scheduled' && (
    <section key="record" className="flex flex-col gap-3">
      <BoxScore bundle={bundle} match={match} />
      {teams && (
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-2xl font-bold">{t.day.playList}</h2>
          {active && match.status === 'final' && (
            <Button size="lg" onClick={() => setEditing(true)}>
              {t.edit.start}
            </Button>
          )}
          <PlayLog
            readOnly
            plays={match.plays}
            flags={effectiveFlags(bundle, match)}
            teams={teams}
            periods={effectiveClock(bundle, match).periods}
            live={match.live ?? undefined}
          />
        </div>
      )}
    </section>
  );
  const link = (
    <QrCard
      key="link"
      link={`${location.origin}/g/${bundle.tokens[match.id] ?? ''}`}
      title={t.qr.scorer}
      name={matchName(match)}
      detail={`${names.home} - ${names.away}`}
      busy={action.busy}
      onRenew={() => void change(() => api.newToken(match.id))}
    />
  );
  const settings = (
    <MatchSettings
      key="settings"
      bundle={bundle}
      match={match}
      busy={action.busy}
      onSave={(body) => change(() => api.patchMatch(match.id, body))}
    />
  );
  const manual = (
    <ManualResult
      key={`manual:${JSON.stringify(match.manual)}:${match.homeId}:${match.awayId}`}
      match={match}
      names={names}
      held={bundle.held.includes(match.id)}
      busy={action.busy}
      onSave={(home, away) => void change(() => api.setManual(match.id, home, away))}
      onClear={() => void change(() => api.clearManual(match.id))}
    />
  );
  // What is wanted first: the link before a match, the numbers once it is over.
  const controls = {
    scheduled: [link, settings, manual],
    live: [link, record, manual, settings],
    review: [link, record, manual, settings],
    final: [record, manual, link, settings],
  }[match.status];
  // An archived or deleted tournament is only looked at: no link, no settings, no typed result.
  const order = active ? controls : [record];

  return (
    <PageShell back={`/t/${bundle.id}`} label={t.day.back}>
      <UpdatedAt error={error} loadedAt={loadedAt} />
      <StateBanner state={bundle.state} />
      <Scoreboard bundle={bundle} match={match} />
      {overtaken && (
        <p className="rounded-[10px] bg-pick p-3 text-sm font-semibold">
          {t.day.pairingConflict(matchName(match))}
        </p>
      )}
      {action.error && <ErrorBanner>{action.error}</ErrorBanner>}
      {editing ? (
        <EditFinalMatch
          bundle={bundle}
          matchId={match.id}
          api={api}
          reload={reload}
          onSaved={(next) => {
            put(next);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : (
        order
      )}
    </PageShell>
  );
}
