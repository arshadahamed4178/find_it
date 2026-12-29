"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import RouteMap, { COLORS, type MapProps } from "@/components/route-map";
import type { Point } from "@/lib/geo";
import { loadGoogleMaps } from "@/lib/google-maps";
import { INDIA } from "@/lib/location";
import { PICK_HINT, type Stop } from "@/lib/stops";

const ACTIVE = ["calling", "checking", "reply"];
const latLng = ([lng, lat]: Point) => ({ lat, lng });

/** Google's own interactive map, or the simpler picture map if it can't load. */
export default function GoogleMap(
  props: MapProps & {
    routeCount: number; // goes up when the map should show everything again
    bends: Point[];
    onBend: ((bends: Point[]) => void) | null;
  },
) {
  const {
    me,
    route,
    stops,
    from,
    to,
    picking,
    onPin,
    routeCount,
    bends,
    onBend,
  } = props;
  const boxRef = useRef<HTMLDivElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [loadedMap, setMap] = useState<google.maps.Map | null>(null);
  const [info, setInfo] = useState<google.maps.InfoWindow | null>(null);
  const [failed, setFailed] = useState(false);
  // A refused map throws when used, so stop touching it.
  const map = failed ? null : loadedMap;

  useEffect(() => {
    let gone = false;
    loadGoogleMaps(() => setFailed(true))
      .then(() => {
        if (gone || !holderRef.current) return;
        setMap(
          new google.maps.Map(holderRef.current, {
            center: latLng(INDIA.center),
            zoom: INDIA.zoom,
            // Google's test map ID, which its newer markers require.
            mapId: "DEMO_MAP_ID",
            gestureHandling: "greedy", // one finger and plain scroll, as in the app
            streetViewControl: true,
            fullscreenControl: true,
            mapTypeControl: true,
          }),
        );
        setInfo(new google.maps.InfoWindow());
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, []);

  // The route line, and the view that shows all of it.
  useEffect(() => {
    if (!map || !route) return;
    const path = route.path.map(latLng);
    const line = new google.maps.Polyline({
      map,
      path,
      clickable: false,
      strokeOpacity: 0,
      icons: [
        {
          icon: {
            path: "M 0,-1 0,1",
            strokeColor: "#f97316",
            strokeOpacity: 1,
            strokeWeight: 5,
            scale: 3,
          },
          offset: "0",
          repeat: "16px",
        },
      ],
    });
    return () => line.setMap(null);
  }, [map, route]);

  // Show everything after a search or a new place, but not after a drag.
  const latest = useRef({ route, stops, onBend });
  useEffect(() => {
    latest.current = { route, stops, onBend };
  });
  const showAll = useCallback(() => {
    if (!map) return;
    const { route, stops } = latest.current;
    const points = [...(route?.path ?? []), ...stops.map((s) => s.point)];
    if (!points.length) return;
    const bounds = new google.maps.LatLngBounds();
    points.forEach((p) => bounds.extend(latLng(p)));
    if (points.length === 1) {
      map.setCenter(bounds.getCenter());
      map.setZoom(16);
    } else map.fitBounds(bounds, 56);
  }, [map]);
  useEffect(showAll, [showAll, routeCount]);

  // The blue dot, as on Google Maps. The map goes there until there is a route.
  useEffect(() => {
    if (!map || !me) return;
    const content = document.createElement("div");
    content.className = "map-me";
    const marker = new google.maps.marker.AdvancedMarkerElement({
      map,
      position: latLng(me),
      content,
      title: "You are here",
      zIndex: 0,
    });
    if (!latest.current.route) {
      map.setCenter(latLng(me));
      map.setZoom(15);
    }
    return () => {
      marker.map = null;
    };
  }, [map, me]);

  // Dragging the route: a dot follows the mouse along the line, and pulling it
  // away sends the route through that point. Clicking a placed dot removes it.
  const editable = Boolean(onBend) && !picking;
  useEffect(() => {
    if (!map || !route || !editable) return;
    const dot = (
      at: Point | google.maps.LatLng,
      kind: string,
      title: string,
    ) => {
      const content = document.createElement("div");
      content.className = "map-bend";
      content.dataset.bend = kind;
      return new google.maps.marker.AdvancedMarkerElement({
        map,
        position: Array.isArray(at) ? latLng(at) : at,
        content,
        title,
        gmpDraggable: true,
        gmpClickable: true,
        zIndex: 5,
      });
    };
    const place = (e: google.maps.MapMouseEvent): Point | null =>
      e.latLng && [e.latLng.lng(), e.latLng.lat()];

    let dragging = false;
    const line = new google.maps.Polyline({
      map,
      path: route.path.map(latLng),
      strokeOpacity: 0.01,
      strokeWeight: 26,
      zIndex: 2,
    });
    const middle = route.path[Math.floor(route.path.length / 2)];
    const handle = dot(middle, "new", "Drag to change the route");
    const follow = (e: google.maps.MapMouseEvent) => {
      if (!dragging && e.latLng) handle.position = e.latLng;
    };
    line.addListener("mousemove", follow);
    line.addListener("click", follow);
    handle.addListener("dragstart", () => (dragging = true));
    handle.addListener("dragend", (e: google.maps.MapMouseEvent) => {
      const at = place(e);
      if (at) latest.current.onBend?.([...bends, at]);
    });
    const placed = bends.map((bend, i) => {
      const marker = dot(bend, "set", "Drag to move, click to remove");
      marker.addListener("dragend", (e: google.maps.MapMouseEvent) => {
        const at = place(e);
        if (at)
          latest.current.onBend?.(bends.map((b, n) => (n === i ? at : b)));
      });
      marker.addEventListener("gmp-click", () =>
        latest.current.onBend?.(bends.filter((_, n) => n !== i)),
      );
      return marker;
    });
    return () => {
      line.setMap(null);
      [handle, ...placed].forEach((m) => (m.map = null));
    };
  }, [map, route, bends, editable]);

  // From and To.
  useEffect(() => {
    if (!map) return;
    const ends = [
      { end: from, name: "From", at: route?.path[0] ?? from.pin },
      { end: to, name: "To", at: route?.path.at(-1) ?? to.pin },
    ];
    const markers = ends.flatMap(({ end, name, at }) => {
      if (!at) return [];
      const dot = document.createElement("div");
      dot.className = "map-end";
      dot.dataset.end = name;
      dot.textContent = name;
      return new google.maps.marker.AdvancedMarkerElement({
        map,
        position: latLng(at),
        content: dot,
        title: `${name}: ${end.text}`,
      });
    });
    return () => markers.forEach((m) => (m.map = null));
  }, [map, route, from, to]);

  // The shops. Clicking one shows its details, as on Google Maps.
  useEffect(() => {
    if (!map || !info) return;
    const markers = stops.map((stop, i) => {
      const pin = new google.maps.marker.PinElement({
        background: COLORS[stop.status],
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        glyphText: stop.status === "match" ? "✓" : String(i + 1),
        scale: stop.status === "match" ? 1.5 : 1.15,
      });
      const holder = document.createElement("div");
      holder.dataset.status = stop.status;
      if (ACTIVE.includes(stop.status)) holder.className = "map-asking";
      holder.append(pin);
      const marker = new google.maps.marker.AdvancedMarkerElement({
        map,
        position: latLng(stop.point),
        content: holder,
        title: stop.name,
        gmpClickable: true,
        zIndex: ACTIVE.includes(stop.status) || stop.status === "match" ? 9 : 1,
      });
      marker.addEventListener("gmp-click", () => {
        info.setContent(details(stop));
        info.open({ map, anchor: marker });
      });
      return marker;
    });
    return () => markers.forEach((m) => (m.map = null));
  }, [map, info, stops]);

  // Bring the shop being asked, or the match, into view.
  const focus = stops.find(
    (s) => s.status === "calling" || s.status === "match",
  );
  const focusAt = focus?.point.join();
  useEffect(() => {
    if (map && focusAt)
      map.panTo(latLng(focusAt.split(",").map(Number) as Point));
  }, [map, focusAt]);

  useEffect(() => {
    if (!map) return;
    map.setOptions({ draggableCursor: picking ? "crosshair" : null });
    if (!picking) return;
    boxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    const listener = map.addListener(
      "click",
      (e: google.maps.MapMouseEvent | google.maps.IconMouseEvent) => {
        e.stop(); // a tap on a landmark should pin it, not open its card
        if (!e.latLng) return;
        const placeId = "placeId" in e ? (e.placeId ?? undefined) : undefined;
        onPin([e.latLng.lng(), e.latLng.lat()], placeId);
      },
    );
    return () => listener.remove();
  }, [map, picking, onPin]);

  if (failed) return <RouteMap key={routeCount} {...props} />;
  return (
    <div
      ref={boxRef}
      className="relative aspect-[4/5] max-h-[70dvh] w-full overflow-hidden rounded-xl border border-line bg-panel md:col-start-2 md:row-span-2 md:row-start-1 md:aspect-auto md:h-full md:max-h-none"
    >
      <div ref={holderRef} data-google-map className="absolute inset-0" />
      {!map && (
        <p className="absolute inset-0 grid place-items-center text-sm text-muted">
          Loading the map...
        </p>
      )}
      {map && stops.length > 0 && (
        <button
          type="button"
          onClick={showAll}
          className="absolute bottom-7 left-2.5 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-md hover:bg-slate-100"
        >
          Whole route
        </button>
      )}
      {map && picking && (
        <p
          role="status"
          className="absolute top-16 left-3 rounded-lg bg-navy px-3 py-2 text-sm shadow-lg"
        >
          {PICK_HINT[picking]}
        </p>
      )}
    </div>
  );
}

function details(stop: Stop) {
  const card = document.createElement("div");
  card.className = "map-card";
  const add = (tag: string, text?: string) => {
    if (!text) return;
    const line = document.createElement(tag);
    line.textContent = text;
    card.append(line);
  };
  add("strong", stop.name);
  add("p", stop.address);
  add("p", stop.phone);
  return card;
}
