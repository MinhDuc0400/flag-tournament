import { t } from '@/i18n/vi';
import { Field } from '@/ui/Field';
import { NumberField } from '@/ui/NumberField';
import { Segmented } from '@/ui/Segmented';
import type { StepProps } from './types';

export function StepSchedule({ setup, bundle, update, started }: StepProps) {
  return (
    <>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold">{t.setup.schedule.fields}</span>
        <fieldset disabled={started} className="min-w-0 disabled:opacity-60">
          <Segmented
            label={t.setup.schedule.fields}
            value={setup.fields}
            options={([1, 2] as const).map((n) => ({ value: n, label: String(n) }))}
            onChange={(fields) => update((s) => ({ ...s, fields }))}
          />
        </fieldset>
        {started && <span className="text-sm font-semibold">{t.setup.lockedHint}</span>}
      </div>
      <Field
        label={t.setup.schedule.startTime}
        type="time"
        value={setup.startTime}
        onChange={(e) => update((s) => ({ ...s, startTime: e.target.value.slice(0, 5) }))}
      />
      <NumberField
        label={t.setup.schedule.slotMin}
        value={setup.slotMin}
        min={10}
        max={180}
        onChange={(slotMin) => update((s) => ({ ...s, slotMin }))}
      />
      <p className="text-sm">{t.setup.schedule.hint}</p>
      {bundle.matches.length > 0 && !started && (
        <p className="rounded-[10px] bg-pick p-3 text-sm font-semibold">{t.setup.schedule.remakeNote}</p>
      )}
    </>
  );
}
