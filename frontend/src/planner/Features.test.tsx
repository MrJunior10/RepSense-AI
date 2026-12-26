import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "../App";
import { key } from "./journal";
import { notesKey } from "./Reflections";

test("request counts are explicit and safety guidance cannot become a plan change", async () => {
  const request = await start();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText("Request counts"));
  const counter = { attempts: 0, ceiling: null, per_minute: 3 };
  request.mockResolvedValueOnce(
    Response.json({
      mode: "mock",
      features: { search: counter, adapt: counter, dictate: counter },
    }),
  );
  click("Check counts");
  await screen.findByText("Search 0 · Adapt 0 · Dictate 0");
  expect(request.mock.calls[1]?.[0]).toBe("/api/features/usage");
  click("Adapt workout");
  change("What would you like to change?", "I feel dizzy");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", intent: "safety", status: "safety", probability: null }),
  );
  click("Review change");
  await screen.findByText(/Stop exercising/);
  expect(screen.queryByText("Apply change")).toBeNull();
});

afterEach(() => {
  cleanup();
  localStorage.removeItem(key);
  localStorage.removeItem(notesKey);
  vi.unstubAllGlobals();
});
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function start(page = "My week") {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ mode: "mock", status: "ok" }));
  vi.stubGlobal("fetch", request);
  render(<App />);
  await screen.findByText("Mock mode");
  if (page !== "My week")
    request.mockResolvedValueOnce(
      Response.json({
        mode: "mock",
        enabled: true,
        settings: { model: "mock", speaker: "test-tone" },
      }),
    );
  click(page);
  return request;
}
test.each(["My week", "AI Coach"])(
  "discovery from %s requires review before a swap",
  async (page) => {
    const request = await start(page);
    if (page === "AI Coach") await screen.findByText("Try sample transcript");
    click("Find exercises");
    click("Alternatives to push-ups");
    request.mockResolvedValueOnce(Response.json({ mode: "mock", results: ["reach"] }));
    click("Search library");
    await screen.findByText("Forward reach");
    click("Replace Shoulder roll with Forward reach");
    expect(screen.getByText(/across My week/)).toBeTruthy();
    expect(localStorage.getItem(key)).toBeNull();
    click("Apply change");
    if (page === "AI Coach") click("My week");
    expect(screen.getByText("Forward reach")).toBeTruthy();
    expect(request.mock.calls.at(-1)?.[0]).toBe("/api/exercises/search");
    expect(JSON.parse(request.mock.calls.at(-1)?.[1].body)).not.toHaveProperty("log");
  },
);
test("ineligible response cannot replace a movement", async () => {
  const request = await start();
  click("Find exercises");
  click("Short home workouts");
  request.mockResolvedValueOnce(Response.json({ mode: "mock", results: ["hammer"] }));
  click("Search library");
  await screen.findByText(/Invalid search results/);
  expect(screen.queryByText("Apply change")).toBeNull();
});
test("decision previews, recovery, undo and uncertainty preserve the saved template", async () => {
  const request = await start();
  click("Save on this browser");
  const before = localStorage.getItem(key);
  click("Adapt workout");
  click("I need a recovery day");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", intent: "rest", status: "review", probability: null }),
  );
  click("Review change");
  await screen.findByText("Apply change");
  expect(screen.getByText("Log completed workout")).toBeTruthy();
  click("Apply change");
  expect(screen.queryByText("Log completed workout")).toBeNull();
  expect(localStorage.getItem(key)).toBe(before);
  click("Undo adjustment");
  click("Adapt workout");
  click("I only have 15 minutes today");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", intent: "time", status: "uncertain", probability: null }),
  );
  click("Review change");
  await screen.findByText(/No clear supported/);
  expect(screen.queryByText("Apply change")).toBeNull();
  request.mockResolvedValueOnce(
    Response.json({
      mode: "mock",
      intent: "time",
      status: "review",
      probability: null,
      minutes: 15,
    }),
  );
  click("Review change");
  await screen.findByText("Apply change");
  click("Apply change");
  expect(screen.getAllByText("2 sets × 6 reps")).toHaveLength(2);
  expect(localStorage.getItem(key)).toBe(before);
});
test("equipment removal updates the plan only after confirmation", async () => {
  const request = await start();
  click("Edit preferences");
  change("Equipment", "dumbbells");
  click("Apply locally");
  click("Adapt workout");
  click("I don't have dumbbells");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", intent: "equipment", status: "review", probability: null }),
  );
  click("Review change");
  await screen.findByText("Apply change");
  expect(screen.getByText("Dumbbell curl")).toBeTruthy();
  click("Apply change");
  expect(screen.queryByText("Dumbbell curl")).toBeNull();
});
test("editable mock voice and typed notes need confirmation, separate persistence and deletion", async () => {
  const req = await start("Journal");
  await screen.findByText("Try sample reflection");
  change("Workout notes", "My own note");
  req.mockResolvedValueOnce(Response.json({ mode: "mock", language: "en", text: "Sample squats" }));
  click("Try sample reflection");
  await screen.findByText("Sample squats");
  expect(screen.getByDisplayValue("My own note")).toBeTruthy();
  click("Add to draft");
  change("Workout notes", "My reviewed note");
  click("Review entry");
  expect(screen.getByText("Journal history · 0")).toBeTruthy();
  click("Confirm save");
  expect(screen.getByText("Journal history · 1")).toBeTruthy();
  expect(localStorage.getItem(notesKey)).toBeNull();
  click("Save journal on this browser");
  expect(localStorage.getItem(notesKey)).toContain("My reviewed note");
  expect(localStorage.getItem(key)).toBeNull();
  expect(req.mock.calls.map((c) => c[0])).toEqual([
    "/api/health",
    "/api/voice",
    "/api/journal/sample",
  ]);
  expect(req.mock.calls[2]?.[1].body).toBe(JSON.stringify({ mode: "mock" }));
  cleanup();
  await start("Journal");
  await screen.findByText("My reviewed note");
  click("Delete reflection 1");
  click("Confirm deletion");
  expect(screen.getByText("Journal history · 0")).toBeTruthy();
  change("Workout notes", "Typed only");
  click("Review entry");
  click("Confirm save");
  click("Clear journal");
  click("Confirm removal");
  expect(localStorage.getItem(notesKey)).toBeNull();
  click("My week");
  expect(screen.getByText("0 / 3 done")).toBeTruthy();
});
