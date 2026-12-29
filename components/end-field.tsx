"use client";

import { useEffect, useId, useState } from "react";
import { INPUT } from "@/components/ui";
import type { Point } from "@/lib/geo";
import { isSet, type End } from "@/lib/stops";

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "1.5",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

type Suggestion = { placeId: string; text: string };

/** Picks a Google place, or a pin dropped on the map when `onPick` is given. */
export default function EndField({
  label,
  end,
  disabled,
  picking = false,
  placeholder = "Search a place",
  near,
  onChange,
  onPick,
  onLocate,
}: {
  label: string;
  end: End;
  disabled: boolean;
  picking?: boolean;
  placeholder?: string;
  onChange: (end: End) => void;
  onPick?: () => void;
  onLocate?: () => void;
  near: Point | null; // suggests places around here first
}) {
  const id = useId();
  const [places, setPlaces] = useState<Suggestion[]>([]);
  const [problem, setProblem] = useState("");
  const [focused, setFocused] = useState(false);
  const done = isSet(end);
  const query = done ? "" : end.text.trim();

  useEffect(() => {
    if (query.length < 3) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: query, near }),
          signal: abort.signal,
        });
        const data = await res.json();
        if (abort.signal.aborted) return;
        setPlaces(data.places ?? []);
        setProblem(
          data.error ?? (data.places?.length ? "" : "No matching place found."),
        );
      } catch {
        if (!abort.signal.aborted) setProblem("Could not load places.");
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [query, near]);

  const open = focused && query.length >= 3 && !disabled;

  return (
    <div
      className="relative grid grid-cols-[5.25rem_minmax(0,1fr)] items-center wide:grid-cols-[6.5rem_minmax(0,1fr)]"
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <label htmlFor={id} className="flex items-center gap-1.5">
        {label}
        {done && (
          <svg viewBox="0 0 16 16" className="size-3.5 text-mint" aria-hidden>
            <path d="m3 8.5 3.2 3.2L13 5" {...STROKE} strokeWidth="2" />
          </svg>
        )}
      </label>
      <div className="relative">
        <input
          suppressHydrationWarning
          id={id}
          className={`${INPUT} text-ellipsis ${onLocate ? "pr-24 wide:pr-20" : "pr-12 wide:pr-11"}`}
          value={end.text}
          maxLength={200}
          placeholder={placeholder}
          autoComplete="off"
          disabled={disabled}
          onChange={(e) => {
            setPlaces([]);
            setProblem("");
            onChange({ text: e.target.value });
          }}
        />
        <div className="absolute inset-y-0 right-1 flex items-center">
          {onLocate && (
            <button
              type="button"
              disabled={disabled}
              aria-label={`Use my location for ${label}`}
              onClick={onLocate}
              title="Use my location"
              className="grid size-11 place-items-center rounded wide:h-8 wide:w-9 text-muted hover:text-white"
            >
              <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden>
                <circle cx="10" cy="10" r="5" {...STROKE} />
                <path d="M10 2v3M10 15v3M2 10h3M15 10h3" {...STROKE} />
              </svg>
            </button>
          )}
          {onPick && (
            <button
              type="button"
              disabled={disabled}
              aria-pressed={picking}
              aria-label={`Pin ${label.toLowerCase()} on the map`}
              onClick={onPick}
              title="Choose on the map"
              className={`grid size-11 place-items-center rounded wide:h-8 wide:w-9 ${picking ? "bg-lavender text-navy" : "text-muted hover:text-white"}`}
            >
              <svg viewBox="0 0 20 20" className="size-[18px]" aria-hidden>
                <path
                  d="M10 18s5.5-5.2 5.5-9.5a5.5 5.5 0 0 0-11 0C4.5 12.8 10 18 10 18Z"
                  {...STROKE}
                />
                <circle cx="10" cy="8.5" r="1.8" {...STROKE} />
              </svg>
            </button>
          )}
        </div>
      </div>
      {open && (places.length > 0 || problem) && (
        // Keep focus in the field while a suggestion is being clicked.
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute top-full right-0 left-0 z-10 mt-1 overflow-hidden rounded-md border border-edge bg-panel shadow-lg wide:left-[6.5rem]"
        >
          {places.length > 0 ? (
            <ul>
              {places.map((place) => (
                <li key={place.placeId}>
                  <button
                    type="button"
                    className="w-full px-3 py-2.5 text-left text-white hover:bg-line focus-visible:bg-line"
                    onClick={() => onChange(place)}
                  >
                    {place.text}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p role="alert" className="px-3 py-2.5 break-words">
              {problem}
            </p>
          )}
          <p
            translate="no"
            className="border-t border-line px-3 py-1.5 text-xs"
          >
            Google Maps
          </p>
        </div>
      )}
    </div>
  );
}
