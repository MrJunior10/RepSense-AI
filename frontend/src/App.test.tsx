import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "./App";

const submit = () => screen.getByRole("button", { name: "Get coaching" });
const question = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Fitness question" });
const example = () => screen.getByRole("button", { name: /squat form/ });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function start(mode: "mock" | "live" = "mock", openCoach = true) {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ status: "ok", mode }));
  vi.stubGlobal("fetch", request);
  render(<App />);
  await screen.findByText(mode === "mock" ? "Mock mode" : "Live · Sarvam 105B");
  expect(request).toHaveBeenCalledWith(
    "/api/health",
    expect.objectContaining({ cache: "no-store" }),
  );
  if (openCoach) {
    request.mockResolvedValueOnce(Response.json({ mode, enabled: false, settings: null }));
    fireEvent.click(screen.getByRole("button", { name: "Talk to AI coach" }));
    await screen.findByText(/voice is off|speech is off/i);
    expect(request.mock.calls.map(([path]) => path)).toEqual(["/api/health", "/api/voice"]);
  }
  return request;
}

test("prompts are editable and only explicit submissions send a question", async () => {
  const request = await start();
  expect(screen.getByLabelText("Reply language").querySelectorAll("option")).toHaveLength(11);
  expect(screen.getByLabelText("Starting language").querySelectorAll("option")).toHaveLength(2);
  fireEvent.click(example());
  expect(question().value).toContain("squat form");
  fireEvent.change(question(), { target: { value: "  Squats at home?  " } });
  fireEvent.change(screen.getByLabelText("Reply language"), { target: { value: "hi" } });
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce(Response.json({ mode: "mock", language: "hi", answer: "धीरे उठें।" }));
  fireEvent.click(submit());
  const text = await screen.findByText("धीरे उठें।");
  expect(text.lang).toBe("hi");
  expect(request).toHaveBeenLastCalledWith(
    "/api/coach",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ question: "Squats at home?", language: "hi", mode: "mock" }),
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
  expect(question().value.trim()).toBe("Squats at home?");
});

test("AI Coach preview is editable and needs explicit submission, playback is optional", async () => {
  const request = await start("mock", false);
  request.mockResolvedValueOnce(
    Response.json({
      enabled: true,
      mode: "mock",
      settings: { model: "mock", speaker: "test-tone" },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  const sample = await screen.findByText("Try sample transcript");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", transcript: "Pause workout" }),
  );
  fireEvent.click(sample);
  await screen.findByDisplayValue("Pause workout");
  expect(request.mock.calls.map((call) => call[0])).toEqual([
    "/api/health",
    "/api/voice",
    "/api/voice/sample",
  ]);
  fireEvent.change(question(), { target: { value: "How do I warm up?" } });
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", answer: "Start slowly." }),
  );
  fireEvent.click(submit());
  const listen = await screen.findByText("Play mock tone");
  expect(request).toHaveBeenCalledTimes(4);
  expect(JSON.parse(request.mock.calls[3]?.[1].body).question).toBe("How do I warm up?");
  request.mockResolvedValueOnce(new Response("", { status: 429 }));
  fireEvent.click(listen);
  await screen.findByText(/Speech limit reached/);
  expect(request.mock.calls[4]?.[0]).toBe("/api/voice/synthesize");
  expect(screen.getByText("Start slowly.")).toBeTruthy();
});

test("live speech is identified before recording and hidden on mismatched mode", async () => {
  const request = await start("live", false);
  const settings = { model: "bulbul:v4-flash", speaker: "shubh_enhi_ads" };
  request.mockResolvedValueOnce(Response.json({ enabled: true, mode: "live", settings }));
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  await screen.findByText("Record question");
  expect(screen.getByText(/Only Send clip/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  request.mockResolvedValueOnce(Response.json({ enabled: true, mode: "mock", settings }));
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  await screen.findByText(/Voice and coaching modes differ/);
  expect(screen.queryByText("Record question")).toBeNull();
  expect(
    request.mock.calls.every(([path]) => path === "/api/health" || path === "/api/voice"),
  ).toBe(true);
});

test("whitespace never leaves the editor", async () => {
  const request = await start();
  fireEvent.change(question(), { target: { value: "   " } });
  fireEvent.click(submit());
  expect(screen.getByRole("alert").textContent).toContain("Type a fitness question");
  expect(request).toHaveBeenCalledTimes(2);
});

test("failed health check blocks sending until a successful reconnect", async () => {
  const request = vi.fn().mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", request);
  render(<App />);
  await screen.findByText("Offline");
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  expect(submit().hasAttribute("disabled")).toBe(true);
  request
    .mockResolvedValueOnce(Response.json({ status: "ok", mode: "mock" }))
    .mockResolvedValueOnce(Response.json({ mode: "mock", enabled: false }));
  fireEvent.click(screen.getByRole("button", { name: "reconnect" }));
  await screen.findByText("Mock mode");
  expect(submit().hasAttribute("disabled")).toBe(false);
});

test.each([409, 422, 429, 502, 503, 504])(
  "live %i retains the draft and never shows provider details",
  async (status) => {
    const request = await start("live");
    request.mockResolvedValueOnce(Response.json({ detail: "upstream internals" }, { status }));
    fireEvent.click(example());
    fireEvent.click(submit());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("upstream internals");
    expect(question().value).toContain("squat form");
    expect(screen.queryByText("Coach’s reply")).toBeNull();
    expect(request).toHaveBeenCalledTimes(3);
  },
);

test("rejects a mismatched mode even on a successful response", async () => {
  const request = await start("live");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", answer: "Fake reply" }),
  );
  fireEvent.click(example());
  fireEvent.click(submit());
  expect((await screen.findByRole("alert")).textContent).toContain("Unexpected reply");
  expect(screen.queryByText("Fake reply")).toBeNull();
});

test("keyboard submit locks controls, renders plain text and allows a new question", async () => {
  const request = await start();
  const pending = Promise.withResolvers<Response>();
  request.mockReturnValueOnce(pending.promise);
  fireEvent.click(example());
  fireEvent.keyDown(question(), { key: "Enter", ctrlKey: true });
  expect(example().hasAttribute("disabled")).toBe(true);
  fireEvent.keyDown(question(), { key: "Enter", ctrlKey: true });
  expect(request).toHaveBeenCalledTimes(3);
  pending.resolve(Response.json({ mode: "mock", language: "en", answer: "<b>Slow down</b>" }));
  expect((await screen.findByText("<b>Slow down</b>")).children).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "New question" }));
  expect(question().value).toBe("");
});

