import type { NextRequest } from "next/server";
import { fail, readEnv } from "@/lib/env";

// Fetches the map picture here so the Google key stays on the server.
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const [lat, lng, zoom, w, h] = ["lat", "lng", "zoom", "w", "h"].map((k) =>
    q.get(k) ? Number(q.get(k)) : NaN,
  );
  const valid =
    Math.abs(lat) <= 85 &&
    Math.abs(lng) <= 180 &&
    [zoom, w, h].every(Number.isInteger) &&
    zoom >= 0 &&
    zoom <= 20 &&
    [w, h].every((n) => n >= 50 && n <= 640);
  if (!valid) return fail("Invalid map request.", 400);

  const { values: env, problem } = readEnv("GOOGLE_MAPS_API_KEY");
  if (problem) return fail(problem, 500);

  const params = new URLSearchParams({
    center: `${lat},${lng}`,
    zoom: String(zoom),
    size: `${w}x${h}`,
    scale: "2",
    key: env.GOOGLE_MAPS_API_KEY,
  });
  try {
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/staticmap?${params}`,
      { cache: "no-store", signal: AbortSignal.timeout(15_000) },
    );
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) {
      console.error("Static map error", res.status, await res.text());
      return fail("Enable the Maps Static API for your Google key.", 502);
    }
    return new Response(res.body, {
      headers: { "Content-Type": type, "Cache-Control": "no-store" },
    });
  } catch {
    return fail("Could not load the map.", 502);
  }
}
