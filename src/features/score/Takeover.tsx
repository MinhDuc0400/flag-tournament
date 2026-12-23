/** Another device is scoring this match: what the server last got from it, and how to take over. */
import { useEffect, useState } from 'react';
import { ApiError, type ScoreApi } from '@/api/client';
import type { ScorePeek } from '@/api/contract';
import { activePlays } from '@/domain/play';
import { t } from '@/i18n/vi';
import type { Orphan } from '@/score/db';
import { browserWriterId, type OpenResult } from '@/score/matchStore';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { playText, teamsOf, type Teams } from './labels';

/** Plays this device recorded and can no longer send, to be read out to whoever scores now. */
export function UnsentList({
  plays,
  teams,
  periods,
}: {
  plays: Orphan[];
  teams: Teams | null;
  periods?: number;
}) {
  if (plays.length === 0 || !teams) return null;
  return (
    <section className="rounded-[10px] bg-pick p-2">
      <h2 className="font-semibold">{t.score.notSent}</h2>
      <ul className="mt-1 list-disc pl-5">
        {plays.map((play, i) => (
          <li key={play.key ?? `${play.id}-${i}`}>
            {playText(play.data, teams, periods)}
            {play.deleted && ` ${t.score.removed}`}
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface TakeoverProps {
  token: string;
  api: ScoreApi;
  unsent: Orphan[];
  /** The match was taken only when this resolves to `write`. */
  onTake: () => Promise<OpenResult | 'error'>;
}

export function Takeover({ token, api, unsent, onTake }: TakeoverProps) {
  const [peek, setPeek] = useState<ScorePeek | 'failed' | 'gone' | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<OpenResult | 'error' | null>(null);

  useEffect(() => {
    let current = true;
    api.peek(token, browserWriterId()).then(
      (found) => current && setPeek(found),
      (err: unknown) => {
        console.warn('could not look at the match', err);
        if (current) setPeek(err instanceof ApiError && err.status === 410 ? 'gone' : 'failed');
      },
    );
    return () => {
      current = false;
    };
  }, [api, token]);

  const seen = typeof peek === 'object' ? peek : null;
  const teams = seen ? teamsOf(seen.ctx) : null;
  const last = seen ? activePlays(seen.plays).at(-1) : undefined;
  const periods = seen?.live?.clock.periods;

  const take = async () => {
    setAsking(false);
    setBusy(true);
    const result = await onTake();
    setRefused(result === 'write' ? null : result);
    setBusy(false);
  };

  // Deleted: say that, not that the network is at fault. What was seen last is the newer word.
  const gone = refused === 'gone' || (refused === null && peek === 'gone');

  return (
    <main className="flex flex-col gap-3 p-3">
      <h1 className="font-display text-3xl font-bold">{t.score.taken}</h1>
      {seen && (
        <section className="rounded-[10px] bg-soft p-2">
          <p className="font-semibold">
            {seen.ctx.home?.name} – {seen.ctx.away?.name} · {seen.ctx.label}
          </p>
          <h2 className="mt-2 text-sm font-semibold">{t.score.lastReceived}</h2>
          <p className="text-lg font-semibold">
            {last && teams ? playText(last, teams, periods) : t.score.noPlayYet}
          </p>
          {seen.lastPushAt && (
            <p className="text-sm">
              {t.score.receivedAt(
                new Date(seen.lastPushAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
              )}
            </p>
          )}
        </section>
      )}
      {peek === 'failed' && <p>{t.score.peekFailed}</p>}
      <UnsentList plays={unsent} teams={teams} periods={periods} />
      {gone && <ErrorBanner>{t.score.goneNew}</ErrorBanner>}
      {refused && !gone && <ErrorBanner>{t.score.takeOverFailed}</ErrorBanner>}
      <Button size="lg" variant="dark" disabled={busy} onClick={() => setAsking(true)}>
        {t.score.takeOver}
      </Button>
      {asking && (
        <ConfirmSheet
          title={t.score.takeOver}
          question={t.score.takeOverAsk}
          onConfirm={() => void take()}
          onClose={() => setAsking(false)}
        />
      )}
    </main>
  );
}
