import type { Format } from '@/domain/setup';
import { t } from '@/i18n/vi';
import type { StepProps } from './types';

const FORMATS: Format[] = ['rr', 'rrFinal', 'semiFinal'];

export function StepFormat({ setup, update, started }: StepProps) {
  return (
    <>
      {started && <p className="text-sm font-semibold">{t.setup.lockedHint}</p>}
      <fieldset disabled={started} className="flex min-w-0 flex-col gap-2">
        <legend className="sr-only">{t.setup.format.label}</legend>
        {FORMATS.map((format) => (
          <label
            key={format}
            className="flex min-h-[60px] items-center gap-3 rounded-[10px] bg-soft p-3 has-[:checked]:bg-ink has-[:checked]:text-white has-[:disabled]:opacity-60"
          >
            <input
              type="radio"
              name="format"
              className="h-5 w-5 shrink-0 accent-ink checked:accent-white"
              aria-label={t.setup.format.names[format]}
              checked={setup.format === format}
              onChange={() => update((s) => ({ ...s, format }))}
            />
            <span className="min-w-0">
              <span className="block font-bold">{t.setup.format.names[format]}</span>
              <span className="block text-sm">{t.setup.format.matches[format]}</span>
            </span>
          </label>
        ))}
        {setup.format !== 'rr' && (
          <label className="flex min-h-[46px] items-center gap-3 px-3 font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5 shrink-0 accent-ink"
              checked={setup.thirdPlace}
              onChange={(e) => update((s) => ({ ...s, thirdPlace: e.target.checked }))}
            />
            {t.setup.format.thirdPlace}
          </label>
        )}
      </fieldset>
    </>
  );
}
