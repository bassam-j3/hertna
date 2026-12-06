const CATEGORIES = [
  'الكل',
  'طعام',
  'ملابس',
  'أدوات',
  'صيانة',
  'نقل',
  'طبية',
];

interface CategoryFilterProps {
  value: string;
  onChange: (value: string) => void;
}

export function CategoryFilter({ value, onChange }: CategoryFilterProps) {
  return (
    <>
      <div
        className="hide-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1"
        role="tablist"
        aria-label="تصنيفات الطلبات"
      >
        {CATEGORIES.map((category) => {
          const active = value === category;
          return (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(category === 'الكل' ? '' : category)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition ${
                active
                  ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-emerald-300'
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-stone-400">
        الطلبات المجهولة تُصنّف برموز مهيكلة وقد لا تظهر ضمن تصفية نصية؛ هذا قيد
        بحث شفاف وليس إخفاءً مقصوداً.
      </p>
    </>
  );
}
