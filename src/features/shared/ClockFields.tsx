/** The clock rules, edited the same way by the organizer (setup) and the scorer (before a match). */
import type { ClockConfig } from '@/domain/types';
import { t } from '@/i18n/vi';
import { NumberField } from '@/ui/NumberField';
import { Segmented } from '@/ui/Segmented';

export function ClockFields({
  clock,
  onChange,
}: {
  clock: ClockConfig;
  onChange: (clock: ClockConfig) => void;
}) {
  const set = (change: Partial<ClockConfig>) => onChange({ ...clock, ...change });
  return (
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
      <div className="grid grid-cols-2 items-start gap-2">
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
          className="min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-2 text-base disabled:opacity-50"
        >
          {(['running', 'stopLate', 'stopEvery'] as const).map((mode) => (
            <option key={mode} value={mode}>
              {t.score.modes[mode]}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 items-start gap-2">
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
    </div>
  );
}
