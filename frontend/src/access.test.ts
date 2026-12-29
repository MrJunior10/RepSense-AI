import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  document.querySelector('meta[name="repsense-hosted"]')?.remove();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ["budget", "owner"],
  ["day", "service has reached its 24-hour"],
  ["personal-day", "browser"],
  ["feature-day", "shared 24-hour"],
  ["feature-total", "local allowance"],
  ["busy", "Both processing slots"],
  ["personal-busy", "current call"],
  ["minute", "one minute"],
  ["personal-minute", "this session"],
  ["feature-minute", "this feature"],
  ["visitors", "visitor capacity"],
])("shows safe advice for %s planner limits", async (code, expected) => {
  const { post } = await import("./planner/journal");
  const reply = Response.json(
    { detail: "private" },
    { status: 429, headers: { "X-RepSense-Limit": code } },
  );
  const send = vi.fn().mockResolvedValue(reply);
  vi.stubGlobal("fetch", send);
  await expect(post("/api/plan/review", {}, new AbortController().signal)).rejects.toThrow(
    expected,
  );
  expect(send).toHaveBeenCalledTimes(1);
});

it.each([
  ["demo", "", "/api/health"],
  ["visitor", "", "/api/health"],
  ["private", "", "/api/health"],
  ["private", "/review", "/review/api/health"],
])("routes %s sessions with prefix %s", async (view, prefix, path) => {
  const meta = document.createElement("meta");
  meta.name = "repsense-hosted";
  meta.content = view;
  if (view === "visitor") meta.dataset.public = "on";
  meta.dataset.prefix = prefix;
  meta.dataset.cowork = "on";
  document.head.append(meta);
  const send = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", send);
  const access = await import("./access");
  expect(access.privateReview).toBe(view === "private");
  if (view === "visitor") {
    const timer = vi.spyOn(window, "setTimeout");
    access.guardSession();
    expect(timer).not.toHaveBeenCalled();
    timer.mockRestore();
  }
  await access.apiFetch("/api/health");
  expect(send.mock.calls.at(0)?.[0]).toBe(path);
  expect(new Headers(send.mock.calls.at(0)?.[1]?.headers).get("X-RepSense-View")).toBe(
    view === "demo" ? null : view,
  );
  expect(access.weeklyBridge).toBe(prefix === "/review");
});
