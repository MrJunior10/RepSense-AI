import { useEffect, useRef, useState } from "react";
import type { Connection } from "../api";

function release(token: string) {
  void fetch("/api/jobs", {
    method: "DELETE",
    headers: { "X-RepSense-Job": token },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}
const statuses: Record<string, string> = {
  queued: "Queued",
  uploading: "Submitting",
  processing: "Processing",
  exporting: "Preparing audio",
};
export function useJob(mode: Connection, kind: "sheet" | "dub") {
  const active = useRef<{ token: string; abort: AbortController } | null>(null);
  const [status, show] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      const job = active.current;
      active.current = null;
      if (job) {
        job.abort.abort();
        release(job.token);
      }
    },
    [],
  );
  function cancel() {
    const job = active.current;
    active.current = null;
    if (job) {
      job.abort.abort();
      release(job.token);
    }
    setBusy(false);
    show(job ? "Stopped locally. A submitted provider job may still run and incur charges." : "");
  }
  async function start(body: File | string, receive: (result: unknown) => void) {
    if (active.current || !(mode === "live" || mode === "mock")) return;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const abort = new AbortController();
    active.current = { token, abort };
    const headers = { "X-RepSense-Job": token };
    const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(195000)]);
    const options = { headers, signal, redirect: "error", cache: "no-store" } as const;
    setBusy(true);
    show("Submitting…");
    let error = "Processing failed. Check access and usage before trying again.";
    try {
      const r = await fetch(kind === "sheet" ? "/api/import" : "/api/academy/dub", {
        ...options,
        method: "POST",
        body,
        headers: {
          ...headers,
          "Content-Type": typeof body === "string" ? "application/json" : body.type,
          "X-RepSense-Confirm": "yes",
          "X-RepSense-Mode": mode,
        },
      });
      if (!r.ok) {
        error =
          (
            {
              403: "Disabled in this backend. Check feature access.",
              409: "Job active or provider changed. Check before resubmitting.",
              413: "File too large.",
              422: "Unsupported file or tutorial. Check the requirements.",
              429: "Local allowance reached.",
              503: "Lesson audio unavailable. Check local Academy preparation.",
            } as Record<number, string>
          )[r.status] ?? error;
        throw Error();
      }
      for (let i = 0; i < 100; i++) {
        await new Promise((resolve) => setTimeout(resolve, mode === "mock" ? 350 : 2000));
        signal.throwIfAborted();
        const response = await fetch("/api/jobs/status", options);
        if (!response.ok) throw Error();
        const data = await response.json();
        signal.throwIfAborted();
        if (data.kind !== kind || data.mode !== mode) throw Error();
        if (data.state === "completed") {
          if (kind === "sheet") receive(data.rows);
          else {
            const media = await fetch("/api/jobs/audio", options);
            if (!media.ok || media.headers.get("content-type") !== "audio/wav") throw Error();
            const blob = await media.blob();
            signal.throwIfAborted();
            if (blob.size < 44 || blob.size > 5000000) throw Error();
            receive(blob);
          }
          show(mode === "mock" ? "Demo complete" : "Processing complete");
          return;
        }
        if (data.state === "timeout") error = "Timed out. Processing and charges may continue.";
        if (typeof data.state !== "string" || !Object.hasOwn(statuses, data.state)) throw Error();
        show(`${statuses[data.state]}…`);
      }
      throw Error();
    } catch {
      if (!abort.signal.aborted)
        show(signal.aborted ? "Timed out locally. Check provider usage." : error);
    } finally {
      if (active.current?.token === token) {
        active.current = null;
        release(token);
        setBusy(false);
      }
    }
  }
  return { status, busy, start, cancel };
}
