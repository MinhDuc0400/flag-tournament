import { useState } from 'react';
import { t } from '@/i18n/vi';
import { Field } from './Field';

export interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  /** Decimals, with a comma or a dot. */
  decimal?: boolean;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/**
 * A number typed freely: it may be empty or out of range on the way, and only a number in range is passed
 * on. Until then the last good value is kept and an error says so.
 */
export function NumberField({ label, value, min, max, decimal, disabled, onChange }: NumberFieldProps) {
  const [typed, setTyped] = useState({ text: String(value), value });
  // The value changed from outside (reload, a refused change): show it.
  if (typed.value !== value) setTyped({ text: String(value), value });

  const parse = (text: string): number | null => {
    const shape = decimal ? /^-?\d+([.,]\d+)?$/ : /^-?\d+$/;
    const n = shape.test(text) ? Number(text.replace(',', '.')) : NaN;
    return n >= min && n <= max ? n : null;
  };
  const invalid = parse(typed.text) === null;
  // The numeric keypads have no minus sign.
  const inputMode = min < 0 ? 'text' : decimal ? 'decimal' : 'numeric';

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Field
        label={label}
        inputMode={inputMode}
        value={typed.text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => {
          const text = e.target.value.trim();
          const next = parse(text);
          setTyped({ text, value: next ?? value });
          if (next !== null && next !== value) onChange(next);
        }}
      />
      {invalid && (
        <span role="alert" className="text-sm font-semibold text-[#b22a12]">
          {t.number.range(min, max, value)}
        </span>
      )}
    </div>
  );
}
