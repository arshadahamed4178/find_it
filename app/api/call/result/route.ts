import { fail, readEnv } from "@/lib/env";
import {
  INTERACTION_ID,
  KeyRefused,
  readResult,
  SARVAM_ENV,
} from "@/lib/sarvam";

export const maxDuration = 45;

const WAIT_MS = 25_000;

/** Waits for the agent's decision after a call in the browser. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id: unknown = body?.interactionId;
  if (typeof id !== "string" || !INTERACTION_ID.test(id))
    return fail("Sarvam gave no valid ID for this call.", 400);

  const { values: env, problem } = readEnv(...SARVAM_ENV);
  if (problem) return fail(problem, 500);

  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    try {
      const result = await readResult(env, id);
      if (result) return Response.json(result);
    } catch (err) {
      if (err instanceof KeyRefused) return fail(err.message, 502);
      // A slow or failed check: try again until the deadline.
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  return fail("Sarvam has not sent the call result yet.", 504);
}
