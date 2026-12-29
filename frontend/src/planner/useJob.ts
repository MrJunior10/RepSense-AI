import { useEffect, useRef, useState } from "react";
import { apiFetch, limitMessage } from "../access";
import type { Connection } from "../api";

function release(token: string) {
  void apiFetch("/api/jobs", {
    method: "DELETE",
    headers: { "X-RepSense-Job": token },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}
const stages: Record<string, string> = {
  source: "Lesson preparation",
  create: "Create job",
  upload_link: "Validate upload link",
  upload: "Upload recording",
  start: "Start job",
  progress: "Check progress",
  exports: "Check audio export",
  download_link: "Validate download link",
  download: "Retrieve audio",
  audio: "Validate WAV",
};
const failures: Record<string, string> = {
  authentication: "Sarvam rejected authentication. Check backend configuration.",
  access: "Sarvam denied access. Confirm API entitlement for dubbing.",
  billing: "Check API billing and balance.",
  provider_limit: "Provider rate or usage limit reached.",
  provider_http: "Unexpected HTTP response from Sarvam.",
  request_rejected: "Sarvam rejected the request. Check the API contract and preset.",
  provider_failure: "Sarvam returned a service error.",
  invalid_response: "The response did not match the expected contract or size.",
  cloning_unconfirmed: "Cloning was not confirmed off. Upload blocked.",
  storage_unconfigured:
    "No verified storage account configured. Confirm the exact host with Sarvam.",
  storage_host: "Storage destination was not approved. Transfer blocked.",
  signed_url: "Signed link validation failed. Transfer blocked.",
  signed_length: "Signed link exceeds the 4096-character limit.",
  signed_scheme: "The storage link requires HTTPS.",
  signed_path: "Storage path contains unsupported characters or segments.",
  signed_job_path: "The Sarvam path does not match the expected job route.",
  signed_query: "Signed link exceeds the 40-field query limit.",
  signed_missing_sig: "The required sig parameter is missing.",
  signed_duplicate_sig: "The sig parameter appears more than once.",
  signed_empty_sig: "The sig parameter is empty.",
  signed_s3: "The S3 link does not match the expected signing parameters.",
  signed_s3_time: "The S3 link has expired or is not yet valid. Check the system clock.",
  storage_http: "Signed transfer rejected. Check storage permissions and expiry.",
  job_failed: "Sarvam reported a failed job. Check source compatibility and provider status.",
  job_deleted: "Sarvam reported that the job was deleted. RepSense stopped polling.",
  partial_failure: "Sarvam reported partial failure. The requested audio was not verified.",
  export_failed: "Sarvam reported a failed audio export.",
  stale_export: "The audio export was marked stale.",
  invalid_audio: "The download was not supported PCM WAV.",
  transport: "Connection failed during processing.",
  timeout: "Processing deadline reached. The provider may still be working.",
  local_failure: "Unexpected local processing failure.",
};
export function dubFailure(value: unknown) {
  const generic =
    "Dubbing failed without a recognized diagnostic. Check usage before another attempt.";
  if (!value || typeof value !== "object") return generic;
  const { stage, code, http } = value as Record<string, unknown>;
  if (
    typeof stage !== "string" ||
    !Object.hasOwn(stages, stage) ||
    typeof code !== "string" ||
    !Object.hasOwn(failures, code)
  )
    return generic;
  const status =
    typeof http === "number" && Number.isInteger(http) && http >= 300 && http <= 599
      ? ` · HTTP ${http}`
      : "";
  return `${stages[stage]} · ${code}${status}. ${failures[code]} No automatic retry. Check usage before resubmitting.`;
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
    let error =
      kind === "dub"
        ? "Could not confirm submission. A job may already exist. Check usage first."
        : "Processing failed. Check access and usage before trying again.";
    try {
      const r = await apiFetch(kind === "sheet" ? "/api/import" : "/api/academy/dub", {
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
              429:
                limitMessage(r) ??
                "Job capacity reached. Discard completed jobs or wait for them to expire.",
              503: "Lesson audio unavailable. Check local Academy preparation.",
            } as Record<number, string>
          )[r.status] ?? error;
        throw Error();
      }
      if (kind === "dub")
        error = "Could not verify local job status. Processing and charges may continue.";
      for (let i = 0; i < 100; i++) {
        await new Promise((resolve) => setTimeout(resolve, mode === "mock" ? 350 : 2000));
        signal.throwIfAborted();
        const response = await apiFetch("/api/jobs/status", options);
        if (!response.ok) throw Error();
        const data = await response.json();
        signal.throwIfAborted();
        if (data.kind !== kind || data.mode !== mode) throw Error();
        if (data.state === "completed") {
          if (kind === "sheet") receive(data.rows);
          else {
            error =
              "Could not retrieve a valid audio file from the local backend. Check usage before resubmitting.";
            const media = await apiFetch("/api/jobs/audio", options);
            if (!media.ok || media.headers.get("content-type") !== "audio/wav") throw Error();
            const blob = await media.blob();
            signal.throwIfAborted();
            if (blob.size < 44 || blob.size > 5000000) throw Error();
            receive(blob);
          }
          show(mode === "mock" ? "Demo complete" : "Processing complete");
          return;
        }
        if (kind === "dub" && (data.state === "failed" || data.state === "timeout")) {
          error = dubFailure(data.diagnostic);
          throw Error();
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
