export const DISTANCE_BANDS = [
  'SAME_NEIGHBORHOOD',
  'NEARBY',
  'FAR',
  'UNKNOWN',
] as const;

export type DistanceBand = (typeof DISTANCE_BANDS)[number];

export interface CanonicalCentroid {
  lat: number;
  lng: number;
}

export interface CanonicalNeighborhoodPoint {
  id: string;
  centroid: CanonicalCentroid | null;
}

const EARTH_RADIUS_KM = 6371.0088;

// Coarse grouping of the approved A32 centroid bands: the same canonical
// neighborhood is SAME_NEIGHBORHOOD, the <1/1-3/3-5/5-10 km bands collapse to
// NEARBY, 10+ km is FAR, and any missing estimate stays UNKNOWN. The approved
// 10 km boundary is preserved exactly; no raw distance is ever returned.
const NEARBY_MAX_KM = 10;

export function haversineKm(
  origin: CanonicalCentroid,
  destination: CanonicalCentroid,
): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const deltaLat = toRadians(destination.lat - origin.lat);
  const deltaLng = toRadians(destination.lng - origin.lng);
  const originLat = toRadians(origin.lat);
  const destinationLat = toRadians(destination.lat);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(originLat) *
      Math.cos(destinationLat) *
      Math.sin(deltaLng / 2) ** 2;
  return (
    2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(Math.max(0, a))))
  );
}

export function computeDistanceBand(
  origin: CanonicalNeighborhoodPoint,
  destination: CanonicalNeighborhoodPoint | null,
): DistanceBand {
  if (!destination) return 'UNKNOWN';
  // Neighborhood identity is exact and does not require an estimate.
  if (origin.id === destination.id) return 'SAME_NEIGHBORHOOD';
  if (!origin.centroid || !destination.centroid) return 'UNKNOWN';
  const distanceKm = haversineKm(origin.centroid, destination.centroid);
  if (!Number.isFinite(distanceKm)) return 'UNKNOWN';
  return distanceKm < NEARBY_MAX_KM ? 'NEARBY' : 'FAR';
}
