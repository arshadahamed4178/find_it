import { post, type Lost, type Result } from "@/lib/agent";
import { addCall, readCalls, updateCall } from "@/lib/calls";
import type { CallMode, Stop } from "@/lib/stops";

const CHECK_EVERY = 3_000;
const RETRY_AFTER = 60_000;
const MAX_TRIES = 2; // the first call and one more
const LONGEST_CALL = 6 * 60_000; // ringing, three minutes of talk, and spare
const LONGEST_CHECK = 90_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Outcome = "match" | "notfound" | "reply" | "noanswer" | "failed";
type Details = Pick<Stop, "whereFound" | "whoHasIt" | "notes">;

const following = new Set<string>();

/** Checks one phone call until it is decided, and keeps its record current. */
async function follow(
  record: string,
  attemptId: string,
  since: number,
  onChecking?: () => void,
): Promise<{ outcome: Outcome; details: Details }> {
  let checkingSince = 0;
  let misses = 0;
  const unsure = (problem: string) => {
    updateCall(record, (c) => ({
      status: "reply",
      endedAt: c.endedAt ?? Date.now(),
      problem,
    }));
    return { outcome: "reply" as const, details: {} };
  };
  for (;;) {
    await sleep(CHECK_EVERY);
    let call: {
      state: string;
      seconds?: number;
      interactionId?: string;
    } & Partial<Result>;
    try {
      call = await post("/api/call/status", { attemptId, since });
      misses = 0;
    } catch (err) {
      if (++misses >= 10) return unsure((err as Error).message);
      continue;
    }
    if (call.state === "done") {
      const { whereFound, whoHasIt, notes, lines = [], seconds = 0 } = call;
      const details = { whereFound, whoHasIt, notes };
      const outcome =
        call.result === "match" || call.result === "notfound"
          ? call.result
          : "reply";
      updateCall(record, (c) => ({
        ...details,
        lines,
        interactionId: call.interactionId,
        status: outcome,
        endedAt: c.startedAt + seconds * 1000,
        problem:
          outcome === "reply"
            ? "The agent did not get a clear answer."
            : undefined,
      }));
      return { outcome, details };
    }
    if (call.state === "noanswer" || call.state === "failed") {
      updateCall(record, () => ({
        status: call.state as "noanswer" | "failed",
        problem:
          call.state === "failed" ? "The call could not connect." : undefined,
      }));
      return { outcome: call.state, details: {} };
    }
    if (call.state === "checking" && !checkingSince) {
      checkingSince = Date.now();
      updateCall(record, () => ({
        status: "checking",
        endedAt: checkingSince,
        interactionId: call.interactionId,
      }));
      onChecking?.();
    }
    if (
      (checkingSince && Date.now() - checkingSince > LONGEST_CHECK) ||
      Date.now() - since > LONGEST_CALL
    )
      return unsure("Sarvam has not sent a result for this call.");
  }
}

/** After a refresh, picks up the phone calls that were still going on. */
export function resumeCalls() {
  for (const c of readCalls()) {
    if (!c.attemptId || !["calling", "checking"].includes(c.status)) continue;
    if (following.has(c.id)) continue;
    following.add(c.id);
    follow(c.id, c.attemptId, c.startedAt).finally(() =>
      following.delete(c.id),
    );
  }
}

type Job = { stop: Stop; tries: number; waits: number; at: number };

/**
 * Rings every place, a few at a time, until one has the item. Calls that are
 * already ringing when a match comes in are left to finish.
 */
export function startPhoneSearch({
  mode,
  lines,
  testNumbers,
  search,
  stops,
  lost,
  onStop,
  onError,
  onDone,
}: {
  mode: CallMode;
  lines: number;
  testNumbers: number;
  search: string;
  stops: Stop[];
  lost: Omit<Lost, "placeName">;
  onStop: (id: string, change: Partial<Stop>) => void;
  onError: (message: string) => void;
  onDone: () => void;
}) {
  let stopped = false;
  const queue: Job[] = stops.map((stop) => ({
    stop,
    tries: 0,
    waits: 0,
    at: 0,
  }));
  // One call at a time to each of your own numbers.
  const free = Array.from({ length: testNumbers }, (_, i) => i);
  const recordOf = (job: Job) => `${search}:${job.stop.id}`;

  function drop(job: Job) {
    onStop(job.stop.id, { status: job.tries ? "noanswer" : "skipped" });
    if (job.tries) updateCall(recordOf(job), () => ({ status: "noanswer" }));
  }

  function stop() {
    stopped = true;
    queue.splice(0).forEach(drop);
  }

  async function ring(job: Job) {
    const { id } = job.stop;
    const record = recordOf(job);
    onStop(id, { status: "calling" });
    const testIndex = free.shift();
    try {
      const startedAt = Date.now();
      const answer = await dial({
        ...lost,
        mode,
        testIndex,
        placeId: id,
        placeName: job.stop.name,
      });
      if (answer.code === "nophone") {
        onStop(id, { status: "nophone" });
        return;
      }
      if (answer.code === "busy") {
        if (++job.waits > 10)
          throw new Error("Sarvam's lines stayed busy. Try again later.");
        job.at = Date.now() + 20_000;
        onStop(id, { status: job.tries ? "retrying" : "waiting" });
        if (stopped) drop(job);
        else queue.push(job);
        return;
      }
      const { attemptId, dialed } = answer;
      if (!attemptId) throw new Error(answer.error);
      if (job.tries++)
        updateCall(record, () => ({
          status: "calling",
          startedAt,
          endedAt: undefined,
          attemptId,
          interactionId: undefined,
          dialed,
          problem: undefined,
        }));
      else
        addCall({
          id: record,
          search,
          item: lost.objects,
          place: job.stop.name,
          placeId: id,
          address: job.stop.address,
          phone: job.stop.phone,
          visited: job.stop.visited,
          status: "calling",
          lines: [],
          mode,
          attemptId,
          dialed,
        });
      following.add(record);
      const { outcome, details } = await follow(
        record,
        attemptId,
        startedAt,
        () => onStop(id, { status: "checking" }),
      ).finally(() => following.delete(record));
      if (
        (outcome === "noanswer" || outcome === "failed") &&
        job.tries < MAX_TRIES &&
        !stopped
      ) {
        job.at = Date.now() + RETRY_AFTER;
        queue.push(job);
        onStop(id, { status: "retrying" });
        updateCall(record, () => ({ status: "retrying" }));
        return;
      }
      onStop(id, { ...details, status: outcome });
      if (outcome === "match") stop();
    } catch (err) {
      // The next place would most likely hit the same problem.
      onStop(id, { status: "failed" });
      updateCall(record, () => ({ status: "failed" }));
      onError((err as Error).message);
      stop();
    } finally {
      if (testIndex !== undefined) free.push(testIndex);
    }
  }

  async function line() {
    while (!stopped) {
      const job = queue.shift();
      if (!job) return;
      while (!stopped && Date.now() < job.at) await sleep(300);
      if (stopped) drop(job);
      else await ring(job);
    }
  }

  Promise.all(Array.from({ length: lines }, line)).then(onDone);
  return { stop };
}

/** Like post(), but keeps the code that says only this place has a problem. */
async function dial(body: unknown): Promise<{
  attemptId?: string;
  dialed?: string;
  code?: "nophone" | "busy";
  error?: string;
}> {
  const res = await fetch("/api/call/dial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const data = await res?.json().catch(() => null);
  return (
    data ?? {
      error: "Could not reach the app server. Is it still running?",
    }
  );
}
