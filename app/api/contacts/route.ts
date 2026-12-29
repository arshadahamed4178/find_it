import {
  contactId,
  IN_BROWSER,
  mask,
  MAX_CONTACTS,
  readContacts,
  toIndian,
  writeContacts,
} from "@/lib/contacts";
import { fail } from "@/lib/env";

/** Online without a password, anyone could open the page, so numbers are cut. */
const show = (phone: string) =>
  process.env.NODE_ENV === "production" && !process.env.APP_PASSWORD?.trim()
    ? mask(phone)
    : phone.replace(/^\+91(\d{5})/, "$1 ");

/** Lists or changes the people who ring in debug mode. */
export async function POST(request: Request) {
  // Other websites cannot send JSON here, so they cannot add numbers.
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    return fail("Send JSON.", 415);
  const body = await request.json().catch(() => null);
  const stored = await readContacts();
  // Never write over a file that could not be read.
  if (stored.problem) return fail(stored.problem, 500);
  let { contacts } = stored;
  let skipped = 0;

  if (body?.op === "add") {
    const people: unknown[] = Array.isArray(body.people) ? body.people : [];
    for (const person of people.slice(0, MAX_CONTACTS)) {
      const { name, phone } = (person ?? {}) as Record<string, unknown>;
      const number = toIndian(String(phone ?? ""));
      const label = String(name ?? "")
        .trim()
        .slice(0, 40);
      const known = contacts.find((c) => c.phone === number);
      if (known) {
        known.on = true;
        known.name = label || known.name;
      } else if (number && contacts.length < MAX_CONTACTS)
        contacts.push({ name: label, phone: number, on: true });
      else skipped++;
    }
    if (skipped === people.length)
      return fail(
        contacts.length >= MAX_CONTACTS
          ? `You can keep up to ${MAX_CONTACTS} contacts.`
          : "Enter a 10-digit Indian phone number.",
        400,
      );
  } else if (body?.op === "remove")
    contacts = contacts.filter((c) => contactId(c.phone) !== body.id);
  else if (body?.op === "pick")
    contacts = contacts.map((c) =>
      contactId(c.phone) === body.id ? { ...c, on: body.on === true } : c,
    );
  else if (body?.op !== "list") return fail("Unknown request.", 400);

  if (body.op !== "list") {
    const problem = await writeContacts(contacts);
    if (problem) return fail(problem, 500);
  }

  return Response.json(
    {
      skipped,
      inBrowser: IN_BROWSER,
      contacts: contacts.map((c) => ({
        id: contactId(c.phone),
        name: c.name,
        number: show(c.phone),
        on: c.on,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
