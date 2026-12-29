"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import CallDashboard from "@/components/call-dashboard";
import Contacts from "@/components/contacts";
import EndField from "@/components/end-field";
import GoogleMap from "@/components/google-map";
import { INPUT, PRIMARY, SCROLL, SECONDARY } from "@/components/ui";
import { spread } from "@/lib/spread";
import {
  joinLine,
  LANGUAGES,
  post,
  startCall,
  type Call,
  type Language,
  type Line,
} from "@/lib/agent";
import { addCall, isOpen, updateCall, useCalls } from "@/lib/calls";
import type { Point } from "@/lib/geo";
import { locate } from "@/lib/location";
import { resumeCalls, startPhoneSearch } from "@/lib/phone-search";
import {
  isSet,
  MAX_ALONG,
  type End,
  type Found,
  type Picking,
  type Place,
  type Route,
  type Settings,
  type Status,
  type Stop,
} from "@/lib/stops";

const STATUS_TEXT: Record<Status, string> = {
  waiting: "Waiting",
  calling: "Asking...",
  checking: "Checking result...",
  reply: "Did they find it?",
  failed: "Call failed",
  notfound: "Not found",
  match: "✓ Match! Found here",
  skipped: "Call skipped",
  noanswer: "No answer",
  retrying: "No answer, retrying",
  nophone: "No phone number",
};

/** Colour is kept for what a call found. */
const LOOK: Record<Status, string> = {
  waiting: "text-muted",
  calling: "text-orange-300",
  checking: "text-orange-300",
  reply: "text-lavender",
  failed: "text-red-400",
  notfound: "text-red-400",
  noanswer: "text-muted",
  retrying: "text-muted",
  nophone: "text-muted",
  match: "",
  skipped: "text-muted",
};
const DIM: Status[] = ["noanswer", "retrying", "nophone", "skipped"];

/** On a phone the label sits above its field. */
const ROW =
  "grid gap-1.5 wide:grid-cols-[6.5rem_minmax(0,1fr)] wide:items-center wide:gap-0";

/** Phones show Search in two steps; wider screens show it all at once. */
const isPhone = () =>
  !matchMedia("(min-width: 48rem) and (min-height: 32rem)").matches;

/** A place the user added by hand, from the search box or the map. */
type Added = Place & { visited: boolean };

const LISTS = [
  { kind: "visited", label: "Visited", hint: "Add a place you visited" },
  { kind: "passed", label: "Passed by", hint: "Add a place you passed" },
] as const;
type Kind = (typeof LISTS)[number]["kind"];

