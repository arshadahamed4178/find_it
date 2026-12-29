declare global {
  interface Window {
    findItMapsReady?: () => void;
    gm_authFailure?: () => void;
  }
}

let loading: Promise<void> | null = null;

async function load(onRefused: () => void) {
  const res = await fetch("/api/map-key", { method: "POST" });
  const { key } = await res.json();
  if (!res.ok || !key) throw new Error("No map key.");
  await new Promise<void>((resolve, reject) => {
    // Google calls this when it refuses the key, sometimes after loading.
    window.gm_authFailure = () => {
      onRefused();
      reject(new Error("Google refused the map key."));
    };
    window.findItMapsReady = resolve;
    setTimeout(() => reject(new Error("The map took too long.")), 12_000);
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: "weekly", loading: "async", libraries: "marker", region: "IN", callback: "findItMapsReady" })}`;
    script.async = true;
    script.onerror = () => reject(new Error("The map could not load."));
    document.head.append(script);
  });
}

/** Loads Google's interactive map code once for the whole page. */
export const loadGoogleMaps = (onRefused: () => void) =>
  (loading ??= load(onRefused));
