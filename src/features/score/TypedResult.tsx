/**
 * What the scorer sees once the organizer has typed the result: that score, not the one from the plays.
 * View only until the organizer clears it.
 */
import { useState } from 'react';
import { activePlays } from '@/domain/play';
import { t } from '@/i18n/vi';
import type { LocalMatch, LocalPlay } from '@/score/db';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { SIDES, type Teams } from './labels';
import { PlayLog } from './PlayLog';
import { ScoreTiles } from './ScoreTiles';

export interface TypedResultProps {
  match: LocalMatch;
  teams: Teams | null;
  plays: LocalPlay[];
  /** The last check found the tournament deleted. */
  deleted: boolean;
  /** Asks the server again. It also asks for the right to write, so only a tap does it. */
  onCheck: () => Promise<unknown>;
}

export function TypedResult({ match, teams, plays, deleted, onCheck }: TypedResultProps) {
  const [busy, setBusy] = useState(false);
  // Null when the match closed and the score could not be fetched.
  const { manual, live, ctx } = match;

  const check = async () => {
    setBusy(true);
    try {
      await onCheck();
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex flex-col gap-3 p-2 pb-6">
      <div>
        <h1 className="font-display text-3xl font-bold">
          {manual ? t.score.typedTitle : t.score.closedTitle}
        </h1>
        <p className="font-semibold">{ctx.label}</p>
      </div>
      {teams &&
        (manual ? (
          <ScoreTiles teams={teams} score={manual} />
        ) : (
          <ul className="text-xl font-bold">
            {SIDES.map((side) => (
              <li key={side} className="break-words">
                {teams[side].name}
              </li>
            ))}
          </ul>
        ))}
      <p>{manual ? t.score.typedNote : t.score.closedNote}</p>
      {deleted && <ErrorBanner>{t.score.goneNew}</ErrorBanner>}
      <Button size="lg" variant="primary" disabled={busy} onClick={() => void check()}>
        {t.score.checkAgain}
      </Button>
      {manual && <p className="text-sm">{t.score.checkHint}</p>}
      {teams && live && activePlays(plays).length > 0 && (
        <section aria-label={t.score.playList}>
          <h2 className="mb-1 font-display text-2xl font-bold">{t.score.playList}</h2>
          <PlayLog readOnly plays={plays} flags={live.stats} teams={teams} periods={live.clock.periods} />
        </section>
      )}
    </main>
  );
}
