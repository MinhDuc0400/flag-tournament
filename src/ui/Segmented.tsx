export interface SegmentedProps<T extends string | number> {
  /** Accessible name of the group. */
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** One choice out of a few, all visible; more than four wrap onto a second row. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: SegmentedProps<T>): JSX.Element {
  // Five choices in one row of a 360 px phone would break every two-word label.
  const twoRows = options.length > 4;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-soft p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-[46px] min-w-0 flex-1 rounded-[9px] px-2 font-semibold text-ink aria-pressed:bg-ink aria-pressed:text-white ${twoRows ? 'basis-[30%]' : ''}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
