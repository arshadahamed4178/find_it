import "server-only";
import { readContacts } from "@/lib/contacts";
import type { CallMode } from "@/lib/stops";

/** Sarvam's limit for pay-as-you-go accounts. */
const MAX_LIVE_CALLS = 4;

/**
 * Who gets called. Only CALL_TEST_MODE=false may ring real places; anything
 * else, a typo included, rings the ticked contacts in test-numbers.json. The
 * page's debug mode can also switch real calls to contacts, never the reverse.
 */
export function phoneSettings(debug = false) {
  const read = (name: string) => process.env[name]?.trim() ?? "";
  const connection = read("SARVAM_CONNECTION_ID");
  const callerId = read("SARVAM_PHONE_NUMBER");
  const version = Number(read("SARVAM_AGENT_VERSION"));
  const forced = read("CALL_TEST_MODE").toLowerCase() !== "false";
  const live = !forced && !debug;
  // Without a number to call from, the user answers in the browser instead.
  const mode: CallMode =
    !connection && !callerId ? "practice" : live ? "live" : "test";

  const list =
    mode === "test" ? readContacts() : { contacts: [], problem: null };
  const testers = list.contacts.filter((c) => c.on);

  let problem: string | null = null;
  if (mode !== "practice") {
    if (!connection) problem = "Add SARVAM_CONNECTION_ID to .env.local.";
    else if (!callerId) problem = "Add SARVAM_PHONE_NUMBER to .env.local.";
    else if (!Number.isInteger(version) || version < 1)
      problem = "Add SARVAM_AGENT_VERSION to .env.local, for example 12.";
    else if (list.problem) problem = list.problem;
    else if (mode === "test" && !testers.length)
      problem = "Nobody to call yet. Tap \"Add contacts to call\" at the top, then add or tick someone.";
    else if (process.env.NODE_ENV === "production" && !read("APP_PASSWORD"))
      problem =
        "Set APP_PASSWORD first, so strangers cannot make calls with your credits.";
  }
  return {
    mode,
    forced, // the page cannot switch to real calls
    problem,
    connection,
    callerId,
    version,
    testers,
    lines: Math.min(
      MAX_LIVE_CALLS,
      mode === "test" ? testers.length : MAX_LIVE_CALLS,
    ),
  };
}
