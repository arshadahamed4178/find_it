import "server-only";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import { mask, toIndian } from "@/lib/contact-file";

export { mask, toIndian };

export const MAX_CONTACTS = 50;

/** Someone who agreed to be called while testing. Only ticked ones ring. */
export type Contact = { name: string; phone: string; on: boolean };

/**
 * Vercel cannot save files, so there each visitor's contacts stay in their own
 * browser, in a cookie that scripts on the page cannot read.
 */
export const IN_BROWSER = Boolean(process.env.VERCEL);
const COOKIE = "find-it-contacts";
const COOKIE_ROOM = 3_800; // browsers drop cookies over about 4 KB

const file = () => join(process.cwd(), "test-numbers.json");

/** Names a contact to the page without giving away the number. */
export const contactId = (phone: string) =>
  createHash("sha256").update(phone).digest("hex").slice(0, 16);

/**
 * Reads test-numbers.json each time, so edits work without a restart. An entry
 * is a number, or { name, phone, on }.
 */
export async function readContacts(): Promise<{
  contacts: Contact[];
  problem: string | null;
}> {
  const none = (problem: string) => ({ contacts: [], problem });
  let list: unknown;
  if (IN_BROWSER) {
    const saved = (await cookies()).get(COOKIE)?.value ?? "";
    try {
      list = JSON.parse(Buffer.from(saved, "base64url").toString("utf8"));
    } catch {
      list = [];
    }
    // The cookie comes from the browser, so anything odd in it is dropped.
    list = (Array.isArray(list) ? list : [])
      .slice(0, MAX_CONTACTS)
      .filter((c) => c && toIndian(String(c.phone ?? "")));
  } else
    try {
      list = JSON.parse(readFileSync(file(), "utf8").replace(/^\uFEFF/, ""));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT")
        return { contacts: [], problem: null };
      return none(
        err instanceof SyntaxError
          ? "test-numbers.json has a typing mistake. Compare it with test-numbers.example.json."
          : "Could not read test-numbers.json.",
      );
    }
  if (!Array.isArray(list))
    return none(
      "test-numbers.json should be a list. Compare it with test-numbers.example.json.",
    );
  const contacts = new Map<string, Contact>();
  for (const [i, entry] of list.entries()) {
    const { name, phone, on } =
      entry && typeof entry === "object" ? entry : { phone: entry };
    const number = toIndian(String(phone ?? ""));
    if (!number)
      return none(
        `Number ${i + 1} in test-numbers.json is not a 10-digit Indian number.`,
      );
    if (!contacts.has(number))
      contacts.set(number, {
        name: typeof name === "string" ? name.trim().slice(0, 40) : "",
        phone: number,
        on: on !== false,
      });
  }
  return { contacts: [...contacts.values()], problem: null };
}

/** Saves the list. Returns a problem to show, or null. */
export async function writeContacts(contacts: Contact[]) {
  if (IN_BROWSER) {
    const value = Buffer.from(JSON.stringify(contacts)).toString("base64url");
    if (value.length > COOKIE_ROOM)
      return "There is no room for more contacts. Remove some first.";
    (await cookies()).set(COOKIE, value, {
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/api",
      maxAge: 30 * 86_400,
    });
    return null;
  }
  try {
    writeFileSync(file(), `${JSON.stringify(contacts, null, 2)}\n`);
    return null;
  } catch {
    return "This server cannot save contacts.";
  }
}
