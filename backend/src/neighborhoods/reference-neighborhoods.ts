import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';

/**
 * Pilot neighborhoods of the four governorates.
 *
 * Coordinates are coarse public centres of each neighborhood (3 decimals,
 * about 100 m), taken from OpenStreetMap place and boundary data
 * (© OpenStreetMap contributors, ODbL). Rows marked `estimated` are not mapped
 * there by name; their centre is placed by hand and may be off by a kilometre
 * or so. They are never anyone's location.
 *
 * `slug` is the stable key: renaming or moving a row keeps it.
 */
export interface ReferenceNeighborhood {
  city: string;
  slug: string;
  name: string;
  lat: number;
  lng: number;
  estimated?: true;
}

type Row = [
  slug: string,
  name: string,
  lat: number,
  lng: number,
  estimated?: true,
];

const BY_CITY: Record<string, Row[]> = {
  // Includes the adjoining towns of Rural Damascus that residents name as part
  // of the city's daily life (جرمانا، صحنايا، قدسيا...).
  دمشق: [
    ['midan', 'الميدان', 33.493, 36.297],
    ['mazzeh', 'المزة', 33.502, 36.246],
    ['mazzeh-old', 'المزة القديمة', 33.507, 36.26],
    ['mazzeh-86', 'المزة 86', 33.509, 36.242],
    ['malki', 'المالكي', 33.518, 36.271],
    ['shaalan', 'الشعلان', 33.518, 36.29],
    ['abu-rummaneh', 'أبو رمانة', 33.519, 36.283],
    ['rawda', 'الروضة', 33.522, 36.286],
    ['kafr-sousa', 'كفرسوسة', 33.499, 36.28],
    ['muhajirin', 'المهاجرين', 33.522, 36.275],
    ['salihiyah', 'الصالحية', 33.532, 36.289],
    ['sheikh-muhyiddin', 'الشيخ محي الدين', 33.529, 36.289],
    ['rukn-al-din', 'ركن الدين', 33.54, 36.299],
    ['mazraa', 'المزرعة', 33.524, 36.296],
    ['adawi', 'العدوي', 33.523, 36.306],
    ['barzeh', 'برزة', 33.557, 36.323],
    ['masaken-barzeh', 'مساكن برزة', 33.544, 36.316],
    ['qaboun', 'القابون', 33.544, 36.334],
    ['jobar', 'جوبر', 33.528, 36.334],
    ['dummar', 'دمر', 33.539, 36.237],
    ['mashrou-dummar', 'مشروع دمر', 33.535, 36.228, true],
    ['qassaa', 'القصاع', 33.519, 36.316],
    ['qusour', 'القصور', 33.525, 36.314],
    ['bab-touma', 'باب توما', 33.51, 36.315],
    ['bab-sharqi', 'باب شرقي', 33.505, 36.324],
    ['qaymariyya', 'القيمرية', 33.511, 36.31],
    ['amara', 'العمارة', 33.514, 36.305],
    ['sarouja', 'ساروجة', 33.517, 36.298],
    ['qanawat', 'القنوات', 33.509, 36.299],
    ['baramkeh', 'البرامكة', 33.505, 36.286],
    ['shaghour', 'الشاغور', 33.503, 36.308],
    ['zahira', 'الزاهرة', 33.491, 36.303],
    ['tadamon', 'التضامن', 33.477, 36.311],
    ['yarmouk', 'اليرموك', 33.471, 36.307],
    ['qadam', 'القدم', 33.475, 36.284],
    ['dwelaa', 'دويلعة', 33.502, 36.327],
    ['jaramana', 'جرمانا', 33.486, 36.348],
    ['sahnaya', 'صحنايا', 33.423, 36.226],
    ['ashrafiyat-sahnaya', 'أشرفية صحنايا', 33.433, 36.24],
    ['qudsaya', 'قدسيا', 33.548, 36.216],
  ],
  حمص: [
    ['homs-waer', 'الوعر', 34.738, 36.667],
    ['homs-hamra', 'الحمرا', 34.727, 36.698, true],
    ['homs-inshaat', 'الإنشاءات', 34.723, 36.7],
    ['homs-akrama', 'عكرمة', 34.713, 36.716],
    ['homs-zahra', 'الزهراء', 34.735, 36.737],
    ['homs-khalidiyah', 'الخالدية', 34.739, 36.718],
    ['homs-baba-amr', 'بابا عمرو', 34.711, 36.691],
    ['homs-ghouta', 'الغوطة', 34.732, 36.702],
    ['homs-mahatta', 'المحطة', 34.725, 36.704],
    ['homs-karm-shami', 'كرم الشامي', 34.717, 36.711],
    ['homs-karm-louz', 'كرم اللوز', 34.714, 36.723],
    ['homs-karm-zaytoun', 'كرم الزيتون', 34.709, 36.732],
    ['homs-bab-tadmur', 'باب تدمر', 34.73, 36.724],
    ['homs-bab-sbaa', 'باب السباع', 34.722, 36.719],
    ['homs-bab-dreib', 'باب الدريب', 34.726, 36.723],
    ['homs-bab-houd', 'باب هود', 34.728, 36.715],
    ['homs-hamidiyah', 'الحميدية', 34.732, 36.72],
    ['homs-jouret-shiyah', 'جورة الشياح', 34.739, 36.707],
    ['homs-qusour', 'القصور', 34.744, 36.708],
    ['homs-bayada', 'البياضة', 34.742, 36.727],
    ['homs-nuzha', 'النزهة', 34.713, 36.72],
    ['homs-adawiyah', 'العدوية', 34.72, 36.723],
    ['homs-wadi-dahab', 'وادي الذهب', 34.704, 36.722],
    ['homs-dahiyat-walid', 'ضاحية الوليد', 34.703, 36.715],
  ],
  حلب: [
    ['aleppo-hamdaniyah', 'الحمدانية', 36.179, 37.1],
    ['aleppo-furqan', 'الفرقان', 36.206, 37.12],
    ['aleppo-mogambo', 'الموكامبو', 36.217, 37.127],
    ['aleppo-shahba', 'الشهباء', 36.219, 37.117, true],
    ['aleppo-sulaymaniyah', 'السليمانية', 36.217, 37.159],
    ['aleppo-aziziyah', 'العزيزية', 36.207, 37.151],
    ['aleppo-jamiliyah', 'الجميلية', 36.209, 37.142],
    ['aleppo-sayf-dawla', 'سيف الدولة', 36.191, 37.126],
    ['aleppo-salah-din', 'صلاح الدين', 36.187, 37.121],
    ['aleppo-azamiyah', 'الأعظمية', 36.192, 37.121],
    ['aleppo-sabil', 'السبيل', 36.219, 37.134],
    ['aleppo-new', 'حلب الجديدة', 36.2, 37.098],
    ['aleppo-midan', 'الميدان', 36.219, 37.165],
    ['aleppo-hanano', 'هنانو', 36.227, 37.199],
    ['aleppo-shaar', 'الشعار', 36.209, 37.18],
    ['aleppo-zahra', 'الزهراء', 36.224, 37.097],
    ['aleppo-khalidiyah', 'الخالدية', 36.229, 37.118],
    ['aleppo-ashrafiyah', 'الأشرفية', 36.23, 37.144],
    ['aleppo-sheikh-maqsoud', 'الشيخ مقصود', 36.238, 37.155],
    ['aleppo-syriac', 'السريان', 36.217, 37.144],
    ['aleppo-jdeideh', 'الجديدة', 36.207, 37.157],
    ['aleppo-zebdiyah', 'الزبدية', 36.187, 37.134],
    ['aleppo-ansari', 'الأنصاري', 36.184, 37.138],
    ['aleppo-sukkari', 'السكري', 36.172, 37.14],
    ['aleppo-bustan-qasr', 'بستان القصر', 36.195, 37.14],
    ['aleppo-kallaseh', 'الكلاسة', 36.192, 37.148],
    ['aleppo-fardous', 'الفردوس', 36.186, 37.148],
    ['aleppo-salhin', 'الصالحين', 36.182, 37.166],
    ['aleppo-bab-nayrab', 'باب النيرب', 36.191, 37.172],
    ['aleppo-karm-qaterji', 'كرم القاطرجي', 36.201, 37.182],
  ],
  حماة: [
    ['hama-hader', 'الحاضر', 35.137, 36.758],
    ['hama-nasr', 'النصر', 35.118, 36.739],
    ['hama-qusour', 'القصور', 35.14, 36.775],
    ['hama-sharia', 'الشريعة', 35.127, 36.767],
    ['hama-south-stadium', 'جنوب الملعب', 35.112, 36.765],
    ['hama-sabouniyah', 'الصابونية', 35.122, 36.762],
    ['hama-west-mashtal', 'غرب المشتل', 35.113, 36.751],
    ['hama-baath', 'البعث', 35.14, 36.733],
    ['hama-dabbagha', 'الدباغة', 35.131, 36.75],
    ['hama-bab-qibli', 'باب قبلي', 35.133, 36.743],
    ['hama-karama', 'الكرامة', 35.124, 36.747, true],
    ['hama-andalus', 'الأندلس', 35.128, 36.738],
    ['hama-madina', 'المدينة', 35.133, 36.746],
    ['hama-barudiyah', 'البارودية', 35.135, 36.763],
    ['hama-hamidiyah', 'الحميدية', 35.141, 36.766],
    ['hama-alaylat', 'العليليات', 35.125, 36.76],
    ['hama-ain-lawzah', 'عين اللوزة', 35.118, 36.752],
    ['hama-fayha', 'الفيحاء', 35.148, 36.765],
    ['hama-sabil', 'السبيل', 35.157, 36.767],
    ['hama-tishreen', 'تشرين', 35.158, 36.753],
    ['hama-abi-fida', 'ضاحية أبي الفداء', 35.103, 36.761],
    ['hama-taybat-imam', 'طيبة الإمام', 35.266, 36.712],
  ],
};

