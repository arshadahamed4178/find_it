import { phoneSettings } from "@/lib/phone";

/** Tells the page who will be called, without revealing any number. */
export async function POST() {
  const { mode, problem, lines, testNumbers } = phoneSettings();
  return Response.json(
    { mode, problem, lines, testNumbers: testNumbers.length },
    { headers: { "Cache-Control": "no-store" } },
  );
}
