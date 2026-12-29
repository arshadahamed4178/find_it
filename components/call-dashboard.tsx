"use client";

import { useEffect, useRef, useState } from "react";
import Recording from "@/components/recording";
import { PRIMARY, SCROLL, SECONDARY } from "@/components/ui";
import { clearCalls, isOpen, useCalls, type CallRecord } from "@/lib/calls";
import type { Stop } from "@/lib/stops";

const RESULT: Record<CallRecord["status"], { text: string; look: string }> = {
  calling: { text: "Live", look: "text-orange-300" },
  checking: { text: "Checking", look: "text-orange-300" },
  reply: { text: "Needs you", look: "text-lavender" },
  match: { text: "Found", look: "text-mint" },
  notfound: { text: "Not found", look: "text-red-400" },
  noanswer: { text: "No answer", look: "text-slate-400" },
  retrying: { text: "Retrying", look: "text-slate-300" },
  failed: { text: "Failed", look: "text-amber-300" },
  cancelled: { text: "Stopped", look: "text-muted" },
};

const time = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const seconds = (call: CallRecord) =>
  call.endedAt ? Math.round((call.endedAt - call.startedAt) / 1000) : 0;

const length = (total: number) =>
  total < 60 ? `${total}s` : `${Math.floor(total / 60)}m ${total % 60}s`;

