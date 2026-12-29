import "server-only";
import type { Line, Result } from "@/lib/agent";

const RESULTS = { found: "match", not_found: "notfound" } as const;
export const SARVAM_ENV = [
  "SARVAM_API_KEY",
  "SARVAM_ORG_ID",
  "SARVAM_WORKSPACE_ID",
  "SARVAM_AGENT_ID",
] as const;
export type SarvamEnv = Record<(typeof SARVAM_ENV)[number], string>;

// Sarvam's ids look like 20261226/959097b7-21:55:38-aw1dcb89
export const INTERACTION_ID = /^\d{8}\/[\w:.-]{1,100}$/;

/** Sarvam refused the key, so trying again will not help. */
export class KeyRefused extends Error {}

// Braces and @ are removed because the agent's prompt uses them for its own
// variables.
const tidy = (value: unknown, max: number) =>
  typeof value === "string"
    ? value
        .replace(/[\p{Cc}{}<>@`]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, max)
    : "";

/** Builds the agent's input variables, or null when no item was given. */
export function agentVariables(
  body: Record<string, unknown> | null | undefined,
) {
  const objects = tidy(body?.objects, 80);
  if (!objects) return null;
  return {
    objects,
    place_name: tidy(body?.placeName, 100) || "the place",
    description: tidy(body?.description, 200) || "no extra details",
    additional_notes: tidy(body?.notes, 200) || "none",
  };
}

export async function fetchAnalytics(
  env: SarvamEnv,
  path: string,
  timeout = 8_000,
) {
  const res = await fetch(
    [
      "https://apps.sarvam.ai/api/analytics/v1",
      encodeURIComponent(env.SARVAM_ORG_ID),
      encodeURIComponent(env.SARVAM_WORKSPACE_ID),
      encodeURIComponent(env.SARVAM_AGENT_ID),
      path,
    ].join("/"),
    {
      headers: { "X-API-Key": env.SARVAM_API_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    },
  );
  if (res.status === 401 || res.status === 403) {
    console.error("Sarvam analytics refused the key", res.status);
    throw new KeyRefused("Sarvam did not let this key read the call result.");
  }
  return res;
}

/** Reads from Sarvam's analytics; null means nothing is there yet. */
export async function analytics(env: SarvamEnv, path: string) {
  const res = await fetchAnalytics(env, path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Sarvam analytics error ${res.status}`);
  return res.json();
}

type Trace = {
  lifecycle_events?: {
    event_type?: string;
    input?: {
      on_end_input?: {
        interaction_transcript?: {
          interaction_transcript?: {
            role?: string;
            indic_text?: string;
            en_text?: string;
          }[];
        };
      };
    } | null;
    output?: Record<string, unknown> | null;
  }[];
};

const text = (value: unknown) =>
  typeof value === "string" ? value.trim().slice(0, 200) : "";

/**
 * The agent's decision and the transcript. Sarvam fills the output variables
 * shortly after a call ends; until then this returns null.
 */
export async function readResult(
  env: SarvamEnv,
  interactionId: string,
): Promise<Result | null> {
  const trace: Trace | null = await analytics(
    env,
    `traces/${encodeURIComponent(interactionId)}`,
  );
  const events = trace?.lifecycle_events ?? [];
  const analysis = events.find(
    (e) => e.event_type === "ServerPostInteractionLLMEvent",
  );
  if (!analysis) return null;
  const { result, where_found, who_has_it, notes_from_shop } =
    analysis.output ?? {};
  const said = events.flatMap(
    (e) =>
      e.input?.on_end_input?.interaction_transcript?.interaction_transcript ??
      [],
  );
  return {
    lines: said.flatMap((t): Line[] => {
      const words = String(t.indic_text || t.en_text || "").trim();
      return words
        ? [{ role: t.role === "agent" ? "agent" : "shop", text: words }]
        : [];
    }),
    result: RESULTS[String(result) as keyof typeof RESULTS] ?? "unclear",
    whereFound: text(where_found),
    whoHasIt: text(who_has_it),
    notes: text(notes_from_shop),
  };
}
