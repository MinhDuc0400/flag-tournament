import { forwardRef, useId, type InputHTMLAttributes } from 'react';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: string;
  hint?: string;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, id, className = '', ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-semibold">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        aria-describedby={hint ? hintId : undefined}
        // text-base: iOS zooms the page on focus below 16px
        className={`min-h-[46px] w-full rounded-[10px] border border-ink/30 bg-white px-3 text-base text-ink disabled:opacity-50 ${className}`.trim()}
        {...rest}
      />
      {hint ? (
        <span id={hintId} className="text-sm text-ink/70">
          {hint}
        </span>
      ) : null}
    </div>
  );
});
