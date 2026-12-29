import { fail, readEnv } from "@/lib/env";
import {
  fetchAnalytics,
  INTERACTION_ID,
  KeyRefused,
  SARVAM_ENV,
} from "@/lib/sarvam";

export const maxDuration = 60;

/** Passes on the recording of a finished call, so the key stays here. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id: unknown = body?.interactionId;
  if (typeof id !== "string" || !INTERACTION_ID.test(id))
    return fail("Sarvam gave no valid ID for this call.", 400);
  const { values: env, problem } = readEnv(...SARVAM_ENV);
  if (problem) return fail(problem, 500);
  try {
    const res = await fetchAnalytics(
      env,
      `recordings/${encodeURIComponent(id)}`,
      50_000,
    );
    if (res.status === 404) return fail("No recording yet.", 404);
    if (!res.ok) throw new Error(`Sarvam recording error ${res.status}`);
    return new Response(res.body, {
      headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" },
    });
  } catch (err) {
    return fail(
      err instanceof KeyRefused
        ? "Sarvam did not let this key read recordings."
        : "Could not load the recording from Sarvam.",
      502,
    );
  }
}
