import { fail, readEnv } from "@/lib/env";
import { decodePolyline, measureRoute, type Point } from "@/lib/geo";
import { google, googleError, PLACE_FIELDS, toPlace } from "@/lib/google";

const MAX_THROUGH = 20;
// Metres from the middle of the road to the place. This reaches shops facing
// the road, but not those on the next street.
const MAX_OFF = 25;
const MAX_SEARCHES = 20;
const MAX_RESULTS = 60; // spare ones replace places the user already added

// Places where someone could have left something and staff can answer.
const SHOP_TYPES = [
  "store",
  "supermarket",
  "convenience_store",
  "restaurant",
  "cafe",
  "bakery",
  "pharmacy",
  "gas_station",
];
const NOT_SHOPS =
  /manufacturer|agency|office|service|contractor|planner|bank|atm|consultant|school/;

type Nearby = Parameters<typeof toPlace>[0] & {
  primaryType?: string;
  businessStatus?: string;
  userRatingCount?: number;
};

/** Finds shops right beside the route, best and most spread out first. */
async function shopsOnRoute(path: Point[], key: string) {
  const line = measureRoute(path);
  // Google's own "along route" search strays kilometres from the line, so
  // search small circles on the line and check every distance here.
  const searches = Math.max(
    1,
    Math.min(MAX_SEARCHES, Math.ceil(line.length / 200)),
  );
  const answers = await Promise.all(
    Array.from({ length: searches }, (_, i) => {
      const [longitude, latitude] = line.at(
        ((i + 0.5) / searches) * line.length,
      );
      return google(
        "https://places.googleapis.com/v1/places:searchNearby",
        key,
        [...PLACE_FIELDS, "primaryType", "businessStatus", "userRatingCount"]
          .map((f) => `places.${f}`)
          .join(),
        {
          includedTypes: SHOP_TYPES,
          maxResultCount: 20,
          regionCode: "IN",
          locationRestriction: {
            circle: { center: { latitude, longitude }, radius: 150 },
          },
        },
      );
    }),
  );

  const seen = new Set<string>();
  const left = answers
    .flatMap((a) => (a?.places ?? []) as Nearby[])
    .flatMap((p) => {
      const place = toPlace(p);
      if (!place || seen.has(place.id)) return [];
      seen.add(place.id);
      const { off, along } = line.locate(place.point);
      const shut = p.businessStatus && p.businessStatus !== "OPERATIONAL";
      if (off > MAX_OFF || shut || NOT_SHOPS.test(p.primaryType ?? ""))
        return [];
      // Prefer places right on the road that can be called and are busy.
      const score =
        ((place.phone ? 1 : 0.4) * Math.log10(10 + (p.userRatingCount ?? 0))) /
        (1 + off / MAX_OFF);
      return [{ place, along, score }];
    });

  // Take the best shop, then keep adding the one that best fills a gap.
  const picked: ((typeof left)[number] & { rank: number })[] = [];
  while (left.length && picked.length < MAX_RESULTS) {
    const value = (c: (typeof left)[number]) =>
      c.score *
      Math.min(line.length, ...picked.map((p) => Math.abs(p.along - c.along)));
    const best = left.reduce((a, b) => (value(b) > value(a) ? b : a));
    left.splice(left.indexOf(best), 1);
    picked.push({ ...best, rank: picked.length });
  }
  return picked
    .sort((a, b) => a.along - b.along)
    .map(({ place, rank }) => ({ ...place, rank }));
}

/** Turns a chosen place or pin into a Google waypoint. */
function waypoint(end: unknown) {
  const { placeId, pin } = (end ?? {}) as { placeId?: unknown; pin?: unknown };
  if (typeof placeId === "string" && placeId && placeId.length < 500)
    return { placeId };
  if (!Array.isArray(pin)) return null;
  const [longitude, latitude] = pin;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { location: { latLng: { latitude, longitude } } };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const origin = waypoint(body?.from);
  const destination = waypoint(body?.to);
  if (!origin || !destination)
    return fail("Choose a place or drop a pin for both From and To.", 400);

  // Places the user added and points they dragged the route to.
  const through = Array.isArray(body?.through)
    ? body.through.map((pin: unknown) => waypoint({ pin }))
    : [];
  if (through.length > MAX_THROUGH || through.includes(null))
    return fail(`Use at most ${MAX_THROUGH} places on one route.`, 400);

  const { values: env, problem } = readEnv("GOOGLE_MAPS_API_KEY");
  if (problem) return fail(problem, 500);
  const key = env.GOOGLE_MAPS_API_KEY;

  try {
    const routes = await google(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      key,
      "routes.polyline.encodedPolyline,routes.optimizedIntermediateWaypointIndex",
      {
        origin,
        destination,
        travelMode: "DRIVE",
        polylineQuality: "HIGH_QUALITY", // follows every bend of the road
        // Google puts the places in the shortest order.
        ...(through.length && {
          intermediates: through,
          optimizeWaypointOrder: true,
        }),
      },
    );
    const encodedPolyline = routes?.routes?.[0]?.polyline?.encodedPolyline;
    if (!encodedPolyline)
      return fail(
        "No road route found between these two points. Try different ones.",
        404,
      );

    const path = decodePolyline(encodedPolyline);
    if (path.length < 2)
      return fail("From and To are the same spot. Move one of them.", 400);
    const stops = await shopsOnRoute(path, key);

    if (!stops.length && !through.length)
      return fail("No places found along this route.", 404);

    return Response.json({ path, stops });
  } catch (err) {
    return fail(googleError(err), 502);
  }
}
