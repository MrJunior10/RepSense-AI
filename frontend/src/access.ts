const session =
  typeof document === "undefined"
    ? null
    : document.querySelector<HTMLMetaElement>('meta[name="repsense-hosted"]');
export const hosted = !!session;
const liveSession = hosted && session?.content !== "demo";
export const privateReview = liveSession && session?.dataset.public !== "on";

export const reviewPrefix = privateReview && session?.dataset.prefix === "/review" ? "/review" : "";
export const weeklyBridge = !!reviewPrefix && session?.dataset.cowork === "on";

const limits: Record<string, string> = {
  budget: "The service spending allowance is exhausted. Ask the owner to check usage.",
  day: "The service has reached its 24-hour spending limit. Wait for earlier usage to expire.",
  "personal-day":
    "This account or browser has reached its 24-hour spending limit. Wait for earlier usage to expire.",
  "feature-day":
    "This feature has reached its shared 24-hour limit. Try again after earlier uses expire.",
  "feature-total": "This feature’s local allowance is exhausted. Ask the owner to check usage.",
  "personal-busy":
    "Another request is active. Finish the current call or wait for the job to complete.",
  busy: "Both processing slots are busy. Wait for a request to finish.",
  "personal-minute": "Too many requests from this session. Wait one minute before trying again.",
  minute: "The service is receiving too many requests. Wait one minute before trying again.",
  "feature-minute": "Too many requests for this feature. Wait one minute before trying again.",
  visitors: "The service is at visitor capacity. Try again when other sessions are idle.",
};

export function limitMessage(response: Response) {
  if (response.status !== 429) return;
  const code = response.headers.get("X-RepSense-Limit");
  return code && Object.hasOwn(limits, code) ? limits[code] : undefined;
}

export function guardSession() {
  if (!session || !privateReview) return;
  const expires = Date.now() + Number(session.dataset.ttl) * 1000;
  const check = () => {
    if (Date.now() >= expires) location.replace("/");
  };
  window.setTimeout(check, Math.max(0, expires - Date.now() + 150));
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.replace("/");
  });
  document.addEventListener("visibilitychange", check);
}
export async function apiFetch(path: string, options: RequestInit = {}) {
  if (!liveSession || !session) return fetch(path, options);
  if (!path.startsWith("/api/") || new URL(path, location.origin).origin !== location.origin)
    throw Error();
  const headers = new Headers(options.headers);
  headers.set("X-RepSense-View", session.content);
  const r = await fetch(reviewPrefix + path, {
    ...options,
    headers,
    redirect: "error",
    cache: "no-store",
    mode: "cors",
    credentials: "same-origin",
  });
  if (r.status === 401) location.replace("/");
  return r;
}
