import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import App from "../App";
import { key } from "./journal";
import { notesKey } from "./Reflections";

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});
test("request counts are explicit and safety guidance cannot become a plan change", async () => {
  const request = await start();
  expect(request).toHaveBeenCalledTimes(1);
  click("Settings & Privacy");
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
  click("Workout Planner");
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
  history.replaceState(null, "", "/");
  localStorage.removeItem(key);
  localStorage.removeItem(notesKey);
  vi.unstubAllGlobals();
});
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function start(page = "Workout Planner") {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ mode: "mock", status: "ok" }));
  vi.stubGlobal("fetch", request);
  render(<App />);
  await screen.findByText("Mock mode");
  if (page !== "Workout Planner")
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
test("the planner Academy action names the movement and opens its lesson", async () => {
  await start();
  const action = screen.getByRole("button", { name: "View in Academy: Shoulder roll" });
  expect(action.textContent?.trim()).toBe("View in Academy");
  fireEvent.click(action);
  expect(location.hash).toBe("#exercise-academy");
  expect(screen.getByLabelText("Original English narration").getAttribute("src")).toBe(
    "/api/academy/source/roll",
  );
});

test.each(["Workout Planner", "AI Coach"])(
  "discovery from %s requires review before a swap",
  async (page) => {
    const request = await start(page);
    if (page === "AI Coach") await screen.findByText("Try sample transcript");
    click("Exercise Library");
    click("Alternatives to push-ups");
    request.mockResolvedValueOnce(Response.json({ mode: "mock", results: ["reach"] }));
    click("Search library");
    await screen.findByText("Search results");
    click("Replace Shoulder roll with Forward reach");
    expect(screen.getByText(/across Workout Planner/)).toBeTruthy();
    expect(localStorage.getItem(key)).toBeNull();
    click("Apply change");
    click("Back to workout");
    expect(screen.getByText("Forward reach")).toBeTruthy();
    expect(request.mock.calls.at(-1)?.[0]).toBe("/api/exercises/search");
    expect(JSON.parse(request.mock.calls.at(-1)?.[1].body)).not.toHaveProperty("log");
  },
);
test("ineligible response cannot replace a movement", async () => {
  const request = await start();
  click("Exercise Library");
  click("Short home workouts");
  request.mockResolvedValueOnce(Response.json({ mode: "mock", results: ["hammer"] }));
  click("Search library");
  await screen.findByText(/Invalid search results/);
  expect(screen.queryByText("Apply change")).toBeNull();
});
test("decision previews, recovery, undo and uncertainty preserve the saved template", async () => {
  const request = await start();
  click("Settings & Privacy");
  click("Save on this browser");
  const before = localStorage.getItem(key);
  click("Workout Planner");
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
  click("Confirm");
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
  const req = await start("Fitness Journal");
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
  history.replaceState(null, "", "/");
  await start("Fitness Journal");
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
  click("Workout Planner");
  expect(screen.getByText("0 / 3 done")).toBeTruthy();
});

test("local catalog filters work without a server query and preserve the reflection draft", async () => {
  const req = await start("Fitness Journal");
  await screen.findByText("Try sample reflection");
  change("Workout notes", "Unfinished reflection");
  click("Exercise Library");
  expect(location.hash).toBe("#exercise-library");
  const focus = screen.getByRole("button", { name: "Calves" });
  fireEvent.click(focus);
  expect((screen.getByLabelText("Muscle group") as HTMLSelectElement).value).toBe("calves");
  expect(screen.getByText("Heel raise")).toBeTruthy();
  expect(screen.queryByText("Hammer curl")).toBeNull();
  fireEvent.click(focus);
  expect(focus.getAttribute("aria-pressed")).toBe("false");
  change("Equipment filter", "dumbbells");
  change("Experience level", "regular");
  change("Muscle group", "forearms and biceps");
  expect(screen.getByText("Hammer curl")).toBeTruthy();
  expect(screen.queryByText("Heel raise")).toBeNull();
  expect(screen.queryByRole("button", { name: /with Hammer curl/ })).toBeNull();
  expect(req).toHaveBeenCalledTimes(2);
  click("Reset library");
  click("View in Academy: Heel raise");
  expect(screen.getByLabelText("Original English narration").getAttribute("src")).toBe(
    "/api/academy/source/heel",
  );
  click("Fitness Journal");
  expect(screen.getByDisplayValue("Unfinished reflection")).toBeTruthy();
  click("Settings & Privacy");
  click("Clear journal");
  click("Confirm");
  click("Fitness Journal");
  expect(screen.queryByDisplayValue("Unfinished reflection")).toBeNull();
});

test("simpler wording preserves movement guidance without modifying the prescription", async () => {
  const request = await start();
  click("Adapt workout");
  click("Simplify the instructions");
  request.mockResolvedValueOnce(
    Response.json({ mode: "mock", intent: "simplify", status: "review", probability: null }),
  );
  click("Review change");
  expect(await screen.findByText(/Short cues for your weekly/)).toBeTruthy();
  expect(screen.getByText(/Lift one foot at a time/)).toBeTruthy();
  expect(screen.getByText(/Follow your original sets/)).toBeTruthy();
  expect(screen.queryByText("Apply change")).toBeNull();
  click("I need a recovery day");
  expect(screen.queryByText(/Short cues for your weekly/)).toBeNull();
});
