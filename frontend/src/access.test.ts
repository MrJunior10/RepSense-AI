import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  document.querySelector('meta[name="repsense-hosted"]')?.remove();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([
  ["demo", "", "/api/health"],
  ["private", "", "/api/health"],
  ["private", "/review", "/review/api/health"],
])("routes %s sessions with prefix %s", async (view, prefix, path) => {
  const meta = document.createElement("meta");
  meta.name = "repsense-hosted";
  meta.content = view;
  meta.dataset.prefix = prefix;
  meta.dataset.cowork = "on";
  document.head.append(meta);
  const send = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", send);
  const access = await import("./access");
  await access.apiFetch("/api/health");
  expect(send.mock.calls.at(0)?.[0]).toBe(path);
  expect(new Headers(send.mock.calls.at(0)?.[1]?.headers).get("X-RepSense-View")).toBe(
    view === "demo" ? null : view,
  );
  expect(access.weeklyBridge).toBe(prefix === "/review");
});
