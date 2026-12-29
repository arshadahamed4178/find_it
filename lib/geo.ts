/** [longitude, latitude] */
export type Point = [number, number];

export function decodePolyline(encoded: string): Point[] {
  const points: Point[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let shift = 0;
    let value = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(i++) - 63;
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (i < encoded.length) {
    lat += next();
    lng += next();
    points.push([lng / 1e5, lat / 1e5]);
  }
  return points;
}

/** Measures along a route, in metres. */
export function measureRoute(path: Point[]) {
  const kx = 111_320 * Math.cos((path[0][1] * Math.PI) / 180);
  const flat = path.map(([lng, lat]) => [lng * kx, lat * 110_574]);
  const upTo = [0]; // distance from the start to each point
  for (let i = 1; i < flat.length; i++)
    upTo.push(
      upTo[i - 1] +
        Math.hypot(flat[i][0] - flat[i - 1][0], flat[i][1] - flat[i - 1][1]),
    );
  const length = upTo[upTo.length - 1];

  return {
    length,
    /** The spot this many metres from the start. */
    at(metres: number): Point {
      const i = upTo.findIndex((d, n) => n > 0 && d >= metres);
      if (i < 1) return path[path.length - 1];
      const t = (metres - upTo[i - 1]) / (upTo[i] - upTo[i - 1] || 1);
      const [a, b] = [path[i - 1], path[i]];
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    },
    /** How far a place is from the line, and how far along the line it is. */
    locate([lng, lat]: Point) {
      const [x, y] = [lng * kx, lat * 110_574];
      let best = { off: Infinity, along: 0 };
      for (let i = 1; i < flat.length; i++) {
        const [ax, ay] = flat[i - 1];
        const [dx, dy] = [flat[i][0] - ax, flat[i][1] - ay];
        const square = dx * dx + dy * dy || 1;
        const t = Math.max(
          0,
          Math.min(1, ((x - ax) * dx + (y - ay) * dy) / square),
        );
        const off = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        if (off < best.off)
          best = { off, along: upTo[i - 1] + t * Math.sqrt(square) };
      }
      return best;
    },
  };
}

/** Web Mercator position in pixels at zoom 0, the projection Google Maps uses. */
const world = ([lng, lat]: Point): Point => [
  ((lng + 180) / 360) * 256,
  (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) * 256,
];

const unworld = ([x, y]: Point): Point => [
  (x / 256) * 360 - 180,
  (Math.atan(Math.sinh((0.5 - y / 256) * 2 * Math.PI)) * 180) / Math.PI,
];

/** `zoom` can be a fraction: one screen pixel is 1 / 2^zoom world pixels. */
export type View = { center: Point; zoom: number };

/** One Google map image: its middle, whole-number zoom and size. */
export type Layer = View & { w: number; h: number; src: string };

const MAX_IMAGE = 640; // Google's largest side
export const clampZoom = (zoom: number) => Math.max(3, Math.min(20, zoom));

function layer(center: Point, zoom: number, w: number, h: number): Layer {
  const query = new URLSearchParams({
    lat: center[1].toFixed(6),
    lng: center[0].toFixed(6),
    zoom: String(zoom),
    w: String(w),
    h: String(h),
  });
  return { center, zoom, w, h, src: `/api/map?${query}` };
}

/** The sharpest single image that fills the screen for a view. */
export function sharpLayer(
  { center, zoom }: View,
  width: number,
  height: number,
) {
  const stretch = Math.max(1, width / MAX_IMAGE, height / MAX_IMAGE);
  const whole = Math.max(0, Math.floor(zoom - Math.log2(stretch) + 1e-9));
  const scale = 2 ** (zoom - whole);
  const side = (n: number) =>
    Math.max(50, Math.min(MAX_IMAGE, Math.ceil(n / scale)));
  return layer(center, whole, side(width), side(height));
}

/** Zooms out slightly to where Google's image needs the least stretching. */
export function crispView(view: View, width: number, height: number): View {
  const extra = Math.log2(Math.max(1, width / MAX_IMAGE, height / MAX_IMAGE));
  return { ...view, zoom: Math.floor(view.zoom - extra + 1e-9) + extra };
}

/** A blurrier image of a much wider area, shown while a sharp one loads. */
export const wideLayer = (sharp: Layer) =>
  layer(sharp.center, Math.max(0, sharp.zoom - 2), MAX_IMAGE, MAX_IMAGE);

/** The closest view that shows every point. */
export function fitView(points: Point[], width: number, height: number): View {
  const pixels = points.map(world);
  const xs = pixels.map((p) => p[0]);
  const ys = pixels.map((p) => p[1]);
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
  const room = (size: number, span: number) =>
    Math.log2((size * 0.76) / Math.max(span, 1e-9));
  const zoom = Math.min(room(width, maxX - minX), room(height, maxY - minY));
  return {
    center: unworld([(minX + maxX) / 2, (minY + maxY) / 2]),
    zoom: Math.max(3, Math.min(17, zoom)),
  };
}

/** Converts between places and screen pixels for a view. */
export function projection(
  { center, zoom }: View,
  width: number,
  height: number,
) {
  const scale = 2 ** zoom;
  const [cx, cy] = world(center);
  return {
    project: (p: Point): Point => {
      const [x, y] = world(p);
      return [(x - cx) * scale + width / 2, (y - cy) * scale + height / 2];
    },
    unproject: ([x, y]: Point): Point =>
      unworld([(x - width / 2) / scale + cx, (y - height / 2) / scale + cy]),
  };
}

/** Moves the map so the place at screen point `a` ends up at `b`. */
export function moveView(
  view: View,
  a: Point,
  b: Point,
  zoom: number,
  width: number,
  height: number,
): View {
  const next = clampZoom(zoom);
  const [x, y] = world(projection(view, width, height).unproject(a));
  const [lng, lat] = unworld([
    x - (b[0] - width / 2) / 2 ** next,
    y - (b[1] - height / 2) / 2 ** next,
  ]);
  return {
    center: [
      Math.max(-179.9, Math.min(179.9, lng)),
      Math.max(-84, Math.min(84, lat)),
    ],
    zoom: next,
  };
}
