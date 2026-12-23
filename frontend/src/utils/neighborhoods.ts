import type { Neighborhood } from '../types';

/** Pilot governorates first, in the product's order; other cities follow. */
const CITY_ORDER = ['دمشق', 'حمص', 'حلب', 'حماة'];

/** Folds spelling variants people type interchangeably (أ/ا، ة/ه، ى/ي). */
function fold(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

export function citiesOf(rows: Neighborhood[]): string[] {
  const rank = (city: string) => {
    const index = CITY_ORDER.indexOf(city);
    return index < 0 ? CITY_ORDER.length : index;
  };
  return [...new Set(rows.map((row) => row.city))].sort(
    (a, b) => rank(a) - rank(b) || a.localeCompare(b, 'ar'),
  );
}

/** Rows matching the city and the typed name, grouped by city. */
export function groupNeighborhoods(
  rows: Neighborhood[],
  city: string | null,
  search: string,
): Array<{ city: string; rows: Neighborhood[] }> {
  const needle = fold(search);
  const matching = rows.filter(
    (row) =>
      (!city || row.city === city) &&
      (!needle || fold(`${row.name} ${row.city}`).includes(needle)),
  );
  return citiesOf(matching).map((name) => ({
    city: name,
    rows: matching
      .filter((row) => row.city === name)
      .sort((a, b) => a.name.localeCompare(b.name, 'ar')),
  }));
}

export function neighborhoodLabel(row: Neighborhood): string {
  return `${row.name} — ${row.city}`;
}