test("Home routes directly into an exercise without a duplicate question editor or capture", async () => {
  const request = await start("mock", false);
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("button", { name: "Start workout" })).toBeTruthy();
  expect(request).toHaveBeenCalledOnce();
  request.mockResolvedValueOnce(Response.json({ enabled: false, mode: "mock", settings: null }));
  fireEvent.click(screen.getByRole("button", { name: "Set up Bicep curl" }));
  await screen.findByText(/Mock voice is off/);
  expect(screen.getByRole("button", { name: "Bicep curl" }).getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(screen.getByText("Camera off")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Live Training" }).getAttribute("aria-current")).toBe(
    "page",
  );
  fireEvent.click(screen.getByRole("button", { name: "Home" }));
  expect(screen.queryByText("Start camera")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

test.each([
  [404, /Voice route missing/],
  [503, /Voice service unavailable/],
  [200, /Unexpected voice settings/],
] as const)(
  "voice discovery handles HTTP %i, never mistakes loading for disabled, rechecks explicitly",
  async (status, label) => {
    const request = await start("mock", false);
    const future = Promise.withResolvers<Response>();
    request.mockReturnValueOnce(future.promise);
    fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
    expect(screen.getByText(/Checking voice availability/)).toBeTruthy();
    expect(screen.queryByText(/voice is off/)).toBeNull();
    future.resolve(Response.json({ mode: "mock", enabled: true, settings: null }, { status }));
    await screen.findByText(label);
    expect(request).toHaveBeenCalledTimes(2);
    request.mockResolvedValueOnce(
      Response.json({
        mode: "mock",
        enabled: true,
        settings: { model: "mock", speaker: "test-tone" },
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Check voice again" }));
    await screen.findByText("Try sample transcript");
    expect(screen.queryByText("Record question")).toBeNull();
    expect(request.mock.calls.map(([path]) => path)).toEqual([
      "/api/health",
      "/api/voice",
      "/api/voice",
    ]);
  },
);

test("voice connection failure preserves typing and blocks unavailable controls", async () => {
  const request = await start("mock", false);
  request.mockRejectedValueOnce(new Error("private failure"));
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  await screen.findByText(/Voice check failed/);
  expect(screen.queryByText(/private failure/)).toBeNull();
  expect(submit().hasAttribute("disabled")).toBe(false);
  expect(screen.queryByText("Try sample transcript")).toBeNull();
});
