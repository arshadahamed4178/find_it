"use client";

import { useEffect, useState } from "react";

const RETRY_MS = 4_000;
const MAX_TRIES = 8; // a recording can take a little while to appear

/**
 * Sarvam puts the agent on the left and the place on the right, which is odd
 * on headphones, so blend them. Any other kind of file is left as it is.
 */
function blend(file: ArrayBuffer): ArrayBuffer {
  const from = new DataView(file);
  const HEAD = 44;
  const plain =
    file.byteLength > HEAD &&
    from.getUint32(36) === 0x64617461 && // "data"
    from.getUint16(20, true) === 1 &&
    from.getUint16(22, true) === 2 &&
    from.getUint16(34, true) === 16;
  if (!plain) return file;
  const count = Math.floor((file.byteLength - HEAD) / 4);
  const out = new ArrayBuffer(HEAD + count * 2);
  new Uint8Array(out).set(new Uint8Array(file, 0, HEAD));
  const to = new DataView(out);
  to.setUint32(4, 36 + count * 2, true);
  to.setUint16(22, 1, true);
  to.setUint32(28, from.getUint32(24, true) * 2, true);
  to.setUint16(32, 2, true);
  to.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const at = HEAD + i * 4;
    const both = from.getInt16(at, true) + from.getInt16(at + 2, true);
    // Only one side usually speaks at a time, so add instead of averaging.
    to.setInt16(HEAD + i * 2, Math.max(-32768, Math.min(32767, both)), true);
  }
  return out;
}

/** Plays the recording of one finished call. */
export default function Recording({ interactionId }: { interactionId: string }) {
  const [src, setSrc] = useState("");
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0); // goes up when the user tries again

  useEffect(() => {
    const stop = new AbortController();
    let url = "";
    (async () => {
      for (let tries = 1; ; tries++) {
        const res = await fetch("/api/call/audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ interactionId }),
          signal: stop.signal,
        });
        if (res.ok) {
          const sound = blend(await res.arrayBuffer());
          if (stop.signal.aborted) return;
          url = URL.createObjectURL(
            new Blob([sound], { type: "audio/wav" }),
          );
          setSrc(url);
          return;
        }
        if (res.status !== 404) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error ?? "Could not load the recording.");
        }
        if (tries >= MAX_TRIES)
          throw new Error("Sarvam has no recording of this call yet.");
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        if (stop.signal.aborted) return;
      }
    })().catch((err: Error) => {
      if (!stop.signal.aborted)
        setProblem(
          err instanceof TypeError
            ? "Could not reach the app server."
            : err.message,
        );
    });
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [interactionId, round]);

  if (problem)
    return (
      <p className="text-sm text-muted">
        {problem}{" "}
        <button
          type="button"
          onClick={() => {
            setProblem("");
            setRound(round + 1);
          }}
          className="underline hover:text-white"
        >
          Try again
        </button>
      </p>
    );
  if (!src) return <p className="text-sm text-muted">Loading the recording...</p>;
  return (
    <audio
      controls
      src={src}
      aria-label="Call recording"
      className="h-10 w-full shrink-0 [color-scheme:dark]"
    />
  );
}
