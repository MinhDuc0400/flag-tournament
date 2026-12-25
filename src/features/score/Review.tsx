/** The summary the main referee reads before confirming; read only once it can no longer change. */
import { useRef, useState } from 'react';
import {
  activePlays,
  canConfirm,
  currentPeriod,
  nextPeriodSide,
  scoreByPeriod,
  scoreOf,
} from '@/domain/play';
import { matchStats } from '@/domain/stats';
import type { LiveState, Stage } from '@/domain/types';
import { t } from '@/i18n/vi';
import type { LocalPlay } from '@/score/db';
import { editPlay, insertPlay, record, removePlay, setStatus } from '@/score/matchStore';
import { Button } from '@/ui/Button';
import { ErrorBanner } from '@/ui/ErrorBanner';
import { Sheet } from '@/ui/Sheet';
import { useTapGuard } from '@/ui/useTapGuard';
import { periodName, SIDES, type Teams } from './labels';
import { PlayLog } from './PlayLog';
import { statText, unknownCount } from '@/features/shared/statText';

export interface ReviewProps {
  token: string;
  stage: Stage;
  teams: Teams;
  live: LiveState;
  rows: LocalPlay[];
  confirmed?: boolean;
  readOnly?: boolean;
}

export function Review({ token, stage, teams, live, rows, confirmed, readOnly }: ReviewProps) {
  const plays = activePlays(rows);
  const [logOpen, setLogOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const actions = useRef<HTMLDivElement>(null);
  const guard = useTapGuard('review', actions);

  const score = scoreOf(plays);
  const byPeriod = scoreByPeriod(plays);
  const stats = matchStats(plays);
  const unknown = unknownCount(plays);
  const confirmable = canConfirm(stage, plays);
  // Someone can be in the numbers with nothing to show: an intercepted QB without incompletions.
  const held = { carries: live.stats.offense, incompletes: live.stats.incomplete };
  const lines = SIDES.map((side) => ({
    side,
    players: teams[side].players.flatMap((player) => {
      const line = stats.get(player.id);
      const text = line ? statText(line, held) : '';
      return text ? [{ ...player, text }] : [];
    }),
  })).filter(({ players }) => players.length > 0);

  const save = async (run: () => Promise<void>) => {
    setBusy(true);
    try {
      await run();
      setFailed(false);
    } catch (err) {
      console.error('could not save', err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  const overtime = () =>
    save(async () => {
      const period = currentPeriod(plays);
      await setStatus(token, 'live');
      await record(
        token,
        { type: 'period', side: nextPeriodSide(period + 1, live.first), period },
        Date.now(),
      );
    });

  const log = (
    <PlayLog
      plays={rows}
      flags={live.stats}
      teams={teams}
      periods={live.clock.periods}
      readOnly={readOnly}
      live={live}
      onEdit={(id, play) => editPlay(token, id, play)}
      onRemove={(id) => removePlay(token, id)}
      onInsert={(afterId, play) => insertPlay(token, afterId, play)}
    />
  );

  return (
    <main className="flex flex-col gap-3 p-2 pb-6">
      <h1 className="font-display text-3xl font-bold">
        {t.score.summary}
        {confirmed && <span className="ml-2 text-xl text-turf">{t.score.confirmed}</span>}
      </h1>
      <div className="grid grid-cols-2 gap-1.5">
        {SIDES.map((side) => (
          <div
            key={side}
            aria-label={t.score.scoreLabel(teams[side].name, score[side])}
            role="group"
            style={{ backgroundColor: teams[side].color }}
            className="min-w-0 rounded-[10px] px-2 py-2 text-center text-white"
          >
            <p className="truncate font-semibold">{teams[side].name}</p>
            <p className="font-display text-6xl font-bold leading-none">{score[side]}</p>
          </div>
        ))}
      </div>

      {byPeriod.length > 0 && (
        <table aria-label={t.score.byPeriod} className="w-full table-fixed text-center">
          <thead>
            <tr className="text-sm">
              <th className="w-1/3 text-left">{t.score.periodColumn}</th>
              {SIDES.map((side) => (
                <th key={side} className="truncate">
                  {teams[side].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byPeriod.map((points, i) => (
              <tr key={i} className="border-t border-ink/15">
                <th className="py-1 text-left font-semibold">{periodName(i + 1, live.clock.periods)}</th>
                <td className="font-display text-xl font-bold">{points.home}</td>
                <td className="font-display text-xl font-bold">{points.away}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {unknown > 0 && (
        <p className="rounded-[10px] bg-pick p-2 text-center font-semibold">
          {t.score.unknownCount(unknown)}
        </p>
      )}

      {!readOnly && (
        <div ref={actions} className="flex flex-col gap-2">
          {failed && <ErrorBanner>{t.score.writeError}</ErrorBanner>}
          {confirmable ? (
            <Button
              size="lg"
              variant="primary"
              disabled={busy}
              onClick={guard(() => void save(() => setStatus(token, 'final')))}
            >
              {t.score.confirmResult}
            </Button>
          ) : (
            <Button size="lg" variant="primary" disabled={busy} onClick={guard(() => void overtime())}>
              {t.score.playOvertime}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={busy} onClick={guard(() => void save(() => setStatus(token, 'live')))}>
              {t.score.resume}
            </Button>
            <Button onClick={() => setLogOpen(true)}>{t.score.playList}</Button>
          </div>
        </div>
      )}

      <section>
        <h2 className="font-display text-2xl font-bold">{t.score.playerStats}</h2>
        {lines.length === 0 && <p>{t.score.noStats}</p>}
        {lines.map(({ side, players }) => (
          <div key={side} className="mt-2">
            <h3 className="truncate font-semibold" style={{ color: teams[side].color }}>
              {teams[side].name}
            </h3>
            <ul>
              {players.map((player) => (
                <li key={player.id} className="border-t border-ink/15 py-1">
                  <p className="truncate font-semibold">
                    #{player.jersey} {player.name}
                  </p>
                  <p className="text-sm">{player.text}</p>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {readOnly && (
        <section>
          <h2 className="mb-1 font-display text-2xl font-bold">{t.score.playList}</h2>
          {log}
        </section>
      )}
      {logOpen && !readOnly && (
        <Sheet open title={t.score.playList} onClose={() => setLogOpen(false)}>
          {log}
        </Sheet>
      )}
    </main>
  );
}
