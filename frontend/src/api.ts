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

export async function checkHealth(
  signal: AbortSignal,
  features?: (config: { review: boolean; companion: boolean }) => void,
): Promise<Mode> {
  const response = await fetch("/api/health", {
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
  });
  if (response.ok) {
    const data = await response.json();
    if (data?.status === "ok" && (data.mode === "mock" || data.mode === "live")) {
      if (!signal.aborted && data.mode === "live")
        features?.({
          review: response.headers?.get("X-RepSense-Review") === "on",
          companion: response.headers?.get("X-RepSense-Companion") === "on",
        });
      return data.mode;
    }
  }
  throw new Error("Coach unavailable");
}

export class CoachingError extends Error {}

const errors: Record<number, string> = {
  409: "The coach mode changed. Reload this page before sending.",
  422: "Check your question and language, then try again.",
  429: "Too many requests. Wait a minute before sending another question.",
  502: "The coach could not complete your request. Your question is still here.",
  503: "Sarvam is unavailable. Check backend access and credit limits.",
  504: "Sarvam took too long to reply. Check usage before trying again.",
};

export function askCoach(question: string, language: Language, mode: Mode) {
  return send({ question }, language, mode);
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
  return send({ workout }, language, mode, signal);
}

async function send(
  context: { question: string } | { workout: WorkoutSummary },
  language: Language,
  mode: Mode,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch("/api/coach", {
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
      errors[response.status] ?? "The coach is unavailable. Check the backend.",
    );
  }
  const data = await response.json();
  if (
    data?.mode !== mode ||
    data.language !== language ||
    typeof data.answer !== "string" ||
    !data.answer.trim()
  ) {
    throw new CoachingError("Unexpected reply. Reload the page to check the coach mode.");
  }
  return data.answer;
}
