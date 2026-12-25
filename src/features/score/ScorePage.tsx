/** `/g/:token`: the scorer's link. Picks the screen from what is stored here and what the server says. */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { scoreApi, type ScoreApi } from '@/api/client';
import { t } from '@/i18n/vi';
import { isUnsent } from '@/score/db';
import { openMatch, useMatch, type MatchState, type OpenResult } from '@/score/matchStore';
import { startSync } from '@/score/sync';
import { Button } from '@/ui/Button';
import { InAppNotice } from '@/ui/InAppNotice';
import { useNoIndex } from '@/ui/pageMeta';
import { teamsOf } from './labels';
import { LiveMatch } from './LiveMatch';
import { PreMatch } from './PreMatch';
import { Review } from './Review';
import { RotateHint } from './RotateHint';
import { SyncBadge } from './SyncBadge';
import { Takeover, UnsentList } from './Takeover';
import { TypedResult } from './TypedResult';

export function ScorePage({ api = scoreApi }: { api?: ScoreApi }) {
  const { token = '' } = useParams();
  useNoIndex();
  return <Scorer key={token} token={token} api={api} />;
}

/** Always light: it is read in the sun. `fixed` screens fill the phone and never scroll. */
function Shell({ fixed, children }: { fixed?: boolean; children: ReactNode }) {
  return (
    <div
      style={{ colorScheme: 'light' }}
      className={`mx-auto flex max-w-md flex-col bg-white text-ink ${fixed ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'}`}
    >
      {children}
    </div>
  );
}

function Message({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <main className="flex flex-col gap-3 p-4">
      <p className="text-lg font-semibold">{text}</p>
      {onRetry && (
        <Button size="lg" variant="primary" onClick={onRetry}>
          {t.score.retry}
        </Button>
      )}
      <InAppNotice />
    </main>
  );
}

function Scorer({ token, api }: { token: string; api: ScoreApi }) {
  const state = useMatch(token);
  const [result, setResult] = useState<OpenResult | 'error' | null>(null);

  const open = useCallback(
    async (force: boolean) => {
      let next: OpenResult | 'error';
      try {
        next = await openMatch(token, api, force);
      } catch (err) {
        console.error('could not open the match', err);
        next = 'error';
      }
      setResult(next);
      return next;
    },
    [token, api],
  );

  useEffect(() => {
    void open(false);
  }, [open]);

  const stored = state !== undefined;
  useEffect(() => (stored ? startSync(token, api) : undefined), [stored, token, api]);

  const offlineNew = !stored && result === 'offline-new';
  useEffect(() => {
    if (!offlineNew) return undefined;
    const retry = () => void open(false);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [offlineNew, open]);

  const retry = () => {
    setResult(null);
    void open(false);
  };

  if (state) {
    return <Stored token={token} api={api} state={state} deleted={result === 'gone'} open={open} />;
  }

  return (
    <Shell>
      {result === 'offline-new' ? (
        <Message text={t.score.offlineNew} onRetry={retry} />
      ) : result === 'gone' ? (
        <Message text={t.score.goneNew} onRetry={retry} />
      ) : result === 'not-found' ? (
        <Message text={t.score.notFound} />
      ) : result === 'error' ? (
        <Message text={t.score.openError} onRetry={retry} />
      ) : result === 'taken' ? (
        <Takeover token={token} api={api} unsent={[]} onTake={() => open(true)} />
      ) : (
        <Message text={t.score.loading} />
      )}
    </Shell>
  );
}

function Stored({
  token,
  api,
  state,
  deleted,
  open,
}: {
  token: string;
  api: ScoreApi;
  state: MatchState;
  /** The last look found the tournament deleted, and this device may not write. */
  deleted: boolean;
  open: (force: boolean) => Promise<OpenResult | 'error'>;
}) {
  const { match, plays, orphans, unsent, matchUnsent } = state;
  const { ctx, status, live, mode } = match;
  const teams = teamsOf(ctx);
  // Until a hand-over is settled, what could not be sent is still among the plays.
  const left = match.unsettled ? [...orphans, ...plays.filter(isUnsent)] : orphans;
  const summary = (readOnly: boolean) =>
    teams && live ? (
      <Review
        token={token}
        stage={ctx.stage}
        teams={teams}
        live={live}
        rows={plays}
        confirmed={status === 'final'}
        readOnly={readOnly}
      />
    ) : null;

  if (mode === 'taken' && status !== 'final') {
    return (
      <Shell>
        <Takeover token={token} api={api} unsent={left} onTake={() => open(true)} />
      </Shell>
    );
  }

  if (mode !== 'write') {
    // A final match without its clock was never scored here: its result was typed.
    if (match.manual || (status === 'final' && !live)) {
      return (
        <Shell>
          {left.length > 0 && (
            <div className="p-2">
              <UnsentList plays={left} teams={teams} periods={live?.clock.periods} />
            </div>
          )}
          <TypedResult
            match={match}
            teams={teams}
            plays={plays}
            deleted={deleted}
            onCheck={() => open(false)}
          />
        </Shell>
      );
    }
    return (
      <Shell>
        <div className="flex flex-col gap-2 p-2">
          {status !== 'final' && (
            <>
              <p className="rounded-[10px] bg-pick p-3 font-semibold">
                {deleted ? t.score.goneNew : t.score.closed}
              </p>
              <Button onClick={() => void open(false)}>{t.score.retry}</Button>
            </>
          )}
          <UnsentList plays={left} teams={teams} periods={live?.clock.periods} />
        </div>
        {summary(true)}
      </Shell>
    );
  }

  const badge = (
    <SyncBadge unsent={unsent} matchUnsent={matchUnsent} status={status} problem={match.problem} />
  );

  if (status === 'live' && teams && live) {
    return (
      <Shell fixed>
        {badge}
        <LiveMatch token={token} teams={teams} live={live} rows={plays} orphans={orphans} />
        <RotateHint />
      </Shell>
    );
  }

  return (
    <Shell>
      {badge}
      {orphans.length > 0 && (
        <div className="p-2">
          <UnsentList plays={orphans} teams={teams} periods={live?.clock.periods} />
        </div>
      )}
      {status === 'scheduled' ? <PreMatch token={token} ctx={ctx} /> : summary(status === 'final')}
    </Shell>
  );
}
