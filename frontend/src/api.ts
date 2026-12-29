import { apiFetch, limitMessage } from "./access";
import type { WorkoutSummary } from "./training/types";
export const languages = {
  en: "English",
  hi: "हिन्दी",
  bn: "বাংলা",
  ta: "தமிழ்",
  te: "తెలుగు",
  mr: "मराठी",
  gu: "ગુજરાતી",
  kn: "ಕನ್ನಡ",
  ml: "മലയാളം",
  pa: "ਪੰਜਾਬੀ",
  or: "ଓଡ଼ିଆ",
} as const;
export type Language = keyof typeof languages;
export type Mode = "mock" | "live";
export type Connection = Mode | "checking" | "offline";

export type DubReadiness = "off" | "sarvam-only" | "pinned" | "invalid" | "used";
export type Features = {
  tone?: boolean;
  review: boolean;
  companion: boolean;
  companionNotice: string;
  dubbing: DubReadiness;
};
export async function checkHealth(
  signal: AbortSignal,
  features?: (config: Features) => void,
): Promise<Mode> {
  const response = await apiFetch("/api/health", {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (response.ok) {
    const data = await response.json();
    if (data?.status === "ok" && (data.mode === "mock" || data.mode === "live")) {
      if (!signal.aborted && data.mode === "mock")
        features?.({
          review: false,
          companion: false,
          companionNotice: "",
          dubbing: "off",
          tone: response.headers?.get("X-RepSense-Academy") === "tone",
        });
      if (!signal.aborted && data.mode === "live") {
        const agent = response.headers?.get("X-RepSense-Companion");
        const dub = response.headers?.get("X-RepSense-Dubbing");
        features?.({
          review: response.headers?.get("X-RepSense-Review") === "on",
          companion: agent === "on",
          companionNotice:
            agent === "check-voice"
              ? "Enable backend voice before using the companion."
              : agent === "check-settings"
                ? "Check organization, workspace, agent ID, committed version and the approved WSS hostname. Confirm the fitness policy for this version."
                : "",
          dubbing:
            dub === "sarvam-only" || dub === "pinned" || dub === "invalid" || dub === "used"
              ? dub
              : "off",
        });
      }
      return data.mode;
    }
  }
  throw new Error("Coach unavailable");
}

export class CoachingError extends Error {}

const errors: Record<number, string> = {
  402: "Live coaching is out of credits. Ask the owner to check billing.",
  409: "The coach mode changed. Reload this page before sending.",
  422: "Check your question and language, then try again.",
  429: "Too many requests. Wait a minute before sending another question.",
  502: "The coach could not complete your request. Your question is still here.",
  503: "Sarvam is unavailable. Check backend access and credit limits.",
  504: "Sarvam took too long to reply. Check usage before trying again.",
};

export type Exchange = { question: string; answer: string };
export function recentContext(
  thread: readonly Exchange[],
  question: string,
  language: Language,
  mode: Mode,
) {
  const history: Exchange[] = [];
  const encoder = new TextEncoder();
  for (const turn of thread.slice(-4).reverse()) {
    const pair = { question: turn.question, answer: turn.answer };
    const body = JSON.stringify({ question, history: [pair, ...history], language, mode });
    if (encoder.encode(body).length > 8192) break;
    history.unshift(pair);
  }
  return history;
}
export function askCoach(
  question: string,
  language: Language,
  mode: Mode,
  history: Exchange[] = [],
  signal?: AbortSignal,
) {
  return send(history.length ? { question, history } : { question }, language, mode, signal);
}

export function coachWorkout(
  summary: WorkoutSummary,
  language: Language,
  mode: Mode,
  signal?: AbortSignal,
) {
  const { exercise, reps, target, active_ms, interruptions, mean_rep_ms } = summary;
  const totals = { reps, target, active_ms, interruptions, mean_rep_ms };
  const workout: WorkoutSummary =
    exercise === "bodyweight_squat"
      ? { exercise, ...totals, mean_knee_bend_deg: summary.mean_knee_bend_deg }
      : exercise === "alternating_side_lunge"
        ? { exercise, ...totals, mean_hip_shift_pct: summary.mean_hip_shift_pct }
        : { exercise, ...totals, mean_elbow_bend_deg: summary.mean_elbow_bend_deg };
  return send({ workout }, language, mode, signal).then((result) => result.answer);
}

async function send(
  context: { question: string; history?: Exchange[] } | { workout: WorkoutSummary },
  language: Language,
  mode: Mode,
  signal?: AbortSignal,
): Promise<{ answer: string; local?: boolean }> {
  const response = await apiFetch("/api/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...context, language, mode }),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!response.ok) {
    if ("workout" in context && [422, 502].includes(response.status)) {
      throw new CoachingError(
        response.status === 422
          ? "The session data could not be validated."
          : "Coaching failed. Your session summary is still here.",
      );
    }
    throw new CoachingError(
      limitMessage(response) ??
        errors[response.status] ??
        "The coach is unavailable. Check the backend.",
    );
  }
  const data = await response.json();
  if (
    data?.mode !== mode ||
    data.language !== language ||
    typeof data.answer !== "string" ||
    !data.answer.trim() ||
    Array.from(data.answer).length > 4000 ||
    !/[\p{L}\p{N}]/u.test(data.answer) ||
    /[\p{C}\p{Z}]/u.test(data.answer.replace(/[ \n\r\t\u200c\u200d]/g, ""))
  ) {
    throw new CoachingError("Unexpected reply. Reload the page to check the coach mode.");
  }
  return response.headers?.get("X-RepSense-Guidance") === "local"
    ? { answer: data.answer, local: true }
    : { answer: data.answer };
}
