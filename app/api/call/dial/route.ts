import { LANGUAGES, type Language } from "@/lib/agent";
import { mask, toIndian } from "@/lib/contacts";
import { fail, readEnv } from "@/lib/env";
import { google, googleError } from "@/lib/google";
import { greeting } from "@/lib/greetings";
import { isHelpline } from "@/lib/helpline";
import { phoneSettings } from "@/lib/phone";
import { agentVariables, SARVAM_ENV } from "@/lib/sarvam";

// Real places are only rung between 9 AM and 9 PM, India time.
const OPENS = 9;
const CLOSES = 21;

/** An error the page handles for one place, without stopping the search. */
const skip = (code: "nophone" | "busy", error: string) =>
  Response.json({ code, error }, { status: 409 });

/**
 * Rings one place, or one of your contacts in debug mode. The page never
 * sends a phone number: this route alone decides who is called.
 */
export async function POST(request: Request) {
  // Other websites cannot send JSON here, so they cannot start calls.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return fail("Send JSON.", 415);
  const body = await request.json().catch(() => null);

  const phone = await phoneSettings(body?.mode === "test");
  if (phone.problem) return fail(phone.problem, 500);
  if (phone.mode === "practice" || body?.mode !== phone.mode)
    return fail("The calling mode has changed. Refresh the page.", 409);

  const variables = agentVariables(body);
  if (!variables) return fail("Enter the item you lost.", 400);
  if (!Object.hasOwn(LANGUAGES, String(body?.language)))
    return fail("Choose a language from the list.", 400);
  const language = body.language as Language;

  const { values: env, problem } = readEnv(...SARVAM_ENV);
  if (problem) return fail(problem, 500);

  let to: string | null;
  let who = "";
  if (phone.mode === "test") {
    const index = Number(body?.testIndex);
    const tester = phone.testers[Number.isInteger(index) ? index : 0];
    if (!tester)
      return fail("The contacts you added have changed. Refresh.", 409);
    to = tester.phone;
    who = `${tester.name || "your contact"}, `;
  } else {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        hour: "numeric",
        hourCycle: "h23",
        timeZone: "Asia/Kolkata",
      }).format(new Date()),
    );
    if (hour < OPENS || hour >= CLOSES)
      return fail("Real places are only called from 9 AM to 9 PM.", 403);
    // Look the number up again here instead of trusting the page.
    const id: unknown = body?.placeId;
    if (typeof id !== "string" || !/^[\w-]{5,300}$/.test(id))
      return skip("nophone", "This place has no phone number.");
    const maps = readEnv("GOOGLE_MAPS_API_KEY");
    if (maps.problem) return fail(maps.problem, 500);
    try {
      const place = await google(
        `https://places.googleapis.com/v1/places/${id}`,
        maps.values.GOOGLE_MAPS_API_KEY,
        "internationalPhoneNumber",
      );
      const number = String(place?.internationalPhoneNumber ?? "");
      to = isHelpline(number) ? null : toIndian(number);
    } catch (err) {
      return fail(googleError(err), 502);
    }
    if (!to) return skip("nophone", "This place has no phone number.");
  }

  let res: Response;
  try {
    res = await fetch(
      `https://apps.sarvam.ai/api/outbounds/v1/orgs/${encodeURIComponent(env.SARVAM_ORG_ID)}/workspaces/${encodeURIComponent(env.SARVAM_WORKSPACE_ID)}/outbounds`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": env.SARVAM_API_KEY,
        },
        body: JSON.stringify({
          app_config: {
            app_id: env.SARVAM_AGENT_ID,
            app_version: phone.version,
            app_type: "agent",
            connection_config: {
              connection_id: phone.connection,
              agent_phone_number: phone.callerId,
            },
            agent_variables: variables,
            app_overrides: {
              initial_language_name: language,
              initial_bot_message: greeting(language, variables.place_name),
            },
          },
          user_config: { user_phone_number: to },
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch {
    // It may still ring, so never dial again by itself after this.
    return fail(
      "Sarvam did not confirm the call, so calling has stopped. The phone may still ring.",
      502,
    );
  }

  const data = await res.json().catch(() => null);
  if (res.ok && typeof data?.attempt_id === "string")
    return Response.json({
      attemptId: data.attempt_id,
      dialed: who + mask(to),
    });

  const reason = String(
    data?.error?.data?.details ?? data?.error?.message ?? data?.detail ?? "",
  )
    .replace(/\+?\d{10,}/g, "(number)")
    .slice(0, 200);
  console.error("Sarvam refused a call", res.status, reason);
  if (res.status === 429) return skip("busy", "All lines are busy.");
  if (res.status === 401 || res.status === 403)
    return fail("Sarvam did not let this key make phone calls.", 502);
  return fail(
    `Sarvam refused the call (${res.status})${reason ? `: ${reason}` : "."}`,
    502,
  );
}
