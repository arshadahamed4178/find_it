import type { Point } from "@/lib/geo";

/** Shown until the user's own position is known. */
export const INDIA = { center: [79, 22.5] as Point, zoom: 4.6 };

/** The device's position, or an error that says how to fix it. */
export function locate(): Promise<Point> {
  return new Promise((resolve, reject) => {
    // Browsers only share the position with https pages and localhost.
    if (!window.isSecureContext || !navigator.geolocation) {
      reject(
        new Error(
          "Location only works on localhost or an https address. Search for the place or drop a pin instead.",
        ),
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.longitude, coords.latitude]),
      (err) =>
        reject(
          new Error(
            err.code === err.PERMISSION_DENIED
              ? "Allow location access for this page in your browser, then press GPS again."
              : "Could not find your location. Turn on location on this device, then press GPS again.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  });
}
