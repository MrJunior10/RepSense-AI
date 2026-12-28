import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "./App";

const submit = () => screen.getByRole("button", { name: "Get coaching" });
const question = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Fitness question" });
const example = () => screen.getByRole("button", { name: /squat form/ });

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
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
  expect(screen.queryByLabelText("Starting language")).toBeNull();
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
  fireEvent.click(screen.getByRole("button", { name: "Overview" }));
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
  fireEvent.click(screen.getByRole("button", { name: "Overview" }));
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

test("follow-ups keep language, turns, failed drafts and allow a fresh conversation", async () => {
  const req = await start("live");
  const ask = (value: string) => fireEvent.change(question(), { target: { value } });
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const respond = (answer: string) =>
    req.mockResolvedValueOnce(Response.json({ mode: "live", language: "bn", answer }));
  fireEvent.change(screen.getByLabelText("Reply language"), { target: { value: "bn" } });
  const first = "বাড়িতে পেশি শক্তিশালী করার জন্য কী কী ব্যায়াম করতে পারি?";
  const reply = "আপনার কাছে কি ডাম্বেল আছে?";
  const next = "আমার কাছে কোনো ডাম্বেল নেই।";
  ask(first);
  respond(reply);
  fireEvent.click(submit());
  await screen.findByText(reply);
  ask(next);
  click("Overview");
  req.mockResolvedValueOnce(Response.json({ mode: "live", enabled: false }));
  click("AI Coach");
  await screen.findByText(/voice is off|speech is off/i);
  expect(question().value).toBe(next);
  req.mockResolvedValueOnce(new Response("private failure", { status: 502 }));
  click("Send reply");
  await screen.findByRole("alert");
  expect(question().value).toBe(next);
  expect(screen.getByText(reply)).toBeTruthy();
  const payload = JSON.parse(req.mock.calls.at(-1)?.[1].body);
  expect(payload).toEqual({
    mode: "live",
    language: "bn",
    question: next,
    history: [{ question: first, answer: reply }],
  });
  respond("নিজের শরীরের ওজন ব্যবহার করে শুরু করতে পারেন।");
  click("Send reply");
  await screen.findByText(next);
  expect(question().value).toBe("");
  expect(screen.getByText(reply).lang).toBe("bn");
  expect(localStorage.length).toBe(0);
  ask("New draft");
  click("New conversation");
  expect(screen.queryByText(first)).toBeNull();
  expect(question().value).toBe("New draft");
  click("Clear conversation");
  expect(question().value).toBe("");
});
test("clear aborts an in-flight submission and refuses late results", async () => {
  const req = await start("live");
  const pending = Promise.withResolvers<Response>();
  req.mockReturnValueOnce(pending.promise);
  fireEvent.click(example());
  fireEvent.click(submit());
  fireEvent.submit(question().closest("form") as HTMLFormElement);
  expect(req).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole("button", { name: "Clear conversation" }));
  expect(req.mock.calls[2]?.[1].signal.aborted).toBe(true);
  fireEvent.click(example());
  req.mockResolvedValueOnce(
    Response.json({ mode: "live", language: "en", answer: "Fresh answer" }),
  );
  fireEvent.click(submit());
  await screen.findByText("Fresh answer");
  pending.resolve(Response.json({ mode: "live", language: "en", answer: "Late answer" }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(screen.queryByText("Late answer")).toBeNull();
  expect(screen.getByText("Fresh answer")).toBeTruthy();
});
test("context is bounded by complete pairs and serialized UTF-8 bytes", async () => {
  const { recentContext } = await import("./api");
  const turns = Array.from({ length: 12 }, (_, i) => ({
    question: `Question ${i}`,
    answer: "Short",
  }));
  expect(recentContext(turns, "Next", "en", "live")).toEqual(turns.slice(-4));
  const question = "অ".repeat(500);
  const history = recentContext(
    turns.map((t) => ({ ...t, answer: "অ".repeat(1000) })),
    question,
    "bn",
    "live",
  );
  expect(history).toHaveLength(2);
  expect(
    new TextEncoder().encode(JSON.stringify({ question, history, language: "bn", mode: "live" }))
      .length,
  ).toBeLessThanOrEqual(8192);
});
test("subsequent voice drafts are editable and every reply has playback", async () => {
  const req = await start("mock", false);
  req.mockResolvedValueOnce(
    Response.json({
      mode: "mock",
      enabled: true,
      settings: { model: "mock", speaker: "test-tone" },
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  await screen.findByText("Try sample transcript");
  fireEvent.click(example());
  req.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", answer: "First sample" }),
  );
  fireEvent.click(submit());
  await screen.findByText("First sample");
  req.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", transcript: "Twenty minutes" }),
  );
  fireEvent.click(screen.getByText("Try sample transcript"));
  await screen.findByDisplayValue("Twenty minutes");
  expect(req).toHaveBeenCalledTimes(4);
  fireEvent.change(question(), { target: { value: "Make it 20 minutes." } });
  req.mockResolvedValueOnce(
    Response.json({ mode: "mock", language: "en", answer: "Second sample" }),
  );
  fireEvent.click(screen.getByText("Send reply"));
  await screen.findByText("Second sample");
  expect(screen.getAllByText("Play mock tone")).toHaveLength(2);
  expect(JSON.parse(req.mock.calls.at(-1)?.[1].body).question).toBe("Make it 20 minutes.");
});

test("live follow-ups retain only twelve pairs locally and send four without crossing the new-chat boundary", async () => {
  const req = await start("live");
  for (let i = 1; i <= 13; i++) {
    const answer = `Response ${i}`;
    req.mockResolvedValueOnce(Response.json({ mode: "live", language: "en", answer }));
    fireEvent.change(question(), { target: { value: `Prompt ${i}` } });
    fireEvent.submit(question().closest("form") as HTMLFormElement);
    await screen.findByText(answer);
  }
  expect(screen.getByRole("log").querySelectorAll("article")).toHaveLength(12);
  expect(screen.queryByText("Response 1")).toBeNull();
  const payload = JSON.parse(req.mock.calls.at(-1)?.[1].body);
  expect(payload.history.map((pair: { question: string }) => pair.question)).toEqual([
    "Prompt 9",
    "Prompt 10",
    "Prompt 11",
    "Prompt 12",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
  req.mockResolvedValueOnce(Response.json({ mode: "live", language: "en", answer: "A new topic" }));
  fireEvent.click(example());
  fireEvent.click(submit());
  await screen.findByText("A new topic");
  expect(JSON.parse(req.mock.calls.at(-1)?.[1].body)).not.toHaveProperty("history");
  expect(sessionStorage.length).toBe(0);
});

test("public language samples stay local and the workspace handles a missing private edition", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ status: "ok", mode: "mock" }, { headers: { "X-RepSense-Academy": "tone" } }),
    );
  vi.stubGlobal("fetch", request);
  render(<App home="Welcome" />);
  fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
  expect(document.querySelector<HTMLElement>(".cue p")?.lang).toBe("hi");
  fireEvent.click(screen.getByRole("button", { name: "Workspace" }));
  expect(location.hash).toBe("#overview");
  fireEvent.click(screen.getByRole("button", { name: "Exercise Academy" }));
  expect(await screen.findByLabelText("Sample tone")).toBeTruthy();
  expect(screen.queryByLabelText("Original English narration")).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});
