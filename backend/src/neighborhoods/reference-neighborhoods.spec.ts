import { computeDistanceBand } from './distance-band';
import {
  REFERENCE_NEIGHBORHOODS,
  type ReferenceNeighborhood,
} from './reference-neighborhoods';

const BOUNDS: Record<string, [number, number, number, number]> = {
  دمشق: [33.4, 36.15, 33.62, 36.42],
  حمص: [34.66, 36.62, 34.8, 36.8],
  حلب: [36.12, 37.02, 36.29, 37.27],
  حماة: [35.08, 36.68, 35.3, 36.82],
};
const find = (city: string, name: string): ReferenceNeighborhood => {
  const row = REFERENCE_NEIGHBORHOODS.find(
    (place) => place.city === city && place.name === name,
  );
  if (!row) throw new Error(`missing ${city} ${name}`);
  return row;
};
const band = (from: ReferenceNeighborhood, to: ReferenceNeighborhood) =>
  computeDistanceBand(
    { id: from.slug, centroid: from },
    { id: to.slug, centroid: to },
  );

describe('reference neighborhoods', () => {
  it('covers the four governorates with unique keys and names', () => {
    for (const city of Object.keys(BOUNDS)) {
      const rows = REFERENCE_NEIGHBORHOODS.filter((row) => row.city === city);
      expect(rows.length).toBeGreaterThanOrEqual(20);
      expect(new Set(rows.map((row) => row.name)).size).toBe(rows.length);
    }
    const slugs = REFERENCE_NEIGHBORHOODS.map((row) => row.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.every((slug) => /^[a-z0-9-]+$/.test(slug))).toBe(true);
  });

  it('places every centre inside its own city', () => {
    const outside = REFERENCE_NEIGHBORHOODS.filter(({ city, lat, lng }) => {
      const [south, west, north, east] = BOUNDS[city];
      return !(lat > south && lat < north && lng > west && lng < east);
    });
    expect(outside).toEqual([]);
  });

  it.each([
    [
      'دمشق',
      'الميدان المزة المالكي الشعلان كفرسوسة المهاجرين برزة دمر القصاع الشاغور القيمرية جرمانا صحنايا',
    ],
    ['دمشق', 'أبو_رمانة ركن_الدين مشروع_دمر باب_توما'],
    ['حمص', 'الوعر الحمرا الإنشاءات عكرمة الزهراء الخالدية الغوطة المحطة'],
    ['حمص', 'بابا_عمرو كرم_الشامي كرم_اللوز باب_تدمر'],
    [
      'حلب',
      'الحمدانية الفرقان الموكامبو الشهباء السليمانية العزيزية الجميلية الأعظمية السبيل الميدان هنانو الشعار',
    ],
    ['حلب', 'سيف_الدولة صلاح_الدين حلب_الجديدة'],
    [
      'حماة',
      'الحاضر النصر القصور الشريعة الصابونية البعث الدباغة الكرامة الأندلس',
    ],
    ['حماة', 'جنوب_الملعب غرب_المشتل باب_قبلي طيبة_الإمام'],
  ])('includes the requested names of %s: %s', (city, names) => {
    for (const name of names.split(' ')) find(city, name.replaceAll('_', ' '));
  });

  it('gives sensible distance bands within and between the cities', () => {
    const midan = find('دمشق', 'الميدان');
    expect(band(midan, midan)).toBe('SAME_NEIGHBORHOOD');
    expect(band(midan, find('دمشق', 'المزة'))).toBe('NEARBY');
    expect(band(find('حمص', 'الوعر'), find('حمص', 'عكرمة'))).toBe('NEARBY');
    expect(band(find('حماة', 'الحاضر'), find('حماة', 'النصر'))).toBe('NEARBY');
    // Same name, different city.
    expect(band(midan, find('حلب', 'الميدان'))).toBe('FAR');
    expect(band(find('حمص', 'الوعر'), find('حماة', 'الحاضر'))).toBe('FAR');
  });
});
