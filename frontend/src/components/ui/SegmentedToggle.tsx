import { Icon } from './Icon';

/** Stitch v2 segment switch: rounded track, selected segment as a green pill. */
export function SegmentedToggle<T extends string>({
  label,
  segments,
  value,
  onChange,
}: {
  label: string;
  segments: Array<{ value: T; label: string; icon?: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 rounded-full border border-line/60 bg-low p-1"
    >
      {segments.map((segment) => {
        const selected = segment.value === value;
        return (
          <button
            key={segment.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(segment.value)}
            className={`flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2.5 text-[13px] transition ${
              selected
                ? 'bg-primary-fill font-bold text-white'
                : 'font-semibold text-ink-2 hover:bg-high'
            }`}
          >
            {segment.icon && <Icon name={segment.icon} className="text-lg leading-none" />}
            <span className="truncate">{segment.label}</span>
          </button>
        );
      })}
    </div>
  );
}
