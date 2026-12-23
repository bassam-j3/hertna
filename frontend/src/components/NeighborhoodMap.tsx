import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DISTANCE_BAND_LABELS, type Neighborhood, type RequestPost } from '../types';
import { postCategoryIcon, postCategoryLabel, postTitle } from '../utils/requests';
import { Icon } from './ui/Icon';
import { Notice } from './ui/Notice';
import { Pill } from './ui/Pill';

/** Normalized Web-Mercator position: the whole world is 0..1 on both axes. */
interface Point {
  x: number;
  y: number;
}
interface Camera {
  center: Point;
  zoom: number;
}
interface Place {
  row: Neighborhood;
  lat: number;
  point: Point;
  posts: RequestPost[];
}

const TILE = 256;
const MIN_ZOOM = 6;
const MAX_ZOOM = 16;
const DEFAULT_ZOOM = 13;
/** Phones start one step out, so neighboring centers are already in view. */
const COMPACT_WIDTH = 600;
/** Below this zoom the neighborhoods of a city merge into one marker. */
const CLUSTER_ZOOM = 11;
const NAMES_ZOOM = DEFAULT_ZOOM + 1;
const AREA_RADIUS_METERS = 500;
const DRAG_THRESHOLD = 5;
const PAN_STEP = 60;
const EQUATOR_METERS = 40_075_016.7;

const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
const worldSize = (zoom: number) => TILE * 2 ** zoom;
const metersPerPixel = (lat: number, zoom: number) =>
  (EQUATOR_METERS * Math.cos((lat * Math.PI) / 180)) / worldSize(zoom);

function project(lat: number, lng: number): Point {
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: (lng + 180) / 360,
    y: 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI),
  };
}

function latitudeAt(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

/** Zooms while keeping the point at (dx, dy) from the center in place. */
function zoomAround(camera: Camera, zoom: number, dx = 0, dy = 0): Camera {
  const next = clampZoom(zoom);
  const shift = 1 / worldSize(camera.zoom) - 1 / worldSize(next);
  return {
    zoom: next,
    center: { x: camera.center.x + dx * shift, y: camera.center.y + dy * shift },
  };
}

function panBy(camera: Camera, dx: number, dy: number): Camera {
  const size = worldSize(camera.zoom);
  return {
    ...camera,
    center: { x: camera.center.x + dx / size, y: camera.center.y + dy / size },
  };
}

function averagePoint(places: Place[]): Point {
  return {
    x: places.reduce((sum, place) => sum + place.point.x, 0) / places.length,
    y: places.reduce((sum, place) => sum + place.point.y, 0) / places.length,
  };
}

/** Grid lines about 90-180 px apart, on round fractions of a degree. */
function gridLines(camera: Camera, width: number, height: number) {
  const size = worldSize(camera.zoom);
  const step = 2 ** Math.ceil(Math.log2((90 * 360) / size));
  const west = (camera.center.x - width / 2 / size) * 360 - 180;
  const east = (camera.center.x + width / 2 / size) * 360 - 180;
  const north = latitudeAt(camera.center.y - height / 2 / size);
  const south = latitudeAt(camera.center.y + height / 2 / size);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let lng = Math.ceil(west / step) * step; lng <= east; lng += step) {
    xs.push((project(0, lng).x - camera.center.x) * size + width / 2);
  }
  for (let lat = Math.ceil(south / step) * step; lat <= north; lat += step) {
    ys.push((project(lat, 0).y - camera.center.y) * size + height / 2);
  }
  return { xs, ys };
}

function scaleBar(lat: number, zoom: number) {
  const max = metersPerPixel(lat, zoom) * 110;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const meters = [5, 2, 1].map((n) => n * magnitude).find((n) => n <= max) ?? magnitude;
  return {
    width: meters / metersPerPixel(lat, zoom),
    label: meters >= 1000 ? `${meters / 1000} كم` : `${meters} م`,
  };
}

const controlClass =
  'flex h-11 w-11 items-center justify-center rounded-full border border-line/70 bg-card text-ink shadow-md transition hover:bg-high disabled:opacity-40';

/**
 * Interactive neighborhood map (pan, zoom, pins) drawn by the app itself. The
 * page CSP allows no external tile host, so there is no street imagery. Pins
 * stand on published neighborhood centers, never on a person's location.
 */
