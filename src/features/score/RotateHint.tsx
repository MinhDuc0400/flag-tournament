import { t } from '@/i18n/vi';

/** Covers the scoring screen on a phone held sideways; shown and hidden by CSS alone, so nothing is lost. */
export function RotateHint(): JSX.Element {
  return (
    <div className="rotate-hint fixed inset-0 z-[60] flex-col items-center justify-center gap-2 bg-white p-4 text-center text-ink">
      <p className="font-display text-2xl font-bold">{t.score.rotate}</p>
      <p className="max-w-sm">{t.score.rotateHint}</p>
    </div>
  );
}
