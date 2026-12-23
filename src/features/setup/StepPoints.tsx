import { t } from '@/i18n/vi';
import { NumberField } from '@/ui/NumberField';
import type { StepProps } from './types';

const STANDING = ['win', 'draw', 'loss'] as const;
const WEIGHTS = ['passTd', 'td', 'point', 'int', 'sack', 'pull', 'pbu'] as const;

export function StepPoints({ setup, update, issues }: StepProps) {
  return (
    <>
      <p className="text-sm">{t.setup.points.hint}</p>
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-xl font-bold">{t.setup.points.standing}</h3>
        <div className="grid grid-cols-3 items-start gap-2">
          {STANDING.map((key) => (
            <NumberField
              key={key}
              label={t.setup.points[key]}
              value={setup.standingPoints[key]}
              min={-100}
              max={100}
              onChange={(n) => update((s) => ({ ...s, standingPoints: { ...s.standingPoints, [key]: n } }))}
            />
          ))}
        </div>
        {issues.some((issue) => issue.code === 'pointsOrder') && (
          <p className="text-sm font-semibold text-[#b22a12]">{t.setup.issues.pointsOrder}</p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="font-display text-xl font-bold">{t.setup.points.mvp}</h3>
        <div className="grid grid-cols-2 items-end gap-2">
          {WEIGHTS.map((key) => (
            <NumberField
              key={key}
              label={t.setup.points.weights[key]}
              value={setup.mvp[key]}
              min={-1000}
              max={1000}
              decimal
              onChange={(n) => update((s) => ({ ...s, mvp: { ...s.mvp, [key]: n } }))}
            />
          ))}
        </div>
      </section>
    </>
  );
}
