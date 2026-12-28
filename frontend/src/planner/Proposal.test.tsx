import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "../App";
import { key } from "./journal";
import { validateHints } from "./Proposal";

const hints = {
  action: "preview",
  goal: "strength",
  minutes: 15,
  equipment: "none",
  easier: true,
  language: "bn",
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem(key);
  history.replaceState(null, "", "/");
});
it("rejects unrecognized actions, extras and unsupported choices", () => {
  for (const v of [
    null,
    { ...hints, action: "startCamera" },
    { ...hints, execute: true },
    { ...hints, minutes: 90 },
    { ...hints, equipment: "machine" },
    { ...hints, goal: [] },
  ])
    expect(() => validateHints(v)).toThrow();
});
it("reviews a coach draft without sending a log and changes only the confirmed next workout", async () => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.open = false;
  };
  const request = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === "/api/health") return Response.json({ mode: "mock", status: "ok" });
    if (path === "/api/voice") return Response.json({ mode: "mock", enabled: false });
    if (path === "/api/plan/intent") return Response.json(hints);
    if (path === "/api/plan")
      return Response.json({ mode: "mock", moves: ["squat", "press", "heel", "roll"] });
    throw Error(String(options?.method));
  });
  vi.stubGlobal("fetch", request);
  render(<App />);
  const click = async (name: string | RegExp) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  await screen.findByText("Mock mode");
  await click("AI Coach");
  await click("Plan with Coach");
  await click(/Easier/);
  fireEvent.click(screen.getByLabelText(/Adjust my next workout/));
  expect(screen.getByText(/No workouts recorded/)).toBeTruthy();
  await click("Review preferences");
  await click("Preview sample workout");
  expect((await screen.findByText(/আপনার জন্য/)).lang).toBe("bn");
  expect(
    JSON.parse(String(request.mock.calls.find(([k]) => k === "/api/plan")?.[1]?.body)),
  ).toEqual({
    goal: "strength",
    minutes: 15,
    equipment: "none",
    mode: "mock",
    days: 3,
    level: "beginner",
  });
  expect(localStorage.getItem(key)).toBeNull();
  await click("Apply to next workout");
  expect(await screen.findByText(/Gentle session/)).toBeTruthy();
  expect(screen.getAllByText(/1 set × 4 reps/)).toHaveLength(2);
  await click("Undo adjustment");
  expect(await screen.findByText("March in place + Shoulder roll")).toBeTruthy();
});
