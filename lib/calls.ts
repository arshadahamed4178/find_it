import { useSyncExternalStore } from "react";
import type { Line } from "@/lib/agent";
import type { CallMode, Status } from "@/lib/stops";

/** One call the agent made, kept in this browser so a refresh keeps it. */
export type CallRecord = {
  id: string;
  search: string; // calls from the same "Find it" click share this
  item: string;
  place: string;
  address: string;
  phone: string;
  visited: boolean;
  startedAt: number;
  endedAt?: number;
  status:
    Exclude<Status, "waiting" | "skipped" | "nophone"> | "cancelled";
  lines: Line[];
  whereFound?: string;
  whoHasIt?: string;
  notes?: string;
  problem?: string;
  mode?: CallMode; // not set: a call in the browser
  placeId?: string;
  attemptId?: string; // Sarvam's ID for a phone call
  interactionId?: string; // Sarvam's ID for the talk, to fetch its recording
  dialed?: string; // who was rung, without showing the number
  byHand?: boolean; // the user chose the result, not the agent
};

const KEY = "find-it-calls";
const KEEP = 100;
const NONE: CallRecord[] = [];
const listeners = new Set<() => void>();
let calls: CallRecord[] | null = null;

export const isOpen = (call: CallRecord) =>
  ["calling", "checking", "reply"].includes(call.status);

function read(): CallRecord[] {
  if (calls) return calls;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    // A refresh ends calls in the browser and planned retries. Phone calls
    // carry on, and resumeCalls() follows them again.
    calls = (saved as CallRecord[]).map((c) =>
      c.status === "retrying"
        ? { ...c, status: "noanswer" }
        : isOpen(c) && !c.attemptId
          ? { ...c, status: "cancelled" }
          : c,
    );
  } catch {
    calls = [];
  }
  return calls;
}

function write(next: CallRecord[]) {
  calls = next.slice(0, KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(calls));
  } catch {
    // Storage is full or blocked: the list still works until a refresh.
  }
  listeners.forEach((tell) => tell());
}

export const addCall = (call: Omit<CallRecord, "startedAt">) =>
  write([{ ...call, startedAt: Date.now() }, ...read()]);

export const updateCall = (
  id: string,
  change: (call: CallRecord) => Partial<CallRecord>,
) => write(read().map((c) => (c.id === id ? { ...c, ...change(c) } : c)));

export const readCalls = () => read();

/** Removes finished calls; one in progress stays. */
export const clearCalls = () => write(read().filter((c) => isOpen(c) || c.status === "retrying"));

/** Another tab changed the list: show the same here. */
function follow(e: StorageEvent) {
  if (e.key !== KEY) return;
  try {
    calls = JSON.parse(e.newValue ?? "[]");
  } catch {
    return;
  }
  listeners.forEach((tell) => tell());
}

function subscribe(tell: () => void) {
  if (!listeners.size) window.addEventListener("storage", follow);
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
    if (!listeners.size) window.removeEventListener("storage", follow);
  };
}

/** Every call, newest first. */
export const useCalls = () => useSyncExternalStore(subscribe, read, () => NONE);
