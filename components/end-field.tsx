"use client";

import { useEffect, useId, useState } from "react";
import type { Point } from "@/lib/geo";
import { isSet, type End } from "@/lib/stops";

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
      className="relative col-span-2 flex items-center gap-2"
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <label htmlFor={id} className="w-14 shrink-0">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 gap-2">
        <input
          id={id}
          className={`h-10 w-full min-w-0 rounded-lg border bg-navy px-2.5 text-base md:h-9 md:text-sm text-ellipsis text-white placeholder:text-muted/60 ${done ? "border-mint/70" : "border-line"}`}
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
        {onLocate && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`Use my location for ${label}`}
            onClick={onLocate}
            className="h-10 shrink-0 rounded-lg border border-line px-2.5 font-medium text-white hover:border-lavender md:h-9"
          >
            GPS
          </button>
        )}
        {onPick && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={picking}
            aria-label={`Pin ${label.toLowerCase()} on the map`}
            onClick={onPick}
            className={`h-10 shrink-0 rounded-lg border px-2.5 font-medium md:h-9 ${picking ? "border-lavender bg-lavender text-navy" : "border-line text-white hover:border-lavender"}`}
          >
            Pin
          </button>
        )}
      </div>
      {open && (places.length > 0 || problem) && (
        // Keep focus in the field while a suggestion is being clicked.
        <div
          onMouseDown={(e) => e.preventDefault()}
          className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-lg border border-line bg-navy shadow-xl"
        >
          {places.length > 0 ? (
            <ul>
              {places.map((place) => (
                <li key={place.placeId}>
                  <button
                    type="button"
                    className="w-full px-3 py-2.5 text-left text-white hover:bg-panel focus-visible:bg-panel"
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
