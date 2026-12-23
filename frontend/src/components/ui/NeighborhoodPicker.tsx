import { useMemo, useState, type ReactNode } from 'react';
import type { Neighborhood } from '../../types';
import {
  citiesOf,
  groupNeighborhoods,
  neighborhoodLabel,
} from '../../utils/neighborhoods';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Search box, city chips and the matching neighborhoods grouped by city. */
export function NeighborhoodBrowser({
  neighborhoods,
  initialCity = null,
  renderRow,
}: {
  neighborhoods: Neighborhood[];
  initialCity?: string | null;
  renderRow: (row: Neighborhood) => ReactNode;
}) {
  const [city, setCity] = useState<string | null>(initialCity);
  const [search, setSearch] = useState('');
  const cities = useMemo(() => citiesOf(neighborhoods), [neighborhoods]);
  const groups = useMemo(
    () => groupNeighborhoods(neighborhoods, city, search),
    [neighborhoods, city, search],
  );

  return (
    <div className="space-y-3">
      <div className="relative">
        <Icon
          name="search"
          className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-xl leading-none text-ink-2"
        />
        <input
          type="text"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            // Typing looks through every city, not only the open one.
            setCity(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          aria-label="ابحث عن حي"
          placeholder="ابحث عن حي"
          className="field h-11 !rounded-full !ps-11"
        />
      </div>
      {cities.length > 1 && (
        <div role="group" aria-label="المدينة" className="flex flex-wrap gap-2">
          {[null, ...cities].map((name) => (
            <button
              key={name ?? ''}
              type="button"
              aria-pressed={city === name}
              onClick={() => setCity(name)}
              className={`min-h-9 rounded-full border px-4 text-[13px] ${
                city === name
                  ? 'border-primary-fill bg-primary-fill font-bold text-white'
                  : 'border-line bg-card font-medium text-ink hover:border-primary'
              }`}
            >
              {name ?? 'كل المدن'}
            </button>
          ))}
        </div>
      )}
      {neighborhoods.length > 0 && groups.length === 0 && (
        <p role="status" className="py-6 text-center text-sm text-ink-2">
          لا يوجد حي بهذا الاسم.
        </p>
      )}
      {groups.map((group) => (
        <section key={group.city} aria-label={group.city}>
          <h3 className="mb-1.5 text-xs font-bold text-ink-2">{group.city}</h3>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {group.rows.map((row) => (
              <li key={row.id}>{renderRow(row)}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * Neighborhood field for a list that spans several cities: a button with the
 * current choice that opens the searchable, city-grouped list.
 */
export function NeighborhoodPicker({
  label,
  value,
  onChange,
  neighborhoods,
  emptyLabel = 'اختر الحي',
  allLabel,
  onOpen,
  className = 'field !min-h-12',
  testId,
}: {
  label: string;
  value: string;
  onChange: (id: string) => void;
  neighborhoods: Neighborhood[];
  /** Shown while nothing is chosen. */
  emptyLabel?: string;
  /** Offers this label as the choice of every neighborhood (`''`). */
  allLabel?: string;
  /** Reads the list again; called on opening and on retry. */
  onOpen?: () => void;
  className?: string;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = neighborhoods.find((row) => row.id === value);
  const current = selected ? neighborhoodLabel(selected) : emptyLabel;
  const choose = (id: string) => {
    setOpen(false);
    onChange(id);
  };
  const option = (id: string, text: string) => (
    <button
      type="button"
      aria-pressed={id === value}
      onClick={() => choose(id)}
      className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 text-start text-sm ${
        id === value
          ? 'border-primary bg-primary-soft font-bold text-primary-deep'
          : 'border-line bg-card text-ink hover:border-primary'
      }`}
    >
      <span>{text}</span>
      {id === value && <Icon name="check" className="text-lg leading-none" />}
    </button>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          onOpen?.();
        }}
        aria-haspopup="dialog"
        aria-label={`${label}: ${current}`}
        data-testid={testId}
        data-value={value}
        className={`flex min-w-0 items-center justify-between gap-1.5 text-start ${className}`}
      >
        <span className="truncate">{current}</span>
        <Icon name="expand_more" className="shrink-0 text-xl leading-none text-ink-2" />
      </button>
      {open && (
        <Modal title={label} onClose={() => setOpen(false)}>
          <div className="space-y-3">
            {allLabel && option('', allLabel)}
            {neighborhoods.length === 0 && (
              <p role="status" className="text-center text-sm text-ink-2">
                لم تصل قائمة الأحياء بعد.{' '}
                {onOpen && (
                  <button
                    type="button"
                    className="font-bold text-primary underline"
                    onClick={onOpen}
                  >
                    إعادة المحاولة
                  </button>
                )}
              </p>
            )}
            <NeighborhoodBrowser
              neighborhoods={neighborhoods}
              initialCity={selected?.city ?? null}
              renderRow={(row) => option(row.id, row.name)}
            />
          </div>
        </Modal>
      )}
    </>
  );
}
