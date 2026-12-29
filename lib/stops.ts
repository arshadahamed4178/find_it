import type { Point } from "@/lib/geo";

export type Status =
  | "waiting"
  | "calling" // the agent is talking to this shop
  | "checking" // the call is over; waiting for the agent's decision
  | "reply" // no clear decision, so the user picks
  | "failed" // the call could not start
  | "noanswer"
  | "retrying" // no answer, so it is called again shortly
  | "nophone" // Google has no phone number for it
  | "notfound"
  | "match"
  | "skipped";

/** Who answers: you in the browser, your own numbers, or the real places. */
export type CallMode = "practice" | "test" | "live";

/** Who will be called, as the server sees it. */
export type Settings = {
  mode: CallMode;
  debug: boolean; // contacts ring instead of real places
  forced: boolean; // .env.local keeps debug mode on
  problem: string | null;
  lines: number;
  testNumbers: number;
};

/** Where the browser remembers the debug mode switch. */
export const DEBUG_KEY = "find-it-debug";

export type Place = {
  id: string;
  name: string;
  address: string;
  phone: string;
  point: Point;
};

/** A place on the route: how far along it is (0 to 1) and how good a pick. */
export type Found = Place & { along: number; score: number };

export const MAX_ALONG = 40;

/** What the next tap on the map is for. */
export type Picking = "from" | "to" | "visited" | "passed";

export const PICK_HINT: Record<Picking, string> = {
  from: "Tap the map to set From",
  to: "Tap the map to set To",
  visited: "Tap a place you visited, or any spot",
  passed: "Tap a place you passed, or any spot",
};

export type Stop = Place & {
  visited: boolean;
  status: Status;
  whereFound?: string;
  whoHasIt?: string;
  notes?: string;
};

export type Route = { path: Point[] };

/** One end of the route. It is only usable once it has a placeId or a pin. */
export type End = { text: string; placeId?: string; pin?: Point };

export const isSet = (end: End) => Boolean(end.placeId || end.pin);
