import { ClockFields } from '@/features/shared/ClockFields';
import { t } from '@/i18n/vi';
import type { StepProps } from './types';

export function StepClock({ setup, update }: StepProps) {
  return (
    <>
      <ClockFields clock={setup.clock} onChange={(clock) => update((s) => ({ ...s, clock }))} />
      {setup.clock.mode !== 'running' && (
        <p className="rounded-[10px] bg-soft p-3 text-sm">{t.setup.clock.stopHint}</p>
      )}
    </>
  );
}
