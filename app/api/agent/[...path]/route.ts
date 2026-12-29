import { fail, readEnv } from "@/lib/env";

// The Sarvam SDK calls this route to begin a call. We swap in the real key and
// IDs here and return only Sarvam's one-time WebSocket URL to the browser.
export async function GET(request: Request) {
  // Audio settings the SDK asks for; anything else is ignored.
  const asked = new URL(request.url).searchParams;
  const query = new URLSearchParams({ interaction_type: "call" });
  for (const name of ["input_sample_rate", "output_sample_rate"]) {
    const value = asked.get(name) ?? "";
    if (/^\d{4,5}$/.test(value)) query.set(name, value);
  }

  const { values: env, problem } = readEnv(
    "SARVAM_API_KEY",
    "SARVAM_ORG_ID",
    "SARVAM_WORKSPACE_ID",
    "SARVAM_AGENT_ID",
  );
  if (problem) return fail(problem, 500);

  const ids = [
    env.SARVAM_ORG_ID,
    env.SARVAM_WORKSPACE_ID,
    env.SARVAM_AGENT_ID,
  ].map(encodeURIComponent);
  const url = `https://apps.sarvam.ai/api/app-runtime/orgs/${ids[0]}/workspaces/${ids[1]}/apps/${ids[2]}/url?${query}`;

  try {
    const res = await fetch(url, {
      headers: { "X-API-Key": env.SARVAM_API_KEY },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      console.error("Sarvam agent error", res.status, await res.text());
      if (res.status === 401 || res.status === 403)
        return fail(
          "Sarvam rejected the key. Use the API key from the voice agent dashboard (Settings > API Key).",
          502,
        );
      if (res.status === 404)
        return fail(
          "Sarvam could not find the agent. Check the org, workspace and agent IDs, and that the agent is committed.",
          502,
        );
      if (res.status === 402)
        return fail("Your Sarvam account is out of credits.", 502);
      if (res.status === 429)
        return fail("Sarvam is busy. Wait a minute and try again.", 502);
      return fail(`Sarvam could not start the call (${res.status}).`, 502);
    }
    const data = await res.json();
    if (!data?.url || !data?.reference_id)
      return fail(
        "Sarvam returned no call link. Commit a version of the agent in the dashboard first.",
        502,
      );
    return Response.json({ url: data.url, reference_id: data.reference_id });
  } catch {
    return fail("Could not reach Sarvam. Check your internet connection.", 502);
  }
}
