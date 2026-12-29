import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, limitMessage } from "../access";
import type { Connection, Language, Mode } from "../api";

export type Limits = { turns: number; seconds: number; silence: number; phrase: number };
export type Config = { discussion?: Limits; mode: Mode; model: string; speaker: string };
export class SpeechError extends Error {}
const messages: Record<number, string> = {
  402: "Speech credits exhausted. Use manual controls.",
  409: "Provider mode changed. Reload before continuing.",
  413: "Clip too large. Record a shorter clip.",
  415: "Unsupported recording format.",
  422: "Check the clip, language or text length.",
  429: "Speech limit reached. Check usage before trying again.",
  502: "Speech service returned no usable result.",
  503: "Speech unavailable. Check backend access or use manual controls.",
  504: "Speech timed out. Check usage before trying again.",
};
export function problem(error: unknown) {
  return error instanceof SpeechError
    ? error.message
    : "Speech unavailable. Check the connection and use manual controls.";
}
type Discovery = { config: Config | null; message: string; retry: boolean };
const checking: Discovery = { config: null, message: "Checking voice availability…", retry: false };
function unavailable(message: string): Discovery {
  return { config: null, message, retry: true };
}

async function discover(mode: Mode, signal: AbortSignal): Promise<Discovery> {
  const res = await apiFetch("/api/voice", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (res.status === 404)
    return unavailable("Voice route missing. Check the backend version and restart it.");
  if (!res.ok) return unavailable("Voice service unavailable. Check the backend connection.");
  const data = await res.json();
  if (data?.mode !== mode)
    return unavailable("Voice and coaching modes differ. Reload to check the active backend.");
  if (data.enabled === false)
    return unavailable(
      mode === "mock"
        ? "Mock voice is off. Start the backend with REPSENSE_VOICE=on for samples and tones."
        : "Live speech is off. The backend operator must configure and enable it.",
    );
  const model = data.settings?.model,
    speaker = data.settings?.speaker;
  if (
    data.enabled !== true ||
    typeof model !== "string" ||
    !model.trim() ||
    typeof speaker !== "string" ||
    !speaker.trim() ||
    (mode === "mock"
      ? model !== "mock" || speaker !== "test-tone"
      : model === "mock" || speaker === "test-tone")
  )
    return unavailable("Unexpected voice settings. Check the backend version and reload.");
  const discussion: Limits | undefined = data.discussion;
  const allowed = (n: number, min: number, max: number) =>
    Number.isInteger(n) && n >= min && n <= max;
  if (
    discussion !== undefined &&
    (!discussion ||
      mode !== "live" ||
      !allowed(discussion.turns, 1, 12) ||
      !allowed(discussion.seconds, 60, 600) ||
      !allowed(discussion.silence, 15, 45) ||
      !allowed(discussion.phrase, 6, 12))
  )
    return unavailable("Unexpected discussion limits. Check the backend version.");
  return { config: { mode, model, speaker, discussion }, message: "", retry: false };
}

export function useVoiceConfig(connection: Connection, visible: boolean) {
  const [result, setResult] = useState<Discovery>(checking);
  const pending = useRef<AbortController | null>(null);
  const recheck = useCallback(() => {
    pending.current?.abort();
    setResult(checking);
    if (!visible || (connection !== "mock" && connection !== "live")) return;
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    discover(connection, signal)
      .then((next) => {
        if (!signal.aborted) setResult(next);
      })
      .catch(() => {
        if (!signal.aborted)
          setResult(unavailable("Voice check failed. Check the backend and connection."));
      });
  }, [connection, visible]);
  useEffect(() => {
    recheck();
    return () => pending.current?.abort();
  }, [recheck]);
  const current =
    connection === "offline"
      ? { ...checking, message: "Voice unavailable while the coach is offline." }
      : !visible ||
          connection === "checking" ||
          (result.config && result.config.mode !== connection)
        ? checking
        : result;
  return { ...current, recheck };
}

async function post(
  path: string,
  signal: AbortSignal,
  body: Blob | string,
  headers: Record<string, string>,
) {
  const response = await apiFetch(path, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    headers,
    body,
  });
  if (!response.ok)
    throw new SpeechError(
      limitMessage(response) ?? messages[response.status] ?? "Speech request failed.",
    );
  return response;
}

export async function transcribe(
  config: Config,
  language: Language,
  input: Blob | string,
  signal: AbortSignal,
  discussion = false,
): Promise<string> {
  const { mode } = config;
  if ((mode === "mock") !== (typeof input === "string"))
    throw new SpeechError("Unexpected voice mode.");
  const response =
    typeof input === "string"
      ? await post("/api/voice/sample", signal, JSON.stringify({ language, mode, sample: input }), {
          "Content-Type": "application/json",
        })
      : await post(
          discussion && config.discussion ? "/api/voice/discussion" : "/api/voice/transcribe",
          signal,
          input,
          {
            "Content-Type": "audio/wav",
            "X-RepSense-Mode": mode,
            "X-RepSense-Language": language,
          },
        );
  const data = await response.json();
  if (
    data?.mode !== mode ||
    data.language !== language ||
    typeof data.transcript !== "string" ||
    !data.transcript.trim() ||
    data.transcript.length > 500
  )
    throw new SpeechError("Invalid transcript. Use text or try again.");
  return data.transcript;
}

export async function dictate(
  config: Config,
  language: Language,
  input: Blob | string,
  signal: AbortSignal,
) {
  const { mode } = config;
  if ((mode === "mock") !== (typeof input === "string"))
    throw new SpeechError("Unexpected journal mode.");
  const response =
    typeof input === "string"
      ? await post("/api/journal/sample", signal, JSON.stringify({ mode }), {
          "Content-Type": "application/json",
        })
      : await post("/api/journal/dictate", signal, input, {
          "Content-Type": "audio/wav",
          "X-RepSense-Mode": mode,
          "X-RepSense-Language": language,
        });
  const result = await response.json();
  if (
    result?.mode !== mode ||
    result.language !== language ||
    typeof result.text !== "string" ||
    !result.text.trim() ||
    result.text.length > 1200 ||
    /[\p{Cc}]/u.test(result.text.replace(/[\r\n\t]/g, ""))
  )
    throw new SpeechError("Invalid journal draft. Type a reflection instead.");
  return result.text;
}

export async function synthesize(
  config: Config,
  language: Language,
  text: string,
  signal: AbortSignal,
) {
  const response = await post(
    "/api/voice/synthesize",
    signal,
    JSON.stringify({ text, language, mode: config.mode }),
    { "Content-Type": "application/json" },
  );
  if (
    response.headers.get("X-RepSense-Mode") !== config.mode ||
    response.headers.get("Content-Type") !== "audio/wav"
  )
    throw new SpeechError("Invalid audio response.");
  const clip = await response.blob();
  if (clip.size < 46 || clip.size > 2880044) throw new SpeechError("Invalid audio response.");
  return clip;
}
