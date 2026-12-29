import { fail, readEnv } from "@/lib/env";
import {
  analytics,
  INTERACTION_ID,
  KeyRefused,
  readResult,
  SARVAM_ENV,
} from "@/lib/sarvam";

const DAY = 86_400_000;

type Attempt = {
  interaction_id?: string;
  connectivity_status?: string;
  ended_by?: string;
  duration_in_seconds?: number;
};

/** Where one phone call has got to. The page asks every few seconds. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id: unknown = body?.attemptId;
  if (typeof id !== "string" || !/^[\w-]{8,100}$/.test(id))
    return fail("Sarvam gave no valid ID for this call.", 400);
  const { values: env, problem } = readEnv(...SARVAM_ENV);
  if (problem) return fail(problem, 500);

  const now = Date.now();
  const since = Number(body?.since) || now;
  const query = new URLSearchParams({
    start_datetime: new Date(
      Math.max(Math.min(since, now) - 300_000, now - 7 * DAY),
    ).toISOString(),
    // Changes every time, which also avoids Sarvam's one-minute cache.
    end_datetime: new Date(now + 60_000).toISOString(),
    limit: "1",
    filter_conditions: JSON.stringify([
      { field: "attempt_id", operator: "equals", value: id },
    ]),
  });

  try {
    const page = await analytics(env, `attempts?${query}`);
    const attempt: Attempt | undefined = page?.items?.[0];
    // Sarvam lists a call once it is over.
    if (!attempt?.connectivity_status)
      return Response.json({ state: "calling" });
    if (
      ["busy", "no_answer"].includes(attempt.connectivity_status) ||
      attempt.ended_by === "VOICEMAIL"
    )
      return Response.json({ state: "noanswer" });
    if (attempt.connectivity_status !== "connected")
      return Response.json({ state: "failed" });

    const seconds = Math.round(attempt.duration_in_seconds ?? 0);
    const interaction = attempt.interaction_id ?? "";
    const result = INTERACTION_ID.test(interaction)
      ? await readResult(env, interaction)
      : null;
    const interactionId = INTERACTION_ID.test(interaction)
      ? interaction
      : undefined;
    return Response.json(
      result
        ? { state: "done", seconds, interactionId, ...result }
        : { state: "checking", interactionId },
    );
  } catch (err) {
    return fail(
      err instanceof KeyRefused
        ? err.message
        : "Could not check the call with Sarvam.",
      502,
    );
  }
}
