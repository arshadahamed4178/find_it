"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { INPUT, PRIMARY, SCROLL, SECONDARY } from "@/components/ui";
import { post } from "@/lib/agent";
import { mask, readContactFile, type FilePerson } from "@/lib/contact-file";
import { DEBUG_KEY, type Settings } from "@/lib/stops";

type Contact = { id: string; name: string; number: string; on: boolean };
type Person = { name?: string; phone?: string };

/** The phone's own contact list. Chrome on Android has it; iPhones do not. */
type ContactPicker = {
  select: (
    fields: string[],
    options: { multiple: boolean },
  ) => Promise<{ name?: string[]; tel?: string[] }[]>;
};
const picker = () =>
  (navigator as Navigator & { contacts?: ContactPicker }).contacts;

/** iPhones and iPads; newer iPads call themselves a Mac. */
const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const MAX_CONTACTS = 50;
const SHOWN = 100;

/** The Contacts tab: shows and changes the people in test-numbers.json. */
export default function Contacts({
  settings,
  busy,
  places,
  onStart,
  onSettings,
}: {
  settings: Settings;
  busy: boolean;
  places: number; // waiting to be called, when Find it led here
  onStart: () => void;
  onSettings: (settings: Settings) => void;
}) {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  // This tab is only drawn in the browser, so the device can be checked here.
  const [onPhone] = useState(
    () => Boolean(picker()) || matchMedia("(pointer: coarse)").matches,
  );
  const [hint, setHint] = useState(false); // how to do it on an iPhone
  const nameRef = useRef<HTMLInputElement | null>(null);
  // People from a contacts file. They stay in this browser until added.
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [people, setPeople] = useState<FilePerson[] | null>(null);
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);

  const picked = contacts?.filter((c) => c.on).length ?? 0;
  const room = MAX_CONTACTS - (contacts?.length ?? 0);
  const wanted = search.trim().toLowerCase();
  const wantedDigits = /^[\d\s+-]+$/.test(wanted)
    ? wanted.replace(/\D/g, "")
    : "";
  const matches = (people ?? []).filter(
    (p) =>
      p.name.toLowerCase().includes(wanted) ||
      (wantedDigits && p.phone.includes(wantedDigits)),
  );

  async function change(body: object) {
    setSaving(true);
    setMessage("");
    try {
      const answer = await post("/api/contacts", body);
      setContacts(answer.contacts);
      onSettings(await post("/api/call/mode", { debug: settings.debug }));
      if (answer.skipped)
        setMessage(
          `${answer.skipped} skipped. Only complete Indian numbers work.`,
        );
      return true;
    } catch (err) {
      setMessage((err as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  // Reads the file again whenever the page is looked at, so edits made by hand
  // show up here.
  useEffect(() => {
    const load = () =>
      post("/api/contacts", { op: "list" }).then(
        (answer) => setContacts(answer.contacts),
        (err: Error) => setMessage(err.message),
      );
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, []);

  async function turn(debug: boolean) {
    setMessage("");
    try {
      onSettings(await post("/api/call/mode", { debug }));
      localStorage.setItem(DEBUG_KEY, debug ? "1" : "0");
    } catch (err) {
      setMessage((err as Error).message);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await change({ op: "add", people: [{ name, phone }] })) {
      setName("");
      setPhone("");
      setHint(false);
    }
  }

  async function pickFromPhone() {
    setMessage("");
    if (!picker() && isApple()) {
      if (/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent)) {
        setMessage(
          "On an iPhone only Safari can fill in a contact. Open this page in Safari, or type the number.",
        );
        return;
      }
      // Safari offers contacts above the keyboard once a name field is active.
      setHint(true);
      nameRef.current?.focus();
      return;
    }
    if (!picker()) {
      setMessage(
        isSecureContext
          ? "This browser does not share contacts. Use Chrome on Android, or type the number."
          : "Browsers only share contacts on an https page. For now, type the number.",
      );
      return;
    }
    let chosen: Awaited<ReturnType<ContactPicker["select"]>>;
    try {
      chosen =
        (await picker()?.select(["name", "tel"], { multiple: true })) ?? [];
    } catch {
      setMessage("Could not open your phone's contacts.");
      return;
    }
    const people: Person[] = chosen.map((c) => ({
      name: c.name?.[0],
      phone: c.tel?.[0],
    }));
    if (people.length) change({ op: "add", people });
  }

  function closeList() {
    setPeople(null);
    setChosen([]);
    setSearch("");
  }

  async function loadFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be chosen again
    if (!file) return;
    setMessage("");
    closeList();
    const found = await file.text().then(readContactFile, () => []);
    if (found.length) setPeople(found);
    else
      setMessage(
        "No Indian phone numbers found. Choose a .vcf or .csv contacts file.",
      );
  }

  async function addChosen() {
    const list = (people ?? []).filter((p) => chosen.includes(p.phone));
    if (await change({ op: "add", people: list })) closeList();
  }

  return (
    <div className={`min-h-0 flex-1 overflow-y-auto ${SCROLL}`}>
      <div className="mx-auto max-w-xl p-4 text-base wide:mx-0 wide:px-6 wide:text-sm wide:py-5">
        <h2 className="text-base font-semibold">Who should we call?</h2>
        {places > 0 && (
          <div className="mt-3 rounded-md bg-panel p-3" role="status">
            {picked ? (
              <button
                type="button"
                onClick={onStart}
                disabled={saving || busy}
                className={`${PRIMARY} w-full`}
              >
                Start calling
              </button>
            ) : (
              `Your ${places} ${places === 1 ? "place is" : "places are"} ready. Add someone to call, then start.`
            )}
          </div>
        )}
        <label className="mt-3 flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-lavender"
            checked={settings.debug}
            disabled={settings.forced || busy}
            onChange={(e) => turn(e.target.checked)}
          />
          <span>
            Test mode: call my contacts, not the real places
            <span className="block text-sm text-muted wide:text-xs">
              {settings.forced
                ? "Always on while CALL_TEST_MODE is true in .env.local."
                : settings.debug
                  ? "They answer as if they work at each place."
                  : "Off: Find it calls the real places."}
            </span>
          </span>
        </label>
        {settings.mode === "practice" && (
          <p className="mt-3 rounded-md bg-panel p-3 text-sm text-muted wide:text-xs">
            There is no Sarvam phone number yet, so you answer in this browser.
            Your contacts will ring once a number is connected.
          </p>
        )}

        <h3 className="mt-5 border-t border-line pt-4 font-medium">
          My contacts{contacts?.length ? ` · ${picked} will ring` : ""}
        </h3>
        {contacts?.length ? (
          <ul className="mt-1 divide-y divide-line">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-3 py-3 wide:py-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-lavender"
                    checked={c.on}
                    disabled={saving || busy}
                    onChange={(e) =>
                      change({ op: "pick", id: c.id, on: e.target.checked })
                    }
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {c.name || "No name"}
                    </span>
                    <span className="block text-muted tabular-nums">
                      {c.number}
                    </span>
                  </span>
                </label>
                <button
                  type="button"
                  disabled={saving || busy}
                  onClick={() => change({ op: "remove", id: c.id })}
                  aria-label={`Remove ${c.name || c.number}`}
                  className="size-12 shrink-0 text-xl wide:size-10 wide:text-lg text-muted hover:text-white disabled:opacity-50"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-muted">
            {contacts ? "No contacts yet. Add one below." : "Loading..."}
          </p>
        )}

        <input
          ref={fileRef}
          type="file"
          accept=".vcf,.csv,text/vcard,text/csv"
          aria-label="Contacts file"
          className="hidden"
          onChange={loadFile}
        />
        {people ? (
          <div className="mt-3 border-t border-line pt-3">
            <input
              className={INPUT}
              type="search"
              aria-label="Search contacts"
              placeholder={`Search ${people.length} contacts`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <ul
              aria-label="Contacts to choose from"
              className={`mt-2 max-h-56 overflow-y-auto ${SCROLL}`}
            >
              {matches.slice(0, SHOWN).map((p) => (
                <li key={p.phone}>
                  <label className="flex items-center gap-3 px-1 py-1.5">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-lavender"
                      checked={chosen.includes(p.phone)}
                      disabled={
                        saving ||
                        busy ||
                        (!chosen.includes(p.phone) && chosen.length >= room)
                      }
                      onChange={(e) =>
                        setChosen(
                          e.target.checked
                            ? [...chosen, p.phone]
                            : chosen.filter((x) => x !== p.phone),
                        )
                      }
                    />
                    <span className="min-w-0">
                      <span className="block truncate">
                        {p.name || "No name"}
                      </span>
                      <span className="block text-sm text-muted wide:text-xs">
                        {mask(p.phone)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {matches.length > SHOWN && (
              <p className="mt-1 text-sm text-muted wide:text-xs">
                Showing the first {SHOWN}. Search to find others.
              </p>
            )}
            {!matches.length && (
              <p className="mt-1 text-muted">Nobody matches that.</p>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={closeList} className={SECONDARY}>
                Cancel
              </button>
              <button
                type="button"
                onClick={addChosen}
                disabled={!chosen.length || saving || busy}
                className={PRIMARY}
              >
                Add selected ({chosen.length})
              </button>
            </div>
          </div>
        ) : (
          <>
            {onPhone && (
              <button
                type="button"
                onClick={pickFromPhone}
                disabled={saving || busy}
                className={`${PRIMARY} mt-3 w-full`}
              >
                Pick from contacts
              </button>
            )}
            {hint && (
              <p role="status" className="mt-3 rounded-md bg-panel p-3">
                Tap <b className="font-semibold">AutoFill Contact</b> above the
                keyboard, then <b className="font-semibold">Other Contact</b>,
                and choose the person. Then tap Add contact.
              </p>
            )}
            <form
              onSubmit={add}
              noValidate
              className="mt-4 grid gap-3 wide:grid-cols-2 wide:gap-2"
            >
              <input
                ref={nameRef}
                className={INPUT}
                name="name"
                aria-label="Contact name"
                placeholder="Name"
                autoComplete={onPhone ? "name" : "off"}
                value={name}
                maxLength={40}
                onChange={(e) => setName(e.target.value)}
              />
              <div className="relative">
                <span
                  className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base text-muted wide:pointer-fine:text-sm"
                  aria-hidden
                >
                  +91
                </span>
                <input
                  className={`${INPUT} pl-12`}
                  aria-label="Phone number"
                  placeholder="10 digits"
                  type="tel"
                  name="tel"
                  autoComplete={onPhone ? "tel" : "off"}
                  value={phone}
                  maxLength={20}
                  onChange={(e) =>
                    // A pasted +91 is already shown in front of the field.
                    setPhone(e.target.value.replace(/^\s*(\+|00)91[\s-]*/, ""))
                  }
                />
              </div>
              <button
                type="submit"
                disabled={saving || busy}
                className={`${SECONDARY} wide:col-span-2`}
              >
                Add contact
              </button>
            </form>
            {!onPhone && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={saving || busy}
                className="mt-3 text-muted underline hover:text-white"
              >
                Import from Google Contacts (.csv or .vcf file)
              </button>
            )}
          </>
        )}
        {message && (
          <p role="alert" className="mt-2 text-red-200">
            {message}
          </p>
        )}
        <p className="mt-3 text-sm text-muted wide:text-xs">
          {busy
            ? "Contacts are locked while calls are running."
            : "Saved in test-numbers.json. Only add people who agreed to be called."}
        </p>
      </div>
    </div>
  );
}
