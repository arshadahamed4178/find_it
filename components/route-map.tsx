"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  crispView,
  fitView,
  moveView,
  projection,
  sharpLayer,
  wideLayer,
  type Layer,
  type Point,
  type View,
} from "@/lib/geo";
import { INDIA } from "@/lib/location";
import {
  PICK_HINT,
  type End,
  type Picking,
  type Route,
  type Status,
  type Stop,
} from "@/lib/stops";

const KEEP_IMAGES = 5;

type Gesture = { view: View; middle: Point; spread: number };

const calm = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const COLORS: Record<Status, string> = {
  waiting: "#4f46e5",
  calling: "#f97316",
  checking: "#f97316",
  reply: "#f97316",
  failed: "#dc2626",
  notfound: "#dc2626",
  noanswer: "#64748b",
  retrying: "#94a3b8",
  nophone: "#94a3b8",
  match: "#059669",
  skipped: "#94a3b8",
};

export type MapProps = {
  me: Point | null;
  route: Route | null;
  stops: Stop[];
  from: End;
  to: End;
  picking: Picking | null;
  onPin: (point: Point, placeId?: string) => void;
};

export default function RouteMap({
  me,
  route,
  stops,
  from,
  to,
  picking,
  onPin,
}: MapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [broken, setBroken] = useState({ src: "", message: "" });
  // Where the user moved the map to; until then it fits the route by itself.
  const [moved, setMoved] = useState<View | null>(null);
  // The view the map images were last requested for, and those that arrived.
  const [settled, setSettled] = useState<View | null>(null);
  const [loaded, setLoaded] = useState<Layer[]>([]);
  const live = useRef<View>(INDIA); // newest view, for events between renders
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture | null>(null);
  const tap = useRef<Point | null>(null); // set while a touch could be a tap
  const speed = useRef({ x: 0, y: 0, at: 0 });
  const frame = useRef(0);

  useEffect(() => {
    if (picking)
      boxRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [picking]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(() => {
      // Wait for resizing to settle: each new size is a new map image.
      clearTimeout(timer);
      timer = setTimeout(
        () => setSize({ width: box.clientWidth, height: box.clientHeight }),
        120,
      );
    });
    observer.observe(box);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const { width, height } = size;

  async function reportBroken(src: string) {
    setBroken({ src, message: "" });
    const data = await fetch(src)
      .then((res) => res.json())
      .catch(() => null);
    if (data?.error) setBroken({ src, message: data.error });
  }
  const home = crispView(
    (route || stops.length) && width
      ? fitView(
          [...(route?.path ?? []), ...stops.map((s) => s.point)],
          width,
          height,
        )
      : me
        ? { center: me, zoom: 14 }
        : INDIA,
    width,
    height,
  );
  const view = moved ?? home;
  const { center, zoom } = view;
  const [lng, lat] = center;

  useEffect(() => {
    live.current = { center: [lng, lat], zoom };
    // Ask for new images only once the map has stopped moving.
    const timer = setTimeout(
      () => setSettled({ center: [lng, lat], zoom }),
      160,
    );
    return () => clearTimeout(timer);
  }, [lng, lat, zoom]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const map = width ? projection(view, width, height) : null;
  const sharp = width && settled ? sharpLayer(settled, width, height) : null;
  // The newest images go on top; the sharp one covers everything once loaded.
  const wanted = sharp ? [wideLayer(sharp), sharp] : [];
  const layers = [
    ...loaded.filter((l) => !wanted.some((w) => w.src === l.src)),
    ...wanted,
  ];

  const path = map && route ? route.path.map(map.project) : [];
  const ends = map
    ? [
        { end: from, p: path[0] ?? (from.pin && map.project(from.pin)) },
        { end: to, p: path.at(-1) ?? (to.pin && map.project(to.pin)) },
      ]
    : [];
  const onScreen = ([x, y]: Point) => x > 0 && y > 0 && x < width && y < height;

  function show(next: View) {
    live.current = next;
    setMoved(next);
  }

  /** Calls `step` with 0 to 1 over `ms`, until something else moves the map. */
  function animate(ms: number, step: (t: number) => void) {
    cancelAnimationFrame(frame.current);
    if (calm()) return step(1);
    let start = 0;
    const tick = (now: number) => {
      start ||= now;
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      step(t);
      if (t < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  function zoomBy(step: number, at: Point = [width / 2, height / 2]) {
    const from = live.current;
    animate(220, (t) =>
      show(
        moveView(from, at, at, from.zoom + step * t * (2 - t), width, height),
      ),
    );
  }

  // React's wheel events cannot stop the page scrolling, so listen directly.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || !width) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(frame.current);
      const rect = box.getBoundingClientRect();
      const at: Point = [e.clientX - rect.left, e.clientY - rect.top];
      const pixels = e.deltaY * (e.deltaMode === 1 ? 33 : 1);
      // Trackpad pinches arrive as small ctrl + wheel steps.
      const step = Math.max(
        -0.6,
        Math.min(0.6, -pixels / (e.ctrlKey ? 90 : 260)),
      );
      const next = moveView(
        live.current,
        at,
        at,
        live.current.zoom + step,
        width,
        height,
      );
      live.current = next;
      setMoved(next);
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [width, height]);

  /** Restarts the gesture from here, whenever a finger is added or lifted. */
  function measure() {
    const points = [...pointers.current.values()];
    const [a, b = a] = points;
    return {
      middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point,
      spread: Math.hypot(a[0] - b[0], a[1] - b[1]),
    };
  }

  function position(e: PointerEvent<HTMLDivElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }

  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || pointers.current.size > 1) return;
    cancelAnimationFrame(frame.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = position(e);
    tap.current = pointers.current.size ? null : at;
    pointers.current.set(e.pointerId, at);
    speed.current = { x: 0, y: 0, at: e.timeStamp };
    gesture.current = { view: live.current, ...measure() };
  }

  function pointerMove(e: PointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(e.pointerId);
    const start = gesture.current;
    if (!last || !start) return;
    const at = position(e);
    pointers.current.set(e.pointerId, at);
    if (tap.current) {
      // Ignore the small wobble of a tap.
      if (Math.hypot(at[0] - tap.current[0], at[1] - tap.current[1]) <= 6)
        return;
      tap.current = null;
    }
    const ms = Math.max(1, e.timeStamp - speed.current.at);
    speed.current = {
      x: 0.6 * speed.current.x + (0.4 * (at[0] - last[0])) / ms,
      y: 0.6 * speed.current.y + (0.4 * (at[1] - last[1])) / ms,
      at: e.timeStamp,
    };
    const { middle, spread } = measure();
    const pinch = start.spread > 10 && spread > 10 ? spread / start.spread : 1;
    show(
      moveView(
        start.view,
        start.middle,
        middle,
        start.view.zoom + Math.log2(pinch),
        width,
        height,
      ),
    );
  }

  function pointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size) {
      gesture.current = { view: live.current, ...measure() };
      speed.current = { x: 0, y: 0, at: e.timeStamp };
      return;
    }
    gesture.current = null;
    if (tap.current) {
      if (picking && map && e.type === "pointerup")
        onPin(map.unproject(position(e)));
      tap.current = null;
      return;
    }
    // Glide to a stop after a quick drag.
    const { x, y, at } = speed.current;
    if (e.timeStamp - at > 60 || Math.hypot(x, y) < 0.3 || calm()) return;
    const from = live.current;
    const origin: Point = [0, 0];
    animate(450, (t) => {
      const far = 150 * t * (2 - t);
      show(
        moveView(from, origin, [x * far, y * far], from.zoom, width, height),
      );
    });
  }

  return (
    <div
      ref={boxRef}
      className="relative aspect-[5/4] w-full overflow-hidden rounded-xl border border-line bg-panel md:col-start-2 md:row-span-2 md:row-start-1 md:aspect-auto md:h-full"
    >
      <div
        data-map
        className={`absolute inset-0 touch-none overflow-hidden select-none ${picking ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={pointerUp}
        onDoubleClick={(e) => {
          if (picking) return;
          const rect = e.currentTarget.getBoundingClientRect();
          zoomBy(1, [e.clientX - rect.left, e.clientY - rect.top]);
        }}
      >
        {map &&
          layers.map((l) => {
            const scale = 2 ** (zoom - l.zoom);
            const [x, y] = map.project(l.center);
            const ready = loaded.some((done) => done.src === l.src);
            return (
              // eslint-disable-next-line @next/next/no-img-element -- keyed proxy image
              <img
                key={l.src}
                src={l.src}
                alt=""
                draggable={false}
                width={l.w}
                height={l.h}
                style={{
                  width: l.w,
                  height: l.h,
                  opacity: ready ? 1 : 0,
                  transform: `translate(${x - (l.w * scale) / 2}px, ${y - (l.h * scale) / 2}px) scale(${scale})`,
                }}
                className="absolute top-0 left-0 max-w-none origin-top-left"
                onLoad={() =>
                  setLoaded((prev) =>
                    [...prev.filter((p) => p.src !== l.src), l].slice(
                      -KEEP_IMAGES,
                    ),
                  )
                }
                onError={() => {
                  if (l.src === sharp?.src) reportBroken(l.src);
                }}
              />
            );
          })}
        {map && (
          <svg
            width={width}
            height={height}
            className="absolute inset-0"
            role="img"
            aria-label={
              route
                ? `Map from ${from.text} to ${to.text} with ${stops.length} stops`
                : "Map"
            }
          >
            {path.length > 0 && (
              <polyline
                points={path.map((p) => p.join()).join(" ")}
                fill="none"
                stroke="#f97316"
                strokeWidth="4"
                strokeDasharray="10 7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            {ends.map(({ end, p }, i) =>
              p && onScreen(p) ? (
                <g key={i}>
                  <circle
                    cx={p[0]}
                    cy={p[1]}
                    r="8"
                    fill="#fff"
                    stroke="#0f1428"
                    strokeWidth="4"
                  />
                  <Label
                    x={p[0]}
                    y={p[1] + (i ? -18 : 28)}
                    text={end.pin ? (i ? "To (pin)" : "From (pin)") : end.text}
                    width={width}
                  />
                </g>
              ) : null,
            )}
            {stops.map((stop, i) => {
              const [x, y] = map.project(stop.point);
              const active = ["calling", "checking", "reply"].includes(
                stop.status,
              );
              return (
                <g key={stop.id} data-status={stop.status}>
                  {active && (
                    <circle
                      className="stop-ring"
                      cx={x}
                      cy={y}
                      r="15"
                      fill="#f97316"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={stop.status === "match" ? 18 : 14}
                    fill={COLORS[stop.status]}
                    stroke="#fff"
                    strokeWidth="3"
                  />
                  {stop.status === "match" ? (
                    <path
                      d={`M${x - 7} ${y}l5 6 9 -11`}
                      fill="none"
                      stroke="#fff"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <text
                      x={x}
                      y={y + 4.5}
                      textAnchor="middle"
                      fontSize="13"
                      fontWeight="600"
                      fill="#fff"
                    >
                      {i + 1}
                    </text>
                  )}
                  {(active || stop.status === "match") && onScreen([x, y]) && (
                    <Label
                      x={x}
                      y={y + 5}
                      text={stop.name}
                      width={width}
                      beside
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-lg bg-navy text-xl shadow-lg">
        <button
          type="button"
          aria-label="Zoom in"
          className="size-11 hover:bg-panel"
          onClick={() => zoomBy(1)}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          className="size-11 border-t border-line hover:bg-panel"
          onClick={() => zoomBy(-1)}
        >
          −
        </button>
        <button
          type="button"
          aria-label={route ? "Show the whole route" : "Reset the map"}
          title={route ? "Show the whole route" : "Reset the map"}
          className="grid size-11 place-items-center border-t border-line hover:bg-panel"
          onClick={() => {
            cancelAnimationFrame(frame.current);
            setMoved(null);
          }}
        >
          <svg viewBox="0 0 20 20" className="size-5" aria-hidden>
            <path
              d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      {(picking || (sharp && broken.src === sharp.src)) && (
        <p
          role="status"
          className="absolute top-3 right-16 left-3 rounded-lg bg-navy px-3 py-2 text-sm"
        >
          {sharp && broken.src === sharp.src
            ? broken.message || "Loading the map failed."
            : picking && PICK_HINT[picking]}
        </p>
      )}
    </div>
  );
}

function Label({
  x,
  y,
  text,
  width,
  beside = false,
}: {
  x: number;
  y: number;
  text: string;
  width: number;
  beside?: boolean;
}) {
  const short = text.length > 22 ? `${text.slice(0, 21).trimEnd()}…` : text;
  const half = short.length * 4 + 4;
  // Beside a dot, sit on the right unless the text would run off the map.
  const centre = beside
    ? x + (x + 24 + half * 2 > width ? -1 : 1) * (22 + half)
    : x;
  return (
    <text
      x={Math.min(Math.max(centre, half), Math.max(half, width - half))}
      y={y}
      textAnchor="middle"
      fontSize="13"
      fontWeight="600"
      fill="#0f1428"
      stroke="#fff"
      strokeWidth="4"
      strokeLinejoin="round"
      paintOrder="stroke"
    >
      {short}
    </text>
  );
}
