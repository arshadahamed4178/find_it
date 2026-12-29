import { fail, readEnv } from "@/lib/env";
import { google, googleError } from "@/lib/google";

type Suggestion = {
  placePrediction?: { placeId?: string; text?: { text?: string } };
};

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const input = typeof body?.input === "string" ? body.input.trim() : "";
  if (input.length < 3 || input.length > 200)
    return Response.json({ places: [] });

  const [longitude, latitude] = Array.isArray(body?.near) ? body.near : [];
  const near =
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180;

  const { values: env, problem } = readEnv("GOOGLE_MAPS_API_KEY");
  if (problem) return fail(problem, 500);
  const search = async (extra?: object) => {
    const data = await google(
      "https://places.googleapis.com/v1/places:autocomplete",
      env.GOOGLE_MAPS_API_KEY,
      "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text",
      { input, includedRegionCodes: ["in"], ...extra },
    );
    return ((data?.suggestions ?? []) as Suggestion[]).flatMap(
      ({ placePrediction: p }) =>
        p?.placeId && p.text?.text
          ? [{ placeId: p.placeId, text: p.text.text }]
          : [],
    );
  };
  try {
    // Google's own "near here" hint is weak, so look within 20 km first and
    // then add matches from the rest of India.
    const circle = { center: { latitude, longitude }, radius: 20_000 };
    const [close, all] = await Promise.all([
      near ? search({ locationRestriction: { circle } }) : [],
      search(near ? { locationBias: { circle } } : {}),
    ]);
    const places = [...close.slice(0, 3), ...all]
      .filter((a, n, list) => list.findIndex((b) => b.placeId === a.placeId) === n)
      .slice(0, 6);
    return Response.json({ places });
  } catch (err) {
    return fail(googleError(err), 502);
  }
}
