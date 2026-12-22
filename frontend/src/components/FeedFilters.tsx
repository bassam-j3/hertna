import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { RequestFeed } from '../hooks/useRequestFeed';
import { DISTANCE_BAND_LABELS, type DistanceBand } from '../types';
import { CATEGORIES } from '../utils/requests';
import { Icon } from './ui/Icon';
import { SegmentedToggle } from './ui/SegmentedToggle';

const BANDS: DistanceBand[] = ['SAME_NEIGHBORHOOD', 'NEARBY', 'FAR', 'UNKNOWN'];

/**
 * Stitch v2 filter pill: solid brown/orange for categories, outlined green for
 * distance.
 */
function FilterPill({
  selected,
  outlined = false,
  onClick,
  children,
}: {
  selected: boolean;
  outlined?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const tone = outlined
    ? selected
      ? 'border-primary-container bg-primary-container text-on-primary-container'
      : 'border-line bg-card text-ink-2 hover:border-primary'
    : selected
      ? 'border-secondary bg-secondary text-on-secondary'
      : 'border-transparent bg-container text-ink hover:bg-high';
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-9 shrink-0 rounded-full border px-4 text-[13px] transition ${
        selected ? 'font-bold' : 'font-medium'
      } ${tone}`}
    >
      {children}
    </button>
  );
}

/** Search, neighborhood, category and distance filters for Home and the map. */
export function FeedFilters({
  feed,
  showScope = false,
}: {
  feed: RequestFeed;
  showScope?: boolean;
}) {
  const { neighborhoods, selectedNeighborhood } = useAuth();
  const [text, setText] = useState(feed.search);
  const mine = feed.scope === 'mine';

  useEffect(() => {
    setText(feed.search);
  }, [feed.search]);

  return (
    <div className="space-y-3">
      {showScope && (
        <SegmentedToggle
          label="نطاق الطلبات"
          value={feed.scope}
          onChange={feed.setScope}
          segments={[
            { value: 'all', label: 'كل الطلبات', icon: 'groups' },
            { value: 'mine', label: 'طلباتي', icon: 'person' },
          ]}
        />
      )}

      <form
        role="search"
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          feed.setSearch(text.trim());
        }}
      >
        <div className="relative min-w-0 flex-[2_1_14rem]">
          <Icon
            name="search"
            className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-xl leading-none text-ink-2"
          />
          <input
            type="text"
            enterKeyHint="search"
            value={text}
            maxLength={200}
            onChange={(event) => setText(event.target.value)}
            aria-label={mine ? 'ابحث في طلباتي' : 'ابحث في طلبات الجيران'}
            placeholder={mine ? 'ابحث في طلباتي' : 'ابحث في طلبات الجيران'}
            className="field h-11 !rounded-full !ps-11 !pe-20"
          />
          {text !== '' && (
            <button
              type="button"
              aria-label="مسح البحث"
              onClick={() => {
                setText('');
                feed.setSearch('');
              }}
              className="absolute end-11 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-2 hover:bg-high"
            >
              <Icon name="close" className="text-lg leading-none" />
            </button>
          )}
          <button
            type="submit"
            aria-label="بحث"
            className="absolute end-1.5 top-1/2 flex h-8 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-primary-fill text-white hover:bg-primary-fill-hover"
          >
            <Icon name="arrow_back" className="text-lg leading-none" />
          </button>
        </div>
        {!mine && (
          <select
            aria-label="تصفية حسب الحي"
            value={feed.neighborhoodId}
            onChange={(event) => feed.setNeighborhoodId(event.target.value)}
            className="field h-11 min-w-0 flex-[1_1_10rem] !rounded-full !py-0 font-semibold"
          >
            <option value="">كل الأحياء</option>
            {neighborhoods.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name} — {row.city}
              </option>
            ))}
          </select>
        )}
      </form>

      <div
        role="group"
        aria-label="تصنيفات الطلبات"
        className="hide-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-1 lg:flex-wrap"
      >
        <FilterPill selected={feed.category === null} onClick={() => feed.setCategory(null)}>
          الكل
        </FilterPill>
        {CATEGORIES.map((row) => (
          <FilterPill
            key={row.code}
            selected={feed.category === row.code}
            onClick={() =>
              feed.setCategory(feed.category === row.code ? null : row.code)
            }
          >
            {row.label}
          </FilterPill>
        ))}
      </div>

      {!mine && (
        <div
          role="group"
          aria-label="المسافة"
          className="hide-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 lg:flex-wrap"
          title={`نطاقات تقريبية بين مراكز الأحياء، محسوبة من حي ${selectedNeighborhood?.name ?? 'مرجعي'}`}
        >
          <span aria-hidden="true" className="shrink-0 text-xs font-semibold text-ink-2">
            المسافة:
          </span>
          <FilterPill
            outlined
            selected={feed.band === null}
            onClick={() => feed.setBand(null)}
          >
            كل المسافات
          </FilterPill>
          {BANDS.map((band) => (
            <FilterPill
              key={band}
              outlined
              selected={feed.band === band}
              onClick={() => feed.setBand(feed.band === band ? null : band)}
            >
              {DISTANCE_BAND_LABELS[band]}
            </FilterPill>
          ))}
        </div>
      )}

      {feed.hasActiveFilters && (
        <button
          type="button"
          onClick={() => {
            setText('');
            feed.resetFilters();
          }}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-2 text-[13px] font-bold text-error hover:bg-error/10"
        >
          <Icon name="filter_alt_off" className="text-lg leading-none" />
          مسح الفلاتر
        </button>
      )}
    </div>
  );
}
