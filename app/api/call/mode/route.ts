import { phoneSettings } from "@/lib/phone";

/** Tells the page who will be called, without revealing any number. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const wanted = body?.debug !== false;
  const { mode, forced, problem, lines, testers } = await phoneSettings(wanted);
  return Response.json(
    {
      mode,
      forced,
      debug: forced || wanted,
      problem,
      lines,
      testNumbers: testers.length,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
