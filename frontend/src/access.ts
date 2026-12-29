const session =
  typeof document === "undefined"
    ? null
    : document.querySelector<HTMLMetaElement>('meta[name="repsense-hosted"]');
export const hosted = !!session;
const liveSession = hosted && session?.content !== "demo";
export const privateReview = liveSession && session?.dataset.public !== "on";

export const reviewPrefix = privateReview && session?.dataset.prefix === "/review" ? "/review" : "";
export const weeklyBridge = !!reviewPrefix && session?.dataset.cowork === "on";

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
