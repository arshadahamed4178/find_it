"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { post } from "@/lib/agent";
import { mask, readContactFile, type FilePerson } from "@/lib/contact-file";
import { DEBUG_KEY, type Settings } from "@/lib/stops";

type Contact = { id: string; name: string; number: string; on: boolean };
type Person = { name?: string; phone?: string };

/** The phone's own contact list; only Chrome on Android has it. */
type ContactPicker = {
  select: (
    fields: string[],
    options: { multiple: boolean },
  ) => Promise<{ name?: string[]; tel?: string[] }[]>;
};
const picker = () =>
  (navigator as Navigator & { contacts?: ContactPicker }).contacts;

const MAX_CONTACTS = 50;
const SHOWN = 100;

const INPUT =
  "h-10 w-full min-w-0 rounded-lg border border-line bg-navy px-2.5 text-base text-white placeholder:text-muted/60 md:text-sm";
const BUTTON =
  "h-10 rounded-lg border border-line px-4 text-sm font-medium text-white hover:border-lavender disabled:opacity-50";

/** The top bar button, and the panel that says who rings while testing. */
export default function DebugMode({
  settings,
  busy,
  onSettings,
}: {
  settings: Settings;
  busy: boolean;
  onSettings: (settings: Settings) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [canPick, setCanPick] = useState(false);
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

  function open() {
    dialogRef.current?.showModal();
    setCanPick(Boolean(picker()));
    change({ op: "list" });
  }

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
    }
  }

  async function pickFromPhone() {
    let chosen: Awaited<ReturnType<ContactPicker["select"]>>;
    try {
      chosen = (await picker()?.select(["name", "tel"], { multiple: true })) ?? [];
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
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        className={`flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium ${settings.debug ? "border-route text-white" : "border-line text-muted hover:text-white"}`}
      >
        <span
          className={`size-2 rounded-full ${settings.debug ? "bg-route" : "bg-line"}`}
          aria-hidden
        />
        Debug mode: {settings.debug ? "on" : "off"}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="debug-title"
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border border-line bg-panel p-4 text-sm text-white backdrop:bg-black/60"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="debug-title" className="text-base font-semibold">
            Debug mode
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className={BUTTON}
          >
            Done
          </button>
        </div>

        <label className="mt-3 flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-lavender"
            checked={settings.debug}
            disabled={settings.forced || busy}
            onChange={(e) => turn(e.target.checked)}
          />
          <span>
            Call my contacts instead of the real places
            <span className="block text-xs text-muted">
              {settings.forced
                ? "Always on while CALL_TEST_MODE is true in .env.local."
                : settings.debug
                  ? "Everything else works the same."
                  : "Off: Find it calls the real places."}
            </span>
          </span>
        </label>
        {settings.mode === "practice" && (
          <p className="mt-3 rounded-lg border border-line p-2.5 text-xs text-muted">
            There is no Sarvam phone number yet, so you answer in this browser.
            Your contacts will ring once a number is connected.
          </p>
        )}

        <h3 className="mt-4 text-xs text-muted">
          Contacts{contacts?.length ? ` · ${picked} will ring` : ""}
        </h3>
        {contacts?.length ? (
          <ul className="mt-1 flex flex-col gap-1.5">
            {contacts.map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-2 rounded-lg border border-line px-3"
              >
                <label className="flex min-w-0 flex-1 items-center gap-3 py-2">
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
                    <span className="block text-xs text-muted">{c.number}</span>
                  </span>
                </label>
                <button
                  type="button"
                  disabled={saving || busy}
                  onClick={() => change({ op: "remove", id: c.id })}
                  aria-label={`Remove ${c.name || c.number}`}
                  className="size-10 shrink-0 text-lg text-muted hover:text-white disabled:opacity-50"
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
          <div className="mt-3 rounded-lg border border-line p-2.5">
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
              className="mt-2 max-h-56 overflow-y-auto"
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
                      <span className="block text-xs text-muted">
                        {mask(p.phone)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {matches.length > SHOWN && (
              <p className="mt-1 text-xs text-muted">
                Showing the first {SHOWN}. Search to find others.
              </p>
            )}
            {!matches.length && (
              <p className="mt-1 text-muted">Nobody matches that.</p>
            )}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button type="button" onClick={closeList} className={BUTTON}>
                Cancel
              </button>
              <button
                type="button"
                onClick={addChosen}
                disabled={!chosen.length || saving || busy}
                className={BUTTON}
              >
                Add selected ({chosen.length})
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={saving || busy}
            className={`${BUTTON} mt-3 w-full`}
          >
            Choose from a contacts file
          </button>
        )}

        <form onSubmit={add} noValidate className="mt-3 grid grid-cols-2 gap-2">
          <input
            className={INPUT}
            aria-label="Contact name"
            placeholder="Name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className={INPUT}
            aria-label="Phone number"
            placeholder="Phone number"
            type="tel"
            value={phone}
            maxLength={20}
            onChange={(e) => setPhone(e.target.value)}
          />
          <button
            type="submit"
            disabled={saving || busy}
            className={`${BUTTON} ${canPick ? "" : "col-span-2"}`}
          >
            Add contact
          </button>
          {canPick && (
            <button
              type="button"
              onClick={pickFromPhone}
              disabled={saving || busy}
              className={BUTTON}
            >
              Pick from phone
            </button>
          )}
        </form>
        {message && (
          <p role="alert" className="mt-2 text-red-200">
            {message}
          </p>
        )}
        <p className="mt-3 text-xs text-muted">
          {busy
            ? "Contacts are locked while calls are running."
            : "Only add people who agreed to be called."}
        </p>
      </dialog>
    </>
  );
}
