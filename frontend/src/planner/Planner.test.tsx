import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import App from "../App";
import { day, key, monday } from "./journal";

// jsdom has the dialog element but lacks its native top-layer methods.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  localStorage.removeItem(key);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
async function openPage(mode = "mock") {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ status: "ok", mode }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  await screen.findByText(mode === "live" ? "Live · Sarvam 105B" : "Mock mode");
  click("Workout Planner");
  return fetch;
}
test("local planner logs actual time once, saves only by choice and clears only its own data", async () => {
  const fetch = await openPage();
  expect(screen.getByText("0 / 3 done")).toBeTruthy();
  click("Edit preferences");
  change("Workout days", "2");
  change("Equipment", "dumbbells");
  change("Time available", "15");
  change("Experience", "regular");
  click("Apply locally");
  click("Confirm");
  expect(screen.getByText("Dumbbell curl")).toBeTruthy();
  expect(screen.getAllByText("2 sets × 8 reps")).toHaveLength(2);
  change("Actual minutes", "12");
  click("Log completed workout");
  expect(screen.getByText("1 / 2 done")).toBeTruthy();
  expect(screen.getByText(/Slot logged/).textContent).toContain("12 min");
  click(/Thu/);
  expect(screen.queryByText("Log completed workout")).toBeNull();
  click("Overview");
  click("Workout Planner");
  expect(localStorage.getItem(key)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  click("Settings & Privacy");
  click("Save on this browser");
  const saved = JSON.parse(localStorage.getItem(key) ?? "");
  expect(saved.log).toEqual([{ date: day(), minutes: 12, moves: ["march", "curl"], slot: 0 }]);
  cleanup();
  history.replaceState(null, "", "/");
  await openPage();
  expect(screen.getByText("1 / 2 done")).toBeTruthy();
  click("Progress & Insights");
  click(/Remove session/);
  click("Confirm");
  click("Workout Planner");
  expect(screen.getByText("0 / 2 done")).toBeTruthy();
  click("Settings & Privacy");
  click("Clear planner data");
  click("Confirm");
  click("Workout Planner");
  expect(screen.getByText("0 / 3 done")).toBeTruthy();
  expect(localStorage.getItem(key)).toBeNull();
});
test("mock plan and translation are explicit, retain doses and never send the journal", async () => {
  const fetch = await openPage();
  const moves = ["squat", "press", "heel", "roll"];
  fetch.mockResolvedValueOnce(Response.json({ mode: "mock", moves }));
  click("Edit preferences");
  click("Use sample picks");
  click("Confirm");
  await screen.findByText("Sample recommendations");
  expect(fetch).toHaveBeenCalledTimes(2);
  fetch.mockResolvedValueOnce(
    Response.json({
      mode: "mock",
      moves,
      language: "hi",
      lines: ["आराम", "धीरे", "दबाएँ", "ऊपर", "कंधे", "चलें"],
    }),
  );
  click("Translate plan");
  expect((await screen.findByText("धीरे")).lang).toBe("hi");
  expect(screen.getByText("Mini squat")).toBeTruthy();
  expect(screen.getAllByText("1 set × 6 reps")).toHaveLength(2);
  click("Overview");
  click("Workout Planner");
  expect(screen.getByText("धीरे")).toBeTruthy();
  click(/Wed/);
  expect(screen.getByText("कंधे")).toBeTruthy();
  expect(fetch.mock.calls.map((c) => c[0])).toEqual([
    "/api/health",
    "/api/plan",
    "/api/plan/translate",
  ]);
  expect(JSON.parse(fetch.mock.calls[2]?.[1].body)).toEqual({
    mode: "mock",
    moves,
    language: "hi",
  });
  click("Settings & Privacy");
  click("Save on this browser");
  expect(localStorage.getItem(key)).not.toContain("धीरे");
  click("Stop saving");
  click("Confirm");
  expect(localStorage.getItem(key)).toBeNull();
  click("Workout Planner");
  expect(screen.getByText("Sample recommendations")).toBeTruthy();
});
test("invalid provider selection and translation are rejected with no retries", async () => {
  const fetch = await openPage("live");
  expect(screen.getByLabelText("Plan language").querySelectorAll("option")).toHaveLength(10);
  fetch.mockResolvedValueOnce(
    Response.json({ mode: "live", moves: ["heel", "curl", "step", "press"] }),
  );
  click("Edit preferences");
  click("Recommend with 105B");
  click("Confirm");
  expect((await screen.findByRole("alert")).textContent).toMatch(/unchanged/);
  click("Close preferences");
  change("Plan language", "ta");
  fetch.mockResolvedValueOnce(Response.json({ mode: "mock", language: "ta", lines: ["100 sets"] }));
  click("Translate plan");
  await screen.findByRole("alert");
  expect(screen.queryByText("100 sets")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(3);
});
test("invalid stored state is ignored, blocked storage is disclosed", async () => {
  localStorage.setItem(key, '{"log":[{"minutes":999}]}');
  await openPage();
  expect(screen.getByText("0 / 3 done")).toBeTruthy();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw Error();
  });
  click("Settings & Privacy");
  click("Save on this browser");
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Save failed/));
});
test("weeks use local calendar boundaries", () => {
  expect(monday(new Date(2027, 0, 3, 23, 59))).toBe("2026-12-28");
  expect(monday(new Date(2027, 0, 4, 0, 1))).toBe("2027-01-04");
});
