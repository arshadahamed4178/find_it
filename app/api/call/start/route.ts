import { fail } from "@/lib/env";
import { agentVariables } from "@/lib/sarvam";

/** Prepares the agent's input variables for a call in the browser. */
export async function POST(request: Request) {
  const variables = agentVariables(await request.json().catch(() => null));
  return variables
    ? Response.json({ variables })
    : fail("Enter the item you lost.", 400);
}
