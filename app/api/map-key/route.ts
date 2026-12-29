import { fail } from "@/lib/env";

// Google's interactive map runs in the browser, so it needs a key there. On
// this computer it can share the main key. Once deployed, it only ever gets
// GOOGLE_MAPS_BROWSER_KEY, which must be a separate key limited to your site.
export async function POST() {
  const key =
    process.env.GOOGLE_MAPS_BROWSER_KEY?.trim() ||
    (process.env.NODE_ENV === "development" &&
      process.env.GOOGLE_MAPS_API_KEY?.trim());
  if (!key) return fail("The interactive map has no key.", 500);
  return Response.json({ key }, { headers: { "Cache-Control": "no-store" } });
}
