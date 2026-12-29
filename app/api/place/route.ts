import { fail, readEnv } from "@/lib/env";
import { google, googleError, PLACE_FIELDS, toPlace } from "@/lib/google";

/** Looks up one place the user says they visited. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id: unknown = body?.placeId;
  if (typeof id !== "string" || !/^[\w-]{5,300}$/.test(id))
    return fail("Choose a place from the suggestions.", 400);

  const { values: env, problem } = readEnv("GOOGLE_MAPS_API_KEY");
  if (problem) return fail(problem, 500);
  try {
    const place = toPlace(
      await google(
        `https://places.googleapis.com/v1/places/${id}`,
        env.GOOGLE_MAPS_API_KEY,
        PLACE_FIELDS.join(),
      ),
    );
    return place
      ? Response.json({ place })
      : fail("Google has no location for that place.", 404);
  } catch (err) {
    return fail(googleError(err), 502);
  }
}