export function NeighborhoodMap({
  neighborhoods,
  posts,
  selectedNeighborhoodId,
  focusNeighborhoodId,
  onSelectNeighborhood,
  onOpenPost,
}: {
  neighborhoods: Neighborhood[];
  posts: RequestPost[];
  /** Where distances are measured from. */
  selectedNeighborhoodId: string;
  /** Where the map looks. */
  focusNeighborhoodId: string;
  onSelectNeighborhood: (id: string) => void;
  onOpenPost: (post: RequestPost) => void;
}) {
  const places = useMemo(() => {
    const grouped = new Map<string, RequestPost[]>();
    for (const post of posts) {
      const id = post.neighborhood?.id;
      if (id) grouped.set(id, [...(grouped.get(id) ?? []), post]);
    }
    return neighborhoods.flatMap((row): Place[] =>
      row.centroidLat === null || row.centroidLng === null
        ? []
        : [
            {
              row,
              lat: row.centroidLat,
              point: project(row.centroidLat, row.centroidLng),
              posts: grouped.get(row.id) ?? [],
            },
          ],
    );
  }, [neighborhoods, posts]);

  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [camera, setCamera] = useState<Camera | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const travel = useRef(0);

  const home = places.find((place) => place.row.id === focusNeighborhoodId) ?? places[0];
  const hasPlaces = places.length > 0;
  const homeX = home?.point.x;
  const homeY = home?.point.y;

  const compact = size.width < COMPACT_WIDTH;
  const measured = size.width > 0;
  const recenter = useCallback(() => {
    if (!measured || homeX === undefined || homeY === undefined) return;
    setCamera({
      center: { x: homeX, y: homeY },
      zoom: compact ? DEFAULT_ZOOM - 1 : DEFAULT_ZOOM,
    });
  }, [measured, compact, homeX, homeY]);

  useEffect(recenter, [recenter]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    // Ctrl + wheel and trackpad pinch zoom; a plain wheel keeps scrolling the
    // page. React's wheel listener is passive, so this one is attached by hand.
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const dx = event.clientX - box.left - box.width / 2;
      const dy = event.clientY - box.top - box.height / 2;
      const delta = Math.max(-1, Math.min(1, -event.deltaY * 0.01));
      setCamera((current) => current && zoomAround(current, current.zoom + delta, dx, dy));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', onWheel);
    };
  }, [hasPlaces]);

  if (!hasPlaces) {
    return (
      <Notice tone="neutral" icon="map" className="self-start">
        لا توجد إحداثيات مركزية منشورة لهذه الأحياء؛ لا نرسم مواقع تخمينية.
      </Notice>
    );
  }

  const zoomBy = (delta: number) =>
    setCamera((current) => current && zoomAround(current, current.zoom + delta));

  const onPointerDown = (event: React.PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.current.size === 0) {
      dragged.current = false;
      travel.current = 0;
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    const next = { x: event.clientX, y: event.clientY };
    const dx = next.x - last.x;
    const dy = next.y - last.y;
    travel.current += Math.hypot(dx, dy);
    if (!dragged.current && travel.current < DRAG_THRESHOLD) return;
    if (!dragged.current) {
      dragged.current = true;
      // Captured only once it is a drag, so a tap still reaches its pin.
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);
    if (!other) {
      setCamera((current) => current && panBy(current, -dx, -dy));
      return;
    }
    const before = Math.hypot(last.x - other.x, last.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    if (before < 1 || after < 1) return;
    const box = event.currentTarget.getBoundingClientRect();
    const midX = (next.x + other.x) / 2 - box.left - box.width / 2;
    const midY = (next.y + other.y) / 2 - box.top - box.height / 2;
    setCamera(
      (current) =>
        current &&
        zoomAround(
          panBy(current, -dx / 2, -dy / 2),
          current.zoom + Math.log2(after / before),
          midX,
          midY,
        ),
    );
  };

  const onPointerEnd = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.target !== event.currentTarget) return;
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [-PAN_STEP, 0],
      ArrowRight: [PAN_STEP, 0],
      ArrowUp: [0, -PAN_STEP],
      ArrowDown: [0, PAN_STEP],
    };
    if (pan[event.key]) {
      const [dx, dy] = pan[event.key];
      setCamera((current) => current && panBy(current, dx, dy));
    } else if (event.key === '+' || event.key === '=') {
      zoomBy(1);
    } else if (event.key === '-') {
      zoomBy(-1);
    } else {
      return;
    }
    event.preventDefault();
  };

  const view = camera && size.width > 0 ? camera : null;
  const toScreen = (point: Point) => ({
    left: (point.x - view!.center.x) * worldSize(view!.zoom) + size.width / 2,
    top: (point.y - view!.center.y) * worldSize(view!.zoom) + size.height / 2,
  });
  // Off-screen pins are not rendered, so the keyboard cannot land on them.
  const inView = (point: Point) => {
    const { left, top } = toScreen(point);
    return left > -20 && left < size.width + 20 && top > -20 && top < size.height + 20;
  };
  /** Selects a place and moves its pin above the preview card. */
  const activate = (place: Place) => {
    setActiveId(place.row.id);
    setIndex(0);
    setCamera(
      (current) =>
        current && {
          ...current,
          center: {
            x: place.point.x,
            y: place.point.y + (size.height * 0.2) / worldSize(current.zoom),
          },
        },
    );
  };
  const clustered = view !== null && view.zoom < CLUSTER_ZOOM;
  const cities = clustered ? [...new Set(places.map((place) => place.row.city))] : [];
  const grid = view && gridLines(view, size.width, size.height);
  const scale = view && scaleBar(latitudeAt(view.center.y), view.zoom);

  const mapped = places.reduce((sum, place) => sum + place.posts.length, 0);
  const unmapped = posts.length - mapped;
  const active = places.find((place) => place.row.id === activeId) ?? null;
  const activeIndex = active ? Math.min(index, Math.max(0, active.posts.length - 1)) : 0;
  const activePost = active?.posts[activeIndex];

  return (
    <div className="space-y-2">
      <div
        ref={container}
        dir="ltr"
        role="group"
        aria-label="خريطة الأحياء التفاعلية. الأسهم للتحريك، وزائد وناقص للتكبير والتصغير"
        data-testid="neighborhood-map"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerEnd}
        onClickCapture={(event) => {
          // The click that ends a drag must not press what is under it.
          if (!dragged.current) return;
          dragged.current = false;
          event.stopPropagation();
        }}
        className="relative h-[30rem] cursor-grab touch-none select-none overflow-clip rounded-3xl border border-line bg-low active:cursor-grabbing lg:h-[36rem]"
      >
        {view && grid && scale && (
          <>
            <svg aria-hidden="true" className="absolute inset-0 h-full w-full">
              {grid.xs.map((x) => (
                <line key={`x${x}`} x1={x} x2={x} y1={0} y2="100%" className="stroke-line/70" />
              ))}
              {grid.ys.map((y) => (
                <line key={`y${y}`} y1={y} y2={y} x1={0} x2="100%" className="stroke-line/70" />
              ))}
              {!clustered &&
                places.map((place) => {
                  const { left, top } = toScreen(place.point);
                  return (
                    <circle
                      key={place.row.id}
                      cx={left}
                      cy={top}
                      r={AREA_RADIUS_METERS / metersPerPixel(place.lat, view.zoom)}
                      strokeDasharray="5 5"
                      className={
                        place.row.id === selectedNeighborhoodId
                          ? 'fill-primary/20 stroke-primary'
                          : 'fill-primary/8 stroke-primary/45'
                      }
                    />
                  );
                })}
            </svg>

            {clustered
              ? cities.map((city) => {
                  const members = places.filter((place) => place.row.city === city);
                  const center = averagePoint(members);
                  const count = members.reduce((sum, place) => sum + place.posts.length, 0);
                  return (
                    <button
                      key={city}
                      type="button"
                      dir="rtl"
                      style={toScreen(center)}
                      onClick={() => setCamera({ center, zoom: DEFAULT_ZOOM - 1 })}
                      aria-label={`${city}: ${count} طلب. تكبير الخريطة`}
                      className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-card bg-primary-fill px-3 py-1.5 text-sm font-bold text-white shadow-lg"
                    >
                      {city}
                      <span className="rounded-full bg-black/25 px-1.5 text-xs">{count}</span>
                    </button>
                  );
                })
              : places.filter((place) => inView(place.point)).map((place) => {
                  const count = place.posts.length;
                  const urgent = place.posts.some((post) => post.urgent);
                  const isActive = place.row.id === activeId;
                  // Dozens of names overlap in a city center: places without
                  // requests show theirs only when zoomed in.
                  const named =
                    count > 0 ||
                    isActive ||
                    place.row.id === selectedNeighborhoodId ||
                    view.zoom >= NAMES_ZOOM;
                  return (
                    <button
                      key={place.row.id}
                      type="button"
                      dir="rtl"
                      data-testid="map-pin"
                      style={toScreen(place.point)}
                      onClick={() => activate(place)}
                      aria-pressed={isActive}
                      title={place.row.name}
                      aria-label={`${place.row.name}: ${count} طلب${urgent ? '، منها عاجل' : ''}`}
                      className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 rounded-xl p-1 ${
                        isActive ? 'z-20' : count > 0 ? 'z-10' : ''
                      }`}
                    >
                      <span
                        className={`flex items-center justify-center rounded-full border-2 border-card font-bold shadow-md ${
                          count === 0
                            ? 'h-6 w-6 bg-high text-ink-2'
                            : urgent
                              ? 'h-10 min-w-10 bg-gold px-1 text-sm text-on-gold'
                              : 'h-10 min-w-10 bg-primary-fill px-1 text-sm text-white'
                        } ${isActive ? 'ring-3 ring-primary' : ''}`}
                      >
                        {count > 0 ? count : <Icon name="location_on" className="text-sm leading-none" />}
                      </span>
                      {named && (
                        <span className="whitespace-nowrap rounded-full bg-card/95 px-2 py-0.5 text-[11px] font-semibold text-ink shadow-sm">
                          {place.row.id === selectedNeighborhoodId && '★ '}
                          {place.row.name}
                        </span>
                      )}
                    </button>
                  );
                })}

            <div aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 z-10">
              <span dir="rtl" className="block text-[11px] font-semibold text-ink-2">
                {scale.label}
              </span>
              <span
                className="block h-1.5 border-x-2 border-b-2 border-ink-2"
                style={{ width: scale.width }}
              />
            </div>
          </>
        )}

        <p
          dir="rtl"
          role="status"
          className="pointer-events-none absolute right-3 top-3 z-20 max-w-[70%] rounded-full border border-line/70 bg-card px-3 py-1.5 text-xs font-semibold text-ink shadow-md"
        >
          {mapped} طلب على الخريطة
          {unmapped > 0 && ` • ${unmapped} بلا حي محدد`}
        </p>

        <div className="absolute left-3 top-3 z-20 flex flex-col gap-2">
          <button
            type="button"
            className={controlClass}
            aria-label="تكبير"
            disabled={!view || view.zoom >= MAX_ZOOM}
            onClick={() => zoomBy(1)}
          >
            <Icon name="add" />
          </button>
          <button
            type="button"
            className={controlClass}
            aria-label="تصغير"
            disabled={!view || view.zoom <= MIN_ZOOM}
            onClick={() => zoomBy(-1)}
          >
            <Icon name="remove" />
          </button>
          <button
            type="button"
            className={controlClass}
            aria-label="إعادة التمركز على الحي"
            title="إعادة التمركز على الحي"
            onClick={recenter}
          >
            <Icon name="home_pin" />
          </button>
        </div>

        {active && (
          <section
            dir="rtl"
            data-testid="map-preview"
            aria-label={`طلبات ${active.row.name}`}
            onPointerDown={(event) => event.stopPropagation()}
            className="absolute inset-x-3 bottom-3 z-30 cursor-auto select-text rounded-2xl border border-line bg-card p-4 shadow-xl sm:left-auto sm:w-96"
          >
            <div className="flex items-center gap-2">
              <Icon name="location_on" className="fill text-xl leading-none text-primary" />
              <h3 className="min-w-0 flex-1 truncate text-sm font-bold text-ink">
                {active.row.name} — {active.row.city}
              </h3>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                aria-label="إغلاق المعاينة"
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink-2 hover:bg-high"
              >
                <Icon name="close" className="text-xl leading-none" />
              </button>
            </div>

            {activePost ? (
              <>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activePost.urgent && (
                    <Pill tone="urgent" icon="priority_high">
                      عاجل
                    </Pill>
                  )}
                  <Pill icon={postCategoryIcon(activePost)}>{postCategoryLabel(activePost)}</Pill>
                  <Pill tone="neutral">{DISTANCE_BAND_LABELS[activePost.distanceBand]}</Pill>
                </div>
                <p className="mt-2 line-clamp-2 font-bold leading-7 text-ink [overflow-wrap:anywhere]">
                  {postTitle(activePost)}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPost(activePost)}
                    className="btn btn-primary flex-1"
                  >
                    عرض الطلب
                  </button>
                  {active.posts.length > 1 && (
                    <>
                      <button
                        type="button"
                        aria-label="السابق"
                        disabled={activeIndex === 0}
                        onClick={() => setIndex(activeIndex - 1)}
                        className="btn btn-neutral !px-2.5"
                      >
                        <Icon name="chevron_right" />
                      </button>
                      <span className="text-xs text-ink-2">
                        {activeIndex + 1} من {active.posts.length}
                      </span>
                      <button
                        type="button"
                        aria-label="التالي"
                        disabled={activeIndex >= active.posts.length - 1}
                        onClick={() => setIndex(activeIndex + 1)}
                        className="btn btn-neutral !px-2.5"
                      >
                        <Icon name="chevron_left" />
                      </button>
                    </>
                  )}
                </div>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-2">لا توجد طلبات مطابقة في هذا الحي.</p>
            )}

            {active.row.id !== selectedNeighborhoodId && (
              <button
                type="button"
                onClick={() => onSelectNeighborhood(active.row.id)}
                className="mt-2 min-h-9 rounded-full px-2 text-[13px] font-bold text-primary hover:bg-primary/10"
              >
                احسب المسافات من هذا الحي
              </button>
            )}
          </section>
        )}
      </div>
      <p className="flex items-start gap-1.5 text-xs leading-5 text-ink-2">
        <Icon name="shield" className="text-base leading-5 text-primary" />
        تظهر الطلبات على مراكز الأحياء التقريبية فقط. لا نطلب موقعك ولا نعرض أي عنوان دقيق.
      </p>
    </div>
  );
}
