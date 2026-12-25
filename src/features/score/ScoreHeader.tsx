import { useEffect, useRef, useState } from 'react';
import { formatClock, isOvertime, remaining } from '@/domain/clock';
import type { ClockConfig, ClockState, Side } from '@/domain/types';
import { t } from '@/i18n/vi';
import { beep, primeBeep } from '@/lib/beep';
import { SIDES, type Teams } from './labels';

const REDRAW_MS = 200;

export interface ClockProps {
  clock: ClockConfig;
  state: ClockState;
  breakUntil: number | null;
  period: number;
  onToggle: () => void;
}

/** Redraws from wall-clock time; nothing counts down in state. */
function ClockButton({ clock, state, breakUntil, period, onToggle }: ClockProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), REDRAW_MS);
    return () => clearInterval(timer);
  }, []);
  // `now` can be up to one redraw behind a clock that has just been started.
  const left = remaining(state, Math.max(now, Date.now()), clock);
  const running = state.runningSince !== null;

  const before = useRef({ period, left });
  useEffect(() => {
    if (before.current.period === period && before.current.left > 0 && left === 0) beep();
    before.current = { period, left };
  }, [period, left]);

  const resting = !running && breakUntil !== null && breakUntil > now;
  const timeUp = left === 0;
  const colors = timeUp
    ? 'bg-pick text-ink'
    : running
      ? 'bg-ink text-white'
      : 'bg-white text-ink shadow-[inset_0_0_0_3px_theme(colors.ink)]';
  return (
    <button
      type="button"
      data-time-up={timeUp}
      onClick={() => {
        primeBeep();
        onToggle();
      }}
      className={`flex min-w-0 flex-col items-center justify-center rounded-[10px] px-1 ${colors}`}
    >
      <span className="font-display text-[34px] font-bold leading-none">{formatClock(left)}</span>
      <span className="mt-0.5 text-[13px] font-semibold leading-tight">
        {resting
          ? t.score.breakLeft(formatClock(breakUntil - now))
          : `${t.score.period(period)}${running ? '' : `, ${t.score.paused}`}`}
      </span>
      <span className="sr-only">{running ? t.score.stopClock : t.score.startClock}</span>
    </button>
  );
}

export interface ScoreHeaderProps extends ClockProps {
  teams: Teams;
  score: Record<Side, number>;
  /** Null when possession is not tracked. */
  ball: Side | null;
  onOpenLog: () => void;
}

export function ScoreHeader({ teams, score, ball, onOpenLog, ...clock }: ScoreHeaderProps) {
  const tile = (side: Side) => (
    <button
      type="button"
      onClick={onOpenLog}
      aria-label={[t.score.scoreLabel(teams[side].name, score[side]), ball === side ? t.score.hasBall : '']
        .concat(t.score.openLog)
        .filter(Boolean)
        .join(', ')}
      style={{ backgroundColor: teams[side].color }}
      className={`flex min-w-0 flex-col rounded-[10px] px-2 py-1 text-white ${
        side === 'away' ? 'items-end' : 'items-start'
      }`}
    >
      <span
        className={`w-full truncate text-sm font-semibold leading-tight ${
          side === 'away' ? 'text-right' : 'text-left'
        }`}
      >
        {teams[side].name}
      </span>
      <span className={`flex items-center gap-2 ${side === 'away' ? 'flex-row-reverse' : ''}`}>
        <span className="font-display text-[40px] font-bold leading-none">{score[side]}</span>
        {ball === side && (
          <span aria-hidden="true" className="h-3 w-[18px] -rotate-[20deg] rounded-[50%] bg-pick" />
        )}
      </span>
    </button>
  );
  return (
    <header className="grid h-[76px] shrink-0 grid-cols-[minmax(0,1fr)_112px_minmax(0,1fr)] gap-1 px-1.5 py-1">
      {tile(SIDES[0]!)}
      {isOvertime(clock.clock, clock.period) ? (
        <p className="flex items-center justify-center rounded-[10px] bg-ink text-center font-display text-2xl font-bold leading-tight text-white">
          {t.score.overtime}
        </p>
      ) : (
        <ClockButton {...clock} />
      )}
      {tile(SIDES[1]!)}
    </header>
  );
}