export const REFERENCE_NEIGHBORHOODS: ReferenceNeighborhood[] = Object.entries(
  BY_CITY,
).flatMap(([city, rows]) =>
  rows.map(([slug, name, lat, lng, estimated]) => ({
    city,
    slug,
    name,
    lat,
    lng,
    ...(estimated ? { estimated } : {}),
  })),
);

export interface NeighborhoodSyncResult {
  created: number;
  updated: number;
  unchanged: number;
}

/**
 * Adds the missing reference neighborhoods (enabled) and corrects the name and
 * centre of those already there. Safe to repeat on a database in use: rows
 * keep their ID, so accounts and requests stay linked; nothing is deleted, and
 * a neighborhood an operator disabled or archived stays that way.
 *
 * The first demo seed gave its rows a random slug suffix (`midan-demo-1a2b`);
 * those are recognised and kept.
 */
export async function syncReferenceNeighborhoods(
  prisma: PrismaClient,
): Promise<NeighborhoodSyncResult> {
  return prisma.$transaction(
    async (tx) => {
      const existing = await tx.neighborhood.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const missing: ReferenceNeighborhood[] = [];
      let updated = 0;
      let unchanged = 0;
      for (const place of REFERENCE_NEIGHBORHOODS) {
        const inCity = existing.filter((row) => row.city === place.city);
        const row =
          inCity.find((candidate) => candidate.slug === place.slug) ??
          inCity.find((candidate) =>
            candidate.slug.startsWith(`${place.slug}-demo-`),
          );
        if (!row) {
          missing.push(place);
        } else if (
          row.name !== place.name ||
          row.centroidLat !== place.lat ||
          row.centroidLng !== place.lng
        ) {
          await tx.neighborhood.update({
            where: { id: row.id },
            data: {
              name: place.name,
              centroidLat: place.lat,
              centroidLng: place.lng,
            },
          });
          updated += 1;
        } else {
          unchanged += 1;
        }
      }
      if (missing.length > 0) {
        await tx.neighborhood.createMany({
          data: missing.map((place) => ({
            id: randomUUID(),
            city: place.city,
            name: place.name,
            slug: place.slug,
            pilotEnabled: true,
            centroidLat: place.lat,
            centroidLng: place.lng,
          })),
        });
      }
      return { created: missing.length, updated, unchanged };
    },
    { maxWait: 15_000, timeout: 60_000 },
  );
}