export default function FindIt() {
  const [item, setItem] = useState("black wallet");
  const [description, setDescription] = useState("");
  const [notes, setNotes] = useState("");
  const [language, setLanguage] = useState<Language>("Tamil");
  const [from, setFrom] = useState<End>({ text: "" });
  const [to, setTo] = useState<End>({ text: "" });
  const [me, setMe] = useState<Point | null>(null); // from the device's GPS
  const [picking, setPicking] = useState<Picking | null>(null);
  const [routeCount, setRouteCount] = useState(0); // new route = fresh map view
  const [route, setRoute] = useState<Route | null>(null);
  const [found, setFound] = useState<Found[]>([]); // everything on the route
  const [along, setAlong] = useState(4); // how many of those to ask
  const [bends, setBends] = useState<Point[]>([]); // where the route was dragged
  const [added, setAdded] = useState<Added[]>([]);
  const [draft, setDraft] = useState({ visited: "", passed: "" });
  const [stops, setStops] = useState<Stop[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [reason, setReason] = useState(""); // why the user must decide
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");

  const [tab, setTab] = useState<"search" | "calls" | "contacts">("search");
  const [step, setStep] = useState<1 | 2>(1); // only matters on a phone
  const [needContacts, setNeedContacts] = useState(false); // sent there by Find it
  const mapRef = useRef<HTMLDivElement | null>(null);
  const calls = useCalls();
  const callCount = calls.length;
  const [settings, setSettings] = useState<Settings | null>(null);
  const [running, setRunning] = useState(false); // a phone search is going
  const [confirming, setConfirming] = useState(false);
  const phoneRef = useRef<{ stop: () => void } | null>(null);
  const phoning = settings !== null && settings.mode !== "practice";

  const callRef = useRef<Call | null>(null);
  const queueRef = useRef<Stop[]>([]); // the shops in calling order
  const recordRef = useRef({ search: "", call: "" }); // for the Calls tab
  const runRef = useRef(0); // goes up when a call is replaced or cancelled
  const activeRef = useRef<HTMLLIElement | null>(null);

  // In the browser only one call runs at a time; by phone there are several.
  const activeIndex = phoning
    ? -1
    : stops.findIndex((s) =>
        ["calling", "checking", "reply", "failed"].includes(s.status),
      );
  const busy = running || activeIndex !== -1;
  const fresh =
    !running && stops.length > 0 && stops.every((s) => s.status === "waiting");
  const noMatch =
    !running &&
    stops.length > 0 &&
    stops.every((s) => ["notfound", "noanswer", "nophone"].includes(s.status));
  const finished = !busy && stops.length > 0 && !fresh;

  useEffect(() => {
    if (busy)
      activeRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
  }, [busy, activeIndex, lines.length]);

  // On a phone the map is below the form, so bring it up when it is needed.
  useEffect(() => {
    if ((picking || routeCount) && isPhone())
      mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [picking, routeCount]);

  useEffect(
    () => () => {
      runRef.current++;
      callRef.current?.hangUp();
      phoneRef.current?.stop();
    },
    [],
  );

  // Start from where the user is. Without permission the map shows India.
  useEffect(() => {
    locate()
      .then((point) => {
        setMe(point);
        setFrom((prev) =>
          prev.text ? prev : { text: "My location", pin: point },
        );
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    resumeCalls();
    post("/api/call/mode", { debug: true }) // every visit starts in debug mode
      .then(setSettings)
      .catch((err: Error) => setError(err.message));
  }, []);

  function hangUp() {
    runRef.current++;
    callRef.current?.hangUp();
    callRef.current = null;
    updateCall(recordRef.current.call, (c) =>
      isOpen(c)
        ? { status: "cancelled", endedAt: c.endedAt ?? Date.now() }
        : {},
    );
  }

  /** Rebuilds the list: places added by hand, then the best route places. */
  function arrange(own: Added[], onRoute: Found[], count: number) {
    setStops((prev) => {
      const ticked = new Set(prev.filter((s) => s.visited).map((s) => s.id));
      const others = onRoute.filter((p) => !own.some((o) => o.id === p.id));
      return [
        ...own.filter((p) => p.visited),
        ...own.filter((p) => !p.visited),
        ...spread(others, count, ticked).map((p) => ({
          ...p,
          visited: ticked.has(p.id),
        })),
      ].map((p) => ({ ...p, status: "waiting" as const }));
    });
    setLines([]);
  }

  /** Asks for a route through everything, plus the places along it. */
  async function plan(own: Added[], through: Point[], refit = true) {
    setError("");
    setSearching(true);
    try {
      const data = await post("/api/places", {
        from,
        to,
        through: [...own.map((p) => p.point), ...through],
      });
      setRoute({ path: data.path });
      setBends(through);
      setFound(data.stops);
      arrange(own, data.stops, along);
      if (refit) setRouteCount((n) => n + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  async function changeAdded(next: Added[]) {
    setAdded(next);
    arrange(next, found, along);
    setRouteCount((n) => n + 1);
    if (route) await plan(next, bends);
  }

  async function add(kind: Kind, place: Place) {
    setDraft((prev) => ({ ...prev, [kind]: "" }));
    await changeAdded([
      ...added.filter((p) => p.id !== place.id),
      { ...place, visited: kind === "visited" },
    ]);
  }

  /** Adds a real Google place, with its name, address and phone. */
  async function addById(kind: Kind, placeId: string) {
    setError("");
    setSearching(true);
    try {
      const { place } = await post("/api/place", { placeId });
      await add(kind, place);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSearching(false);
    }
  }

  function changeAlong(count: number) {
    setAlong(count);
    if (found.length) arrange(added, found, count);
  }

  function changeEnd(which: "from" | "to", end: End) {
    (which === "from" ? setFrom : setTo)(end);
    setError("");
    if (isSet(end)) setPicking(null);
    // The old route no longer matches.
    setRoute(null);
    setBends([]);
    setFound([]);
    arrange(added, [], along);
  }

  /** Uses the device's position, or says what to do when it can't. */
  async function fillMyLocation(which: "from" | "to") {
    setError("");
    try {
      const point = await locate();
      changeEnd(which, { text: "My location", pin: point });
      setMe(point); // also moves the map there
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function dropPin([lng, lat]: Point, placeId?: string) {
    if (!picking) return;
    const spot = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    if (picking === "from" || picking === "to") {
      changeEnd(picking, { text: `Pin at ${spot}`, pin: [lng, lat] });
      return;
    }
    setPicking(null);
    if (placeId) {
      addById(picking, placeId);
      return;
    }
    // Not a Google place: use the name typed in the box, if there is one.
    const pins = added.filter((p) => p.id.startsWith("pin:")).length;
    add(picking, {
      id: `pin:${spot}`,
      name: draft[picking].trim() || `Pinned place ${pins + 1}`,
      address: `Pin at ${spot}`,
      phone: "",
      point: [lng, lat],
    });
  }

  async function findPlaces(event: FormEvent) {
    event.preventDefault();
    if (!item.trim()) {
      setError("Enter the item you lost.");
      return;
    }
    if (step === 1 && isPhone()) {
      setError("");
      setStep(2);
      window.scrollTo(0, 0);
      return;
    }
    if (!isSet(from) || !isSet(to)) {
      setError(
        "Choose From and To from the suggestions, or drop a pin on the map.",
      );
      return;
    }
    setPicking(null);
    await plan(added, bends);
  }

  function setStatus(index: number, status: Status) {
    setStops((prev) =>
      prev.map((s, i) => (i === index ? { ...s, status } : s)),
    );
  }

  function openTab(name: typeof tab) {
    setTab(name);
    window.scrollTo(0, 0);
  }

  /** Debug mode rings your contacts, real mode rings the places. */
  async function switchMode(debug: boolean) {
    setConfirming(false);
    setNeedContacts(false);
    setError("");
    try {
      setSettings(await post("/api/call/mode", { debug }));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  /** Starts the calls and shows them, or asks for contacts to call first. */
  async function begin() {
    if (!item.trim()) {
      setError("Enter the item you lost.");
      setStep(1);
      return;
    }
    if (!settings) {
      setError("Could not read the calling settings. Refresh the page.");
      return;
    }
    let now = settings;
    if (now.mode === "test" && !now.testNumbers) {
      // The file may have been edited by hand since the page opened.
      now = await post("/api/call/mode", { debug: now.debug }).catch(() => now);
      setSettings(now);
    }
    if (now.mode === "test" && !now.testNumbers) {
      setError("");
      setNeedContacts(true);
      openTab("contacts");
      return;
    }
    if (now.problem) {
      setError(now.problem);
      return;
    }
    if (
      phoning &&
      calls.some(
        (c) => c.attemptId && ["calling", "checking"].includes(c.status),
      )
    ) {
      setError("Earlier phone calls are still finishing. Try again shortly.");
      return;
    }
    if (now.mode === "live" && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setNeedContacts(false);
    openTab("calls");
    // Places you visited are asked first; route order is kept otherwise.
    const order = [...stops].sort(
      (a, b) => Number(b.visited) - Number(a.visited),
    );
    queueRef.current = order;
    recordRef.current.search = crypto.randomUUID();
    setStops(order.map((s) => ({ ...s, status: "waiting" })));
    if (phoning) ring(now, order);
    else ask(0);
  }

  /** Rings the places by phone, several at a time. */
  function ring({ mode, lines, testNumbers }: Settings, order: Stop[]) {
    const run = ++runRef.current;
    const current = () => run === runRef.current;
    setError("");
    setRunning(true);
    phoneRef.current = startPhoneSearch({
      mode,
      lines,
      testNumbers: mode === "test" ? testNumbers : 0,
      search: recordRef.current.search,
      stops: order,
      lost: { objects: item, language, description, notes },
      onStop: (id, change) => {
        if (current())
          setStops((prev) =>
            prev.map((s) => (s.id === id ? { ...s, ...change } : s)),
          );
      },
      onError: (message) => current() && setError(message),
      onDone: () => current() && setRunning(false),
    });
  }

  /** The user decides a phone call the agent could not. */
  function answerPhone(record: string, found: boolean) {
    const call = calls.find((c) => c.id === record);
    if (!call) return;
    const status = found ? "match" : "notfound";
    updateCall(record, () => ({ byHand: true, status }));
    if (call.search !== recordRef.current.search) return;
    setStops((prev) =>
      prev.map((s) => (s.id === call.placeId ? { ...s, status } : s)),
    );
    if (found) phoneRef.current?.stop();
  }

  async function ask(index: number) {
    hangUp();
    const run = runRef.current;
    setError("");
    setLines([]);
    setStatus(index, "calling");
    const shop = queueRef.current[index];
    const record = crypto.randomUUID();
    recordRef.current.call = record;
    addCall({
      id: record,
      search: recordRef.current.search,
      item,
      place: shop.name,
      address: shop.address,
      phone: shop.phone,
      visited: shop.visited,
      status: "calling",
      lines: [],
    });
    let ended = false;
    const call = startCall(
      { objects: item, placeName: shop.name, language, description, notes },
      (line) => {
        if (run !== runRef.current) return;
        setLines((prev) => joinLine(prev, line));
        updateCall(record, (c) => ({ lines: joinLine(c.lines, line) }));
      },
      (interactionId) => {
        ended = true;
        if (run !== runRef.current) return;
        setStatus(index, "checking");
        updateCall(record, () => ({
          status: "checking",
          endedAt: Date.now(),
          interactionId,
        }));
      },
    );
    callRef.current = call;
    try {
      const { result, lines: saved, ...details } = await call.done;
      if (run !== runRef.current) return;
      if (saved?.length) {
        setLines(saved);
        updateCall(record, () => ({ lines: saved }));
      }
      if (result === "unclear") {
        const problem = "The agent did not get a clear answer.";
        setReason(problem);
        setStatus(index, "reply");
        updateCall(record, () => ({ ...details, status: "reply", problem }));
      } else settle(index, result === "match", details);
    } catch (err) {
      if (run !== runRef.current) return;
      const message = (err as Error).message;
      if (ended) {
        // The talk happened, so let the user finish it by hand.
        setReason(message);
        setStatus(index, "reply");
        updateCall(record, () => ({ status: "reply", problem: message }));
      } else {
        setStatus(index, "failed");
        setError(message);
        updateCall(record, () => ({
          status: "failed",
          endedAt: Date.now(),
          problem: message,
        }));
      }
    }
  }

  /** The user decides a call the agent could not. */
  function answer(index: number, found: boolean) {
    updateCall(recordRef.current.call, () => ({ byHand: true }));
    settle(index, found);
  }

  function settle(
    index: number,
    found: boolean,
    details: Pick<Stop, "whereFound" | "whoHasIt" | "notes"> = {},
  ) {
    updateCall(recordRef.current.call, () => ({
      ...details,
      status: found ? "match" : "notfound",
    }));
    if (found) {
      setStops((prev) =>
        prev.map((s, i) =>
          i === index
            ? {
                ...s,
                whereFound: "",
                whoHasIt: "",
                notes: "",
                ...details,
                status: "match",
              }
            : i > index
              ? { ...s, status: "skipped" }
              : s,
        ),
      );
      return;
    }
    setStops((prev) =>
      prev.map((s, i) =>
        i === index ? { ...s, notes: details.notes, status: "notfound" } : s,
      ),
    );
    if (index + 1 < stops.length) ask(index + 1);
  }

  function reset() {
    hangUp();
    phoneRef.current?.stop();
    setRunning(false);
    setError("");
    setLines([]);
    setStops((prev) => prev.map((s) => ({ ...s, status: "waiting" })));
  }

  const locked = busy || searching;

  return (
    <div className="flex min-h-dvh flex-col wide:h-dvh wide:min-h-[640px]">
      <header className="flex flex-wrap items-center justify-between gap-x-8 border-b border-line px-4 pt-3 sm:h-14 sm:flex-nowrap sm:pt-0">
        <h1 className="text-lg font-semibold">Find It</h1>
        {settings && settings.mode !== "practice" && (
          <div
            role="radiogroup"
            aria-label="Who gets called"
            className="flex shrink-0 rounded-md border border-edge p-0.5 text-sm font-medium sm:order-3"
          >
            {([true, false] as const).map((debug) => (
              <button
                key={String(debug)}
                type="button"
                role="radio"
                aria-checked={settings.debug === debug}
                disabled={locked || (!debug && settings.forced)}
                onClick={() => switchMode(debug)}
                className={`h-10 rounded px-3 sm:h-8 ${settings.debug !== debug ? "text-muted hover:text-white" : debug ? "bg-lavender text-navy" : "bg-route text-navy"}`}
              >
                {debug ? "Debug" : "Real"}
              </button>
            ))}
          </div>
        )}
        <div
          role="tablist"
          aria-label="Views"
          className="order-last flex w-full text-base sm:gap-6 sm:text-sm font-medium sm:order-1 sm:mr-auto sm:h-full sm:w-auto"
        >
          {(
            [
              ["search", "Search"],
              ["calls", "Calls"],
              ["contacts", "Contacts"],
            ] as const
          ).map(([name, label]) => (
            <button
              key={name}
              type="button"
              role="tab"
              id={`tab-${name}`}
              aria-selected={tab === name}
              aria-controls={`panel-${name}`}
              onClick={() => {
                setNeedContacts(false);
                openTab(name);
              }}
              className={`-mb-px flex h-12 flex-1 items-center justify-center gap-2 border-b-2 sm:h-14 sm:flex-none ${tab === name ? "border-lavender text-white" : "border-transparent text-muted hover:text-white"}`}
            >
              {label}
              {name === "calls" && callCount > 0 && (
                <span className="text-xs tabular-nums opacity-80">
                  {callCount}
                </span>
              )}
              {name === "contacts" && (settings?.testNumbers ?? 0) > 0 && (
                <span className="text-xs tabular-nums opacity-80">
                  {settings?.testNumbers}
                </span>
              )}
              {name === "calls" && busy && (
                <span
                  className="size-2 animate-pulse rounded-full bg-route"
                  aria-label="Call in progress"
                />
              )}
            </button>
          ))}
        </div>
      </header>
      {settings && settings.mode !== "practice" && (
        <p
          role="status"
          className={`border-b border-line px-4 py-2 text-sm ${settings.debug ? "bg-panel" : "bg-route font-medium text-navy"}`}
        >
          <b className="font-semibold">
            {settings.debug ? "Debug mode: " : "Real mode: "}
          </b>
          {settings.debug
            ? "The agent phones only the contacts you added. They act as the shopkeepers, so no real shop gets a call."
            : "The agent phones the real places on your route, from 9 AM to 9 PM."}
          {settings.forced && " Real is locked."}
        </p>
      )}

      <main
        role="tabpanel"
        id="panel-search"
        aria-labelledby="tab-search"
        className={`${tab === "search" ? "grid" : "hidden"} min-h-0 flex-1 grid-cols-1 wide:grid-cols-[340px_minmax(0,1fr)] wide:grid-rows-[auto_minmax(0,1fr)] wide:lg:grid-cols-[400px_minmax(0,1fr)]`}
      >
        <form
          suppressHydrationWarning
          onSubmit={findPlaces}
          noValidate
          className="mx-auto flex w-full max-w-2xl flex-col gap-1.5 p-4 pb-6 text-sm text-muted wide:max-w-none wide:border-b wide:border-line wide:pb-4 wide:text-[13px]"
        >
          <div className="mb-3 flex items-center justify-between gap-3 wide:hidden">
            <h2 className="text-lg font-semibold text-white">
              {step === 1 ? "What did you lose?" : "Where did you go?"}
            </h2>
            {step === 1 ? (
              <span className="shrink-0">Step 1 of 2</span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPicking(null);
                  setError("");
                  setStep(1);
                }}
                className="-my-3 shrink-0 py-3 text-white underline"
              >
                Edit item
              </button>
            )}
          </div>
          <div
            className={`${step === 1 ? "flex" : "hidden"} flex-col gap-5 wide:contents`}
          >
            <label className={ROW}>
              Lost item(s)
              <input
                suppressHydrationWarning
                className={INPUT}
                value={item}
                maxLength={80}
                disabled={locked}
                onChange={(e) => setItem(e.target.value)}
              />
            </label>
            <label className={ROW}>
              Description
              <input
                suppressHydrationWarning
                className={INPUT}
                value={description}
                maxLength={200}
                placeholder="Leather, card inside"
                disabled={locked}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <label className={ROW}>
              Additional notes
              <input
                suppressHydrationWarning
                className={INPUT}
                value={notes}
                maxLength={200}
                placeholder="Around 5 PM, near billing"
                disabled={locked}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <label className={`${ROW} wide:mb-2`}>
              Speak in
              <select
                suppressHydrationWarning
                className={`${INPUT} cursor-pointer px-2`}
                value={language}
                disabled={locked}
                onChange={(e) => setLanguage(e.target.value as Language)}
              >
                {Object.entries(LANGUAGES).map(([name, own]) => (
                  <option key={name} value={name}>
                    {own ? `${name} · ${own}` : name}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={`${PRIMARY} mt-2 wide:hidden`}>
              Next: route and map
            </button>
          </div>
          <div
            className={`${step === 2 ? "flex" : "hidden"} flex-col gap-3 wide:contents`}
          >
            {(["from", "to"] as const).map((which) => (
              <EndField
                key={which}
                label={which === "from" ? "From" : "To"}
                end={which === "from" ? from : to}
                disabled={locked}
                picking={picking === which}
                near={me}
                onChange={(end) => changeEnd(which, end)}
                onLocate={() => fillMyLocation(which)}
                onPick={() => setPicking(picking === which ? null : which)}
              />
            ))}
            {LISTS.map(({ kind, label, hint }) => {
              const own = added.filter(
                (p) => p.visited === (kind === "visited"),
              );
              return (
                <Fragment key={kind}>
                  <EndField
                    label={label}
                    end={{ text: draft[kind] }}
                    near={me}
                    disabled={locked}
                    placeholder={hint}
                    picking={picking === kind}
                    onChange={({ text, placeId }) => {
                      setDraft((prev) => ({ ...prev, [kind]: text }));
                      if (placeId) addById(kind, placeId);
                    }}
                    onPick={() => setPicking(picking === kind ? null : kind)}
                  />
                  {own.length > 0 && (
                    <ul
                      aria-label={label}
                      className="flex max-h-28 flex-wrap wide:max-h-16 gap-1.5 overflow-y-auto pl-[5.25rem] wide:pl-[6.5rem]"
                    >
                      {own.map((p) => (
                        <li
                          key={p.id}
                          className="flex max-w-full items-center rounded bg-line pl-2 text-white"
                        >
                          <span className="truncate">{p.name}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${p.name}`}
                            disabled={locked}
                            onClick={() =>
                              changeAdded(added.filter((a) => a.id !== p.id))
                            }
                            className="grid size-10 shrink-0 place-items-center text-base wide:size-7 text-muted hover:text-white"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Fragment>
              );
            })}
            <label className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 wide:flex">
              <span className="shrink-0">Places to find along the route</span>
              <input
                suppressHydrationWarning
                type="range"
                min={0}
                max={MAX_ALONG}
                value={along}
                disabled={locked}
                onChange={(e) => changeAlong(Number(e.target.value))}
                className="order-last col-span-2 h-10 min-w-0 flex-1 cursor-pointer accent-lavender wide:order-none wide:h-6"
              />
              <output className="w-6 text-right text-base font-medium wide:w-5 wide:text-sm text-white tabular-nums">
                {along}
              </output>
            </label>
            <button
              type="submit"
              disabled={locked}
              className={`mt-1 ${stops.length ? SECONDARY : PRIMARY}`}
            >
              {searching ? "Searching..." : "Find places on my route"}
            </button>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-md bg-red-950 px-3 py-2 break-words text-red-100"
            >
              {error}
            </p>
          )}
        </form>

        <div
          ref={mapRef}
          className={`${step === 2 ? "grid" : "hidden"} wide:col-start-2 wide:row-span-2 wide:row-start-1 wide:grid wide:min-h-0`}
        >
          <GoogleMap
            me={me}
            routeCount={routeCount}
            route={route}
            stops={stops}
            from={from}
            to={to}
            picking={locked ? null : picking}
            onPin={dropPin}
            bends={bends}
            onBend={locked ? null : (next) => plan(added, next, false)}
          />
        </div>

        <section
          aria-label="Results"
          className={`${step === 2 ? "flex" : "hidden"} flex-col wide:flex wide:min-h-0 wide:overflow-y-auto ${SCROLL}`}
        >
          {stops.length === 0 ? (
            <p className="p-4 text-sm text-muted">
              Add places by search or by tapping the map, find more along your
              route, or both. The agent asks each one.
              {settings?.mode === "practice" &&
                " You play the person who answers."}
            </p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3 px-4 pt-3 pb-1 text-xs text-muted">
                <p>
                  {fresh
                    ? `${stops.length} ${stops.length === 1 ? "place" : "places"}. Tick any you visited`
                    : "Visited places first"}
                </p>
                <p className="shrink-0">Places from Google Maps</p>
              </div>
              <ol className="flex flex-col divide-y divide-line">
                {stops.map((stop, i) => (
                  <li
                    key={stop.id}
                    ref={i === activeIndex ? activeRef : undefined}
                    className={`scroll-my-4 px-4 py-3.5 wide:py-2 ${stop.status === "match" ? "bg-mint text-navy" : i === activeIndex ? "bg-panel" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-4 shrink-0 text-right text-sm tabular-nums ${stop.status === "match" ? "" : "text-muted"}`}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h2
                          className={`text-base font-medium break-words wide:text-sm ${DIM.includes(stop.status) ? "text-muted" : ""}`}
                        >
                          {stop.name}
                        </h2>
                        {stop.status === "match" && stop.whereFound && (
                          <p className="mt-1 text-sm break-words">
                            <span className="font-semibold">Where:</span>{" "}
                            {stop.whereFound}
                          </p>
                        )}
                        {stop.status === "match" && stop.whoHasIt && (
                          <p className="mt-1 text-sm break-words">
                            <span className="font-semibold">With:</span>{" "}
                            {stop.whoHasIt}
                          </p>
                        )}
                        {["match", "notfound"].includes(stop.status) &&
                          stop.notes && (
                            <p className="mt-1 text-sm break-words">
                              <span className="font-semibold">Notes:</span>{" "}
                              {stop.notes}
                            </p>
                          )}
                        {(stop.phone || stop.address) && (
                          <p
                            className={`mt-0.5 line-clamp-2 text-sm wide:mt-0 wide:line-clamp-1 wide:text-xs ${stop.status === "match" ? "" : "text-muted"}`}
                          >
                            {[stop.phone, stop.address]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                      <div className="max-w-[40%] shrink-0 text-right text-sm wide:text-xs">
                        {fresh ? (
                          <label className="flex -my-2 cursor-pointer items-center gap-2 py-3 text-muted wide:my-0 wide:py-1">
                            <input
                              type="checkbox"
                              className="size-5 accent-lavender wide:size-4"
                              checked={stop.visited}
                              onChange={(e) => {
                                const visited = e.target.checked;
                                setAdded((prev) =>
                                  prev.map((p) =>
                                    p.id === stop.id ? { ...p, visited } : p,
                                  ),
                                );
                                setStops((prev) =>
                                  prev.map((s) =>
                                    s.id === stop.id ? { ...s, visited } : s,
                                  ),
                                );
                              }}
                            />
                            Visited
                          </label>
                        ) : (
                          <>
                            <p
                              className={`font-medium ${LOOK[stop.status]}`}
                              aria-live="polite"
                            >
                              {STATUS_TEXT[stop.status]}
                            </p>
                            <p
                              className={
                                stop.status === "match" ? "" : "text-muted"
                              }
                            >
                              {stop.visited ? "visited" : "passed by"}
                            </p>
                          </>
                        )}
                      </div>
                    </div>

                    {phoning && stop.status === "reply" && (
                      <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                        <p className="col-span-2 text-muted">
                          No clear answer. The Calls tab has what was said. You
                          decide:
                        </p>
                        {([true, false] as const).map((yes) => (
                          <button
                            key={String(yes)}
                            type="button"
                            onClick={() =>
                              answerPhone(
                                calls.find(
                                  (c) =>
                                    c.placeId === stop.id &&
                                    c.status === "reply",
                                )?.id ?? "",
                                yes,
                              )
                            }
                            className={yes ? PRIMARY : SECONDARY}
                          >
                            {yes ? "Yes" : "No"}
                          </button>
                        ))}
                      </div>
                    )}

                    {i === activeIndex && (
                      <div className="mt-3 flex flex-col gap-3 text-sm">
                        {stop.status !== "failed" && (
                          <div className="flex flex-col gap-1.5">
                            {lines.length === 0 &&
                              stop.status === "calling" && (
                                <p className="text-muted">
                                  Connecting the agent...
                                </p>
                              )}
                            {lines.slice(-4).map((line, n) => (
                              <p key={n} className="break-words">
                                <span
                                  className={
                                    line.role === "agent"
                                      ? "text-muted"
                                      : "font-medium"
                                  }
                                >
                                  {line.role === "agent"
                                    ? "Agent: "
                                    : "Place: "}
                                </span>
                                {line.text}
                              </p>
                            ))}
                          </div>
                        )}
                        {stop.status === "calling" && (
                          <button
                            type="button"
                            onClick={() => callRef.current?.hangUp()}
                            className={SECONDARY}
                          >
                            End call
                          </button>
                        )}
                        {stop.status === "reply" && (
                          <div className="grid grid-cols-2 gap-3">
                            <p className="col-span-2 text-muted">
                              {reason} You decide:
                            </p>
                            <button
                              type="button"
                              onClick={() => answer(i, true)}
                              className={PRIMARY}
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              onClick={() => answer(i, false)}
                              className={SECONDARY}
                            >
                              No
                            </button>
                          </div>
                        )}
                        {stop.status === "failed" && (
                          <button
                            type="button"
                            onClick={() => ask(i)}
                            className={PRIMARY}
                          >
                            Try again
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {noMatch && (
                <p className="border-t border-line px-4 py-3 text-sm text-muted">
                  No luck at any of these places.
                </p>
              )}
              <div className="sticky bottom-0 mt-auto flex flex-col gap-2 wide:flex-row wide:items-center wide:justify-between wide:gap-3 border-t border-line bg-navy px-4 py-3">
                <p className="text-center text-sm text-muted wide:text-left wide:text-xs">
                  {settings &&
                    (settings.mode === "live" ? (
                      <span className="text-orange-300">
                        Calls go to the real places
                      </span>
                    ) : settings.mode === "test" ? (
                      "Calls go to the contacts you added"
                    ) : (
                      "Practice: you answer in this browser"
                    ))}
                </p>
                {busy ? (
                  <button type="button" onClick={reset} className={SECONDARY}>
                    Start over
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={begin}
                    onBlur={() => setConfirming(false)}
                    disabled={searching}
                    className={PRIMARY}
                  >
                    {confirming
                      ? `Yes, call ${stops.length} real ${stops.length === 1 ? "place" : "places"}`
                      : finished
                        ? "Find it again"
                        : "Find it"}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </main>

      {/* The search stays mounted above, so a call keeps going here. */}
      {tab === "calls" && (
        <main
          role="tabpanel"
          id="panel-calls"
          aria-labelledby="tab-calls"
          className="flex min-h-0 flex-1 flex-col"
        >
          {error && (
            <p
              role="alert"
              className="bg-red-950 px-4 py-2 text-sm break-words text-red-100"
            >
              {error}
            </p>
          )}
          <CallDashboard
            waiting={busy ? stops.filter((s) => s.status === "waiting") : []}
            onEnd={() => callRef.current?.hangUp()}
            onAnswer={(call, found) =>
              call.attemptId
                ? answerPhone(call.id, found)
                : answer(activeIndex, found)
            }
          />
        </main>
      )}

      {tab === "contacts" && settings && (
        <main
          role="tabpanel"
          id="panel-contacts"
          aria-labelledby="tab-contacts"
          className="flex min-h-0 flex-1 flex-col"
        >
          <Contacts
            settings={settings}
            places={needContacts ? stops.length : 0}
            onStart={begin}
            busy={busy}
            onSettings={(next) => {
              setSettings(next);
              setConfirming(false);
            }}
          />
        </main>
      )}
    </div>
  );
}
