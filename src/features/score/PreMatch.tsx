/** Who attacks first, the quarterbacks, and what the day allows: stats level and clock. */
import { useState } from 'react';
import type { ScoreContext } from '@/api/contract';
import { newPeriod } from '@/domain/clock';
import { isPointsOnly, LEVELS, levelOf } from '@/domain/statLevels';
import type { ClockConfig, Side, StatLevel } from '@/domain/types';
import { t } from '@/i18n/vi';
import { primeBeep } from '@/lib/beep';
import { beginMatch } from '@/score/matchStore';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';
import { InAppNotice } from '@/ui/InAppNotice';
import { Segmented } from '@/ui/Segmented';
import { Sheet } from '@/ui/Sheet';
import { SIDES, teamsOf } from './labels';

function NumberField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  // What is typed may pass through values out of range; only those in range are kept.
  const [text, setText] = useState(String(value));
  return (
    <Field
      label={label}
      inputMode="numeric"
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(/\D/g, '');
        setText(next);
        const number = Number(next);
        if (next !== '' && number >= min && number <= max) onChange(number);
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

function ClockSheet({
  clock,
  onChange,
  onClose,
}: {
  clock: ClockConfig;
  onChange: (clock: ClockConfig) => void;
  onClose: () => void;
}) {
  const set = (change: Partial<ClockConfig>) => onChange({ ...clock, ...change });
  return (
    <Sheet open title={t.score.clockRules} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">{t.score.periods}</span>
          <Segmented
            label={t.score.periods}
            value={clock.periods}
            options={([1, 2, 3, 4] as const).map((n) => ({ value: n, label: String(n) }))}
            onChange={(periods) => set({ periods })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label={t.score.periodMin}
            value={clock.periodMin}
            min={1}
            max={60}
            onChange={(periodMin) => set({ periodMin })}
          />
          <NumberField
            label={t.score.breakMin}
            value={clock.breakMin}
            min={0}
            max={60}
            onChange={(breakMin) => set({ breakMin })}
          />
        </div>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t.score.clockMode}
          <select
            value={clock.mode}
            onChange={(e) => set({ mode: e.target.value as ClockConfig['mode'] })}
            className="min-h-[46px] rounded-[10px] border border-ink/30 bg-white px-2 text-base"
          >
            {(['running', 'stopLate', 'stopEvery'] as const).map((mode) => (
              <option key={mode} value={mode}>
                {t.score.modes[mode]}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 items-end gap-2">
          {clock.mode === 'stopLate' && (
            <NumberField
              label={t.score.lateMin}
              value={clock.lateMin}
              min={0}
              max={60}
              onChange={(lateMin) => set({ lateMin })}
            />
          )}
          <NumberField
            label={t.score.timeouts}
            value={clock.timeouts}
            min={0}
            max={9}
            onChange={(timeouts) => set({ timeouts })}
          />
        </div>
        <Button size="lg" variant="primary" onClick={onClose}>
          {t.score.done}
        </Button>
      </div>
    </Sheet>
  );
}

export function PreMatch({ token, ctx }: { token: string; ctx: ScoreContext }) {
  const teams = teamsOf(ctx);
  const [first, setFirst] = useState<Side | null>(null);
  const [chosenQb, setChosenQb] = useState<Partial<Record<Side, string>>>({});
  const [chosenStats, setStats] = useState<StatLevel | null>(null);
  const [chosenClock, setClockRules] = useState<ClockConfig | null>(null);
  const [clockOpen, setClockOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [starting, setStarting] = useState(false);

  // Until the scorer changes something, what the organizer set, even if it arrives later.
  const flags = chosenStats ? LEVELS[chosenStats] : ctx.defaults.stats;
  const clock = chosenClock ?? ctx.defaults.clock;
  const points = isPointsOnly(flags);
  const qb = (side: Side): string => {
    const players = ctx[side]?.players ?? [];
    const chosen = chosenQb[side];
    if (chosen !== undefined && (chosen === '' || players.some((p) => p.id === chosen))) return chosen;
    return players.find((p) => p.isQb)?.id ?? '';
  };

  const custom = levelOf(ctx.defaults.stats) === 'custom';
  const levels = (['points', 'basic', 'full'] as const).map((level) => ({
    value: level as StatLevel | 'custom',
    label: t.score.levels[level],
  }));
  if (custom) levels.push({ value: 'custom', label: t.score.levels.custom });

  const missing = !teams ? t.score.teamsUnknown : !points && !first ? t.score.pickOffense : null;

  const beginNow = async () => {
    primeBeep();
    setStarting(true);
    try {
      const now = Date.now();
      await beginMatch(
        token,
        {
          first: points ? null : first,
          startQb: { home: qb('home') || null, away: qb('away') || null },
          stats: flags,
          clock,
          clockState: newPeriod(clock),
          breakUntil: null,
        },
        now,
      );
    } catch (err) {
      console.error('could not start the match', err);
      setFailed(true);
      setStarting(false);
    }
  };

  return (
    <main className="flex flex-1 flex-col gap-3 p-2">
      <header>
        <p className="truncate text-sm font-semibold text-ink/70">
          {ctx.tournamentName} · {ctx.label} · {ctx.startTime}
        </p>
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
          {SIDES.map((side) => (
            <span
              key={side}
              style={{ backgroundColor: ctx[side]?.color ?? '#0c1712' }}
              className="min-w-0 flex-1 truncate rounded-[10px] px-2 py-1 text-center text-white"
            >
              {ctx[side]?.name ?? '?'}
            </span>
          ))}
        </h1>
      </header>
      <InAppNotice />

      {teams && !points && (
        <section className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold">{t.score.firstOffense}</h2>
          <div className="grid grid-cols-2 gap-1.5">
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                aria-pressed={first === side}
                onClick={() => setFirst(side)}
                style={
                  first === side
                    ? { backgroundColor: teams[side].color, color: '#fff' }
                    : { boxShadow: `inset 0 0 0 3px ${teams[side].color}` }
                }
                className="min-h-[52px] min-w-0 truncate rounded-[10px] px-2 text-lg font-bold"
              >
                {first === side && <span aria-hidden="true">✓ </span>}
                {teams[side].name}
              </button>
            ))}
          </div>
        </section>
      )}

      {teams && (
        <section className="grid grid-cols-2 gap-1.5">
          {SIDES.map((side) => (
            <label key={side} className="flex min-w-0 flex-col gap-1 text-sm font-semibold">
              <span className="truncate">{t.score.qbOf(teams[side].name)}</span>
              <select
                value={qb(side)}
                onChange={(e) => setChosenQb((c) => ({ ...c, [side]: e.target.value }))}
                className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-2 text-base"
              >
                <option value="">{t.score.unknownPlayer}</option>
                {teams[side].players.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.jersey} {p.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-1">
        <h2 className="text-sm font-semibold">{t.score.level}</h2>
        <Segmented
          label={t.score.level}
          value={chosenStats ?? levelOf(ctx.defaults.stats)}
          options={levels}
          onChange={(level) => setStats(level === 'custom' ? null : level)}
        />
      </section>

      <Button className="flex-col !gap-0 py-1 leading-tight" onClick={() => setClockOpen(true)}>
        <span>{t.score.clockRules}</span>
        <span className="text-sm font-medium">
          {t.score.clockSummary(clock.periods, clock.periodMin, t.score.modes[clock.mode])}
        </span>
      </Button>

      <div className="sticky bottom-0 mt-auto flex flex-col gap-1 bg-white pb-[env(safe-area-inset-bottom)] pt-1">
        {failed && (
          <p role="alert" className="rounded-md bg-[#b22a12] px-2 py-1 text-sm font-semibold text-white">
            {t.score.writeError}
          </p>
        )}
        {missing && <p className="text-center text-sm font-semibold">{missing}</p>}
        <Button
          size="lg"
          variant="primary"
          disabled={missing !== null || starting}
          onClick={() => void beginNow()}
        >
          {t.score.begin}
        </Button>
      </div>

      {clockOpen && <ClockSheet clock={clock} onChange={setClockRules} onClose={() => setClockOpen(false)} />}
    </main>
  );
}