/** Follows every call: who was asked, what was said, and the result. */
export default function CallDashboard({
  waiting,
  onEnd,
  onAnswer,
}: {
  waiting: Stop[];
  onEnd: () => void;
  onAnswer: (call: CallRecord, found: boolean) => void;
}) {
  const calls = useCalls();
  const [chosen, setChosen] = useState("");
  const [clearing, setClearing] = useState(false);
  // Follow the newest call until the user picks one.
  const picked = calls.find((c) => c.id === chosen);
  const call = picked ?? calls[0];
  const count = (status: CallRecord["status"]) =>
    calls.filter((c) => c.status === status).length;
  const searches = [...new Set(calls.map((c) => c.search))].map((search) =>
    calls.filter((c) => c.search === search),
  );

  /** Phones show the list or one call, so go back to where the list was. */
  function backToList() {
    setChosen("");
    requestAnimationFrame(() =>
      document
        .getElementById(`call-${call.id}`)
        ?.scrollIntoView({ block: "center" }),
    );
  }

  if (!call)
    return (
      <p className="p-4 text-sm text-muted">
        No calls yet. Start a search and every call will show up here, with its
        transcript and result.
      </p>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <dl
        className={`${picked ? "hidden" : "grid"} grid-cols-4 gap-2 border-b border-line px-4 py-3 wide:flex wide:gap-x-8`}
      >
        {[
          ["Calls", calls.length],
          ["Found", count("match")],
          ["Not found", count("notfound")],
          ["Talk time", length(calls.reduce((sum, c) => sum + seconds(c), 0))],
        ].map(([name, value]) => (
          <div
            key={name}
            className="flex flex-col-reverse wide:flex-row wide:items-baseline wide:gap-2"
          >
            <dt className="text-xs text-muted wide:text-sm">{name}</dt>
            <dd className="text-lg font-semibold whitespace-nowrap tabular-nums wide:text-sm">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid min-h-0 flex-1 wide:grid-cols-[340px_minmax(0,1fr)] wide:lg:grid-cols-[400px_minmax(0,1fr)]">
        <section
          aria-label="All calls"
          className={`${picked ? "hidden" : "flex"} flex-col border-line wide:flex wide:min-h-0 wide:overflow-y-auto wide:border-r ${SCROLL}`}
        >
          {searches.map((group, n) => {
            const match = group.find((c) => c.status === "match");
            return (
              <div key={group[0].search}>
                <h2 className="px-4 pt-4 text-base font-semibold wide:pt-3 wide:text-sm break-words">
                  {group[0].item}
                </h2>
                <p className="px-4 pb-3 text-sm break-words wide:pb-2 wide:text-xs text-muted">
                  {time(group[group.length - 1].startedAt)} ·{" "}
                  {match
                    ? `Found at ${match.place}`
                    : `${group.length} asked, not found yet`}
                </p>
                <ul className="divide-y divide-line border-y border-line">
                  {group.map((c) => (
                    <li key={c.id} id={`call-${c.id}`}>
                      <button
                        type="button"
                        aria-current={c.id === call.id}
                        onClick={() => {
                          setChosen(c.id);
                          window.scrollTo(0, 0);
                        }}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left wide:py-2 ${c.id === call.id ? "wide:bg-line" : "hover:bg-panel"}`}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-base font-medium wide:text-sm">
                            {c.place}
                          </span>
                          <span className="mt-0.5 block truncate text-sm text-muted wide:mt-0 wide:text-xs">
                            {time(c.startedAt)}
                            {c.endedAt ? ` · ${length(seconds(c))}` : ""} ·{" "}
                            {c.visited ? "visited" : "passed by"}
                          </span>
                        </span>
                        <Badge status={c.status} />
                      </button>
                    </li>
                  ))}
                  {n === 0 &&
                    waiting.map((stop) => (
                      <li
                        key={stop.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 text-base text-muted wide:py-2 wide:text-sm"
                      >
                        <span className="truncate">{stop.name}</span>
                        <span className="shrink-0 text-sm wide:text-xs">
                          Up next
                        </span>
                      </li>
                    ))}
                </ul>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => {
              if (clearing) clearCalls();
              setClearing(!clearing);
            }}
            onBlur={() => setClearing(false)}
            className="self-start px-4 py-3.5 text-sm text-muted wide:py-3 wide:text-xs underline hover:text-white"
          >
            {clearing ? "Click again to delete all calls" : "Clear history"}
          </button>
        </section>

        <section
          aria-label="Call details"
          className={`${picked ? "flex" : "hidden"} flex-col gap-5 p-4 wide:flex wide:min-h-0 wide:gap-4 wide:px-6`}
        >
          <button
            type="button"
            onClick={backToList}
            className="-my-3 self-start py-3 text-sm text-muted underline wide:hidden"
          >
            All calls
          </button>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold break-words">
                {call.place}
              </h2>
              <p className="text-xs break-words text-muted">
                {[call.phone, call.address].filter(Boolean).join(" · ")}
              </p>
            </div>
            <Badge status={call.status} />
          </div>

          <Outcome call={call} />

          {isOpen(call) && (
            <div className="grid grid-cols-2 gap-2 wide:flex">
              {call.status === "calling" && !call.attemptId && (
                <button type="button" onClick={onEnd} className={SECONDARY}>
                  End call
                </button>
              )}
              {call.status === "reply" && (
                <>
                  <button
                    type="button"
                    onClick={() => onAnswer(call, true)}
                    className={PRIMARY}
                  >
                    Yes, found
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswer(call, false)}
                    className={SECONDARY}
                  >
                    No
                  </button>
                </>
              )}
            </div>
          )}

          {call.interactionId && call.status !== "calling" && (
            <>
              <h3 className="text-xs font-medium text-muted">Recording</h3>
              <Recording
                key={call.interactionId}
                interactionId={call.interactionId}
              />
            </>
          )}

          <h3 className="text-xs font-medium text-muted">Transcript</h3>
          <Transcript key={call.id} call={call} />
        </section>
      </div>
    </div>
  );
}

function Badge({ status }: { status: CallRecord["status"] }) {
  const { text, look } = RESULT[status];
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 text-sm font-medium wide:text-xs ${look}`}
    >
      <span
        className={`size-2 rounded-full bg-current ${status === "calling" ? "animate-pulse" : ""}`}
        aria-hidden
      />
      {text}
    </span>
  );
}

function Outcome({ call }: { call: CallRecord }) {
  const facts = [
    ["Item", call.item],
    [
      "Rang",
      call.dialed &&
        (call.mode === "test" ? call.dialed : `The place's ${call.dialed}`),
    ],
    ["Where it was found", call.whereFound],
    ["Who has it now", call.whoHasIt],
    ["Notes from the place", call.notes],
    ["Problem", call.problem],
    ["Decided by", call.byHand ? "You" : ""],
  ].filter(([, value]) => value);
  return (
    <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
      {facts.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs text-muted">{name}</dt>
          <dd className="text-sm break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Transcript({ call }: { call: CallRecord }) {
  const boxRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [call.lines.length]);

  if (!call.lines.length)
    return (
      <p className="text-sm text-muted">
        {call.status === "calling" || call.status === "checking"
          ? call.attemptId
            ? "On the phone. The transcript appears after the call."
            : "Connecting the agent..."
          : "Nothing was said on this call."}
      </p>
    );
  return (
    <ol
      ref={boxRef}
      className={`flex max-h-[60dvh] flex-col gap-3 overflow-y-auto wide:max-h-none wide:min-h-0 wide:flex-1 ${SCROLL}`}
    >
      {call.lines.map((line, n) => (
        <li
          key={n}
          className="grid max-w-3xl grid-cols-[3.5rem_minmax(0,1fr)] text-sm break-words"
        >
          <span
            className={line.role === "agent" ? "text-muted" : "font-medium"}
          >
            {line.role === "agent" ? "Agent" : "Place"}
          </span>
          <span>{line.text}</span>
        </li>
      ))}
    </ol>
  );
}
