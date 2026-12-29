import "server-only";
import { isHelpline } from "@/lib/helpline";
import type { Place } from "@/lib/stops";

export const PLACE_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "nationalPhoneNumber",
];

type GooglePlace = {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  location?: { latitude: number; longitude: number };
};

export function toPlace(p: GooglePlace): Place | null {
  if (!p?.location || !p.displayName?.text) return null;
  return {
    id: p.id,
    name: p.displayName.text,
    address: p.formattedAddress ?? "",
    phone: isHelpline(p.nationalPhoneNumber)
      ? ""
      : (p.nationalPhoneNumber ?? ""),
    point: [p.location.longitude, p.location.latitude],
  };
}

/** Calls a Google Maps API and turns its errors into readable ones. */
export async function google(
  url: string,
  key: string,
  mask: string,
  body?: unknown,
) {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": mask,
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(
      `Google Maps: ${data?.error?.message ?? `error ${res.status}`}`,
    );
  return data;
}

export function googleError(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  return message.startsWith("Google Maps:")
    ? message
    : "Could not reach Google Maps. Check your internet connection.";
}
