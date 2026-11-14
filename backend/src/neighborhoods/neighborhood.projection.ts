import type { Prisma } from '@prisma/client';

// Canonical, enabled pilot neighborhoods only. A disabled or archived
// neighborhood is not browse-eligible, and its posts are hidden.
export const ENABLED_NEIGHBORHOOD_WHERE = {
  pilotEnabled: true,
  archivedAt: null,
} satisfies Prisma.NeighborhoodWhereInput;

// Centroid estimates are canonical geography, never personal coordinates.
// The neighborhood endpoint exposes id/city/name/slug plus these canonical
// centroid estimates; post responses never expose coordinates.
export const ENABLED_NEIGHBORHOOD_SELECT = {
  id: true,
  city: true,
  name: true,
  slug: true,
  centroidLat: true,
  centroidLng: true,
} satisfies Prisma.NeighborhoodSelect;

// Browse is restricted to enabled pilot destinations. A post without canonical
// geography is never listed, so a new unknown-destination row cannot appear in
// browse as UNKNOWN.
export const BROWSABLE_POST_NEIGHBORHOOD_WHERE = {
  neighborhood: { pilotEnabled: true, archivedAt: null },
} satisfies Prisma.PostWhereInput;

// Direct detail keeps pre-W04 rows readable for the W00 baseline: a legacy row
// with no canonical neighborhood but legacy coordinate columns is addressable
// by ID only and is never listed. W04-created rows never persist coordinates,
// so a new unknown-destination row is neither listed nor detail-addressable.
export const DETAIL_POST_NEIGHBORHOOD_WHERE = {
  OR: [
    { neighborhood: { pilotEnabled: true, archivedAt: null } },
    {
      neighborhoodId: null,
      lat: { not: null },
      lng: { not: null },
    },
  ],
} satisfies Prisma.PostWhereInput;
