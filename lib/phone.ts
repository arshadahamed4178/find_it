import "server-only";
import type { CallMode } from "@/lib/stops";

/** Sarvam's limit for pay-as-you-go accounts. */
const MAX_LIVE_CALLS = 4;

/** An Indian number as +91..., or null when it is not a complete one. */
export function toIndian(value: string) {
  const digits = value.replace(/[^\d+]/g, "");
  const match = digits.match(/^(?:\+91|0091|91(?=\d{10}$)|0)?([1-9]\d{9})$/);
  return match ? `+91${match[1]}` : null;
}

/** Enough to recognise a number without showing it. */
export const mask = (phone: string) => `number ending ${phone.slice(-4)}`;

/**
 * Who gets called. Only CALL_TEST_MODE=false may ring real places; anything
 * else, a typo included, rings the numbers in TEST_PHONE_NUMBERS.
 */
export function phoneSettings() {
  const read = (name: string) => process.env[name]?.trim() ?? "";
  const connection = read("SARVAM_CONNECTION_ID");
  const callerId = read("SARVAM_PHONE_NUMBER");
  const version = Number(read("SARVAM_AGENT_VERSION"));
  const live = read("CALL_TEST_MODE").toLowerCase() === "false";
  // Without a number to call from, the user answers in the browser instead.
  const mode: CallMode =
    !connection && !callerId ? "practice" : live ? "live" : "test";

  const entries = read("TEST_PHONE_NUMBERS")
    .split(/[,;\n]/)
    .filter((n) => n.trim());
  const numbers = entries.map(toIndian);
  const bad = numbers.indexOf(null);
  const testNumbers = [...new Set(numbers.filter((n) => n !== null))];

  let problem: string | null = null;
  if (mode !== "practice") {
    if (!connection) problem = "Add SARVAM_CONNECTION_ID to .env.local.";
    else if (!callerId) problem = "Add SARVAM_PHONE_NUMBER to .env.local.";
    else if (!Number.isInteger(version) || version < 1)
      problem = "Add SARVAM_AGENT_VERSION to .env.local, for example 11.";
    else if (mode === "test" && bad !== -1)
      problem = `Number ${bad + 1} in TEST_PHONE_NUMBERS is not a 10-digit Indian number.`;
    else if (mode === "test" && !testNumbers.length)
      problem = "Add your own numbers to TEST_PHONE_NUMBERS in .env.local.";
    else if (process.env.NODE_ENV === "production" && !read("APP_PASSWORD"))
      problem =
        "Set APP_PASSWORD first, so strangers cannot make calls with your credits.";
  }
  return {
    mode,
    problem,
    connection,
    callerId,
    version,
    testNumbers,
    lines: Math.min(
      MAX_LIVE_CALLS,
      mode === "test" ? testNumbers.length : MAX_LIVE_CALLS,
    ),
  };
}
