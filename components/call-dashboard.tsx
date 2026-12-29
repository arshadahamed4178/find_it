"use client";

import { useEffect, useRef, useState } from "react";
import Recording from "@/components/recording";
import { clearCalls, isOpen, useCalls, type CallRecord } from "@/lib/calls";
import type { Stop } from "@/lib/stops";

const RESULT: Record<CallRecord["status"], { text: string; look: string }> = {
  calling: { text: "Live", look: "bg-route text-navy" },
  checking: { text: "Checking", look: "bg-route text-navy" },
  reply: { text: "Needs you", look: "bg-lavender text-navy" },
  match: { text: "Found", look: "bg-mint text-navy" },
  notfound: { text: "Not found", look: "bg-red-500 text-white" },
  noanswer: { text: "No answer", look: "bg-slate-500 text-white" },
  retrying: { text: "Retrying", look: "bg-slate-300 text-navy" },
  failed: { text: "Failed", look: "bg-amber-300 text-navy" },
  cancelled: { text: "Stopped", look: "bg-line text-muted" },
};
const BUTTON =
  "h-10 rounded-lg border border-line px-4 text-sm font-medium hover:border-lavender md:h-9";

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
  const detailRef = useRef<HTMLElement>(null);
  // Follow the newest call until the user picks one.
  const call = calls.find((c) => c.id === chosen) ?? calls[0];
  const count = (status: CallRecord["status"]) =>
    calls.filter((c) => c.status === status).length;
  const searches = [...new Set(calls.map((c) => c.search))].map((search) =>
    calls.filter((c) => c.search === search),
  );

  if (!call)
    return (
      <p className="rounded-xl border border-dashed border-line p-6 text-sm text-muted">
        No calls yet. Start a search and every call will show up here, with its
        transcript and result.
      </p>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ["Calls", calls.length],
          ["Found", count("match")],
          ["Not found", count("notfound")],
          ["Talk time", length(calls.reduce((sum, c) => sum + seconds(c), 0))],
        ].map(([name, value]) => (
          <div
            key={name}
            className="rounded-xl border border-line bg-panel px-3 py-2"
          >
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[330px_minmax(0,1fr)] lg:grid-cols-[400px_minmax(0,1fr)]">
        <section
          aria-label="All calls"
          className="flex flex-col gap-3 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] md:min-h-0 md:overflow-y-auto"
        >
          {searches.map((group, n) => {
            const match = group.find((c) => c.status === "match");
            return (
              <div key={group[0].search}>
                <h2 className="text-sm font-semibold break-words">
                  {group[0].item}
                </h2>
                <p className="mb-1.5 text-xs break-words text-muted">
                  {time(group[group.length - 1].startedAt)} ·{" "}
                  {match
                    ? `Found at ${match.place}`
                    : `${group.length} asked, not found yet`}
                </p>
                <ul className="flex flex-col gap-1">
                  {group.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-current={c.id === call.id}
                        onClick={() => {
                          setChosen(c.id);
                          detailRef.current?.scrollIntoView({
                            behavior: "smooth",
                            block: "nearest",
                          });
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border bg-panel px-2.5 py-1 text-left ${c.id === call.id ? "border-lavender" : "border-line hover:border-lavender/60"}`}
                      >
                        <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold">
                            {c.place}
                          </span>
                          <span className="shrink-0 text-xs text-muted">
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
                        className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-line px-2.5 py-1.5 text-sm text-muted"
                      >
                        <span className="truncate">{stop.name}</span>
                        <span className="shrink-0 text-xs">Up next</span>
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
            className="self-start text-xs text-muted underline hover:text-white"
          >
            {clearing ? "Click again to delete all calls" : "Clear history"}
          </button>
        </section>

        <section
          ref={detailRef}
          aria-label="Call details"
          className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4 md:min-h-0"
        >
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
            <div className="flex flex-wrap gap-2">
              {call.status === "calling" && !call.attemptId && (
                <button type="button" onClick={onEnd} className={BUTTON}>
                  End call
                </button>
              )}
              {call.status === "reply" && (
                <>
                  <button
                    type="button"
                    onClick={() => onAnswer(call, true)}
                    className="h-10 rounded-lg bg-mint px-6 text-sm font-semibold text-navy md:h-9"
                  >
                    Yes, found
                  </button>
                  <button
                    type="button"
                    onClick={() => onAnswer(call, false)}
                    className={BUTTON}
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
              <Recording key={call.interactionId} interactionId={call.interactionId} />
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
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${look}`}
    >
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
        `${call.mode === "test" ? "Your test" : "The place's"} ${call.dialed}`,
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
      className="flex max-h-[60dvh] flex-col gap-2 overflow-y-auto [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin] md:max-h-none md:min-h-0 md:flex-1"
    >
      {call.lines.map((line, n) => (
        <li
          key={n}
          className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words ${line.role === "agent" ? "self-start rounded-bl-sm bg-navy" : "self-end rounded-br-sm bg-lavender text-navy"}`}
        >
          <span className="block text-xs opacity-70">
            {line.role === "agent" ? "Agent" : "Place"}
          </span>
          {line.text}
        </li>
      ))}
    </ol>
  );
}
