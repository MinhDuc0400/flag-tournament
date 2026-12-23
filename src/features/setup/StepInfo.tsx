import { t } from '@/i18n/vi';
import { Field } from '@/ui/Field';
import type { StepProps } from './types';

export function StepInfo({ setup, update }: StepProps) {
  return (
    <>
      <Field
        label={t.setup.info.name}
        value={setup.name}
        maxLength={80}
        autoComplete="off"
        onChange={(e) => update((s) => ({ ...s, name: e.target.value }))}
      />
      <Field
        label={t.setup.info.date}
        type="date"
        value={setup.date}
        onChange={(e) => update((s) => ({ ...s, date: e.target.value }))}
      />
    </>
  );
}
