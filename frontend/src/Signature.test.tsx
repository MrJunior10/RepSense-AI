import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Counter } from "./planner/Counter";
import { type Point, posture, sample } from "./training/poses";
import { SetupExample } from "./training/SetupExample";
import type { ExerciseId } from "./training/types";
import { Companion } from "./voice/Companion";
import { Endpoint } from "./voice/discussionAudio";
import { IntelligenceCore } from "./voice/IntelligenceCore";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const ids: ExerciseId[] = ["bodyweight_squat", "push_up", "bicep_curl", "alternating_side_lunge"];
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
test.each(ids)("closed demonstration and planted contacts for %s", (id) => {
  const start = posture(id, 0);
  expect(sample(id, 0).amount).toBe(0);
  expect(Math.abs(sample(id, 1).amount)).toBe(0);
  for (let i = 0; i <= 40; i++) {
    const amount = sample(id, i / 40).amount;
    const [far, b] = posture(id, amount);
    expect(far.ankle).toEqual(start[0].ankle);
    expect(b.ankle).toEqual(start[1].ankle);
    if (id === "alternating_side_lunge") {
      const extended = amount > 0 ? far : b;
      expect(distance(extended.hip, extended.ankle)).toBeCloseTo(180);
      expect(distance(extended.hip, extended.knee)).toBeCloseTo(90);
    } else {
      expect(distance(b.hip, b.knee)).toBeCloseTo(85);
      expect(distance(b.knee, b.ankle)).toBeCloseTo(81);
      expect(distance(b.shoulder, b.elbow)).toBeCloseTo(id === "push_up" ? 59 : 54);
      expect(distance(b.elbow, b.wrist)).toBeCloseTo(id === "push_up" ? 59 : 55);
    }
    if (id === "push_up") {
      expect(b.wrist).toEqual(start[1].wrist);
      expect(distance(b.shoulder, b.ankle)).toBeCloseTo(269);
    }
    if (id === "bicep_curl") expect(b.elbow).toEqual(start[1].elbow);
  }
});
test("lunges alternate with a full recenter between sides", () => {
  const at = (t: number) => sample("alternating_side_lunge", t).amount;
  expect([at(0.25), at(0.5), at(0.75)]).toEqual([1, 0, -1]);
});
test("existing microphone frames expose the measured RMS, including silence", () => {
  const endpoint = new Endpoint();
  endpoint.frame(new Int16Array(640).fill(8192));
  expect(endpoint.level).toBe(0.25);
  endpoint.frame(new Int16Array(640));
  expect(endpoint.level).toBe(0);
});
function motion(reduce = false) {
  vi.useFakeTimers();
  vi.spyOn(navigator, "hardwareConcurrency", "get").mockReturnValue(8);
  vi.stubGlobal("matchMedia", () => ({
    matches: reduce,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  const disconnect = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      disconnect = disconnect;
      callback: (v: { isIntersecting: boolean }[]) => void;
      constructor(cb: (v: { isIntersecting: boolean }[]) => void) {
        this.callback = cb;
      }
      observe() {
        this.callback([{ isIntersecting: true }]);
      }
    },
  );
  return {
    disconnect,
    hide() {
      hidden = true;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
}
function context() {
  const draw = vi.fn();
  const ctx = new Proxy(
    {
      clearRect: draw,
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
    },
    { get: (target, key) => Reflect.get(target, key) ?? (() => {}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  return draw;
}
function advance(t: number) {
  act(() => {
    vi.advanceTimersByTime(t);
  });
}
test("movement clock pauses, replays, stops while hidden and disconnects", () => {
  const m = motion(),
    draw = context();
  const ui = render(<SetupExample id="push_up" arm="left" />);
  // The low hold spans 43–57% of a 4.2 s preview. Check its midpoint.
  advance(2100);
  expect(screen.getByText("Low")).toBeTruthy();
  fireEvent.click(screen.getByText("Pause"));
  const n = draw.mock.calls.length;
  advance(500);
  expect(draw).toHaveBeenCalledTimes(n);
  fireEvent.click(screen.getByText("Play"));
  advance(2600);
  expect(screen.getByText("Complete")).toBeTruthy();
  fireEvent.click(screen.getByText("Replay"));
  expect(screen.getByText("Top")).toBeTruthy();
  act(() => m.hide());
  const stopped = draw.mock.calls.length;
  advance(600);
  expect(draw).toHaveBeenCalledTimes(stopped);
  ui.unmount();
  expect(m.disconnect).toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
test("static mode offers discrete lunge steps and no active clock", () => {
  motion(true);
  const draw = context();
  render(<SetupExample id="alternating_side_lunge" arm="left" />);
  for (const name of ["Shift & bend", "Center", "Shift & bend", "Complete"]) {
    fireEvent.click(screen.getByText("Next pose"));
    expect(screen.getByText(name)).toBeTruthy();
  }
  const n = draw.mock.calls.length;
  advance(900);
  expect(draw).toHaveBeenCalledTimes(n);
});
test("core maps discussion states and releases its playback sampler", () => {
  motion();
  const session = { current: null };
  const ui = render(<IntelligenceCore session={session} state="Idle" />);
  for (const [state, phase] of [
    ["Listening", "receive"],
    ["Transcribing", "focus"],
    ["Thinking", "scan"],
    ["Speaking", "emit"],
    ["Playing tone", "emit"],
    ["Paused", "hold"],
    ["Error", "fault"],
    ["Ended", "rest"],
  ] as const) {
    ui.rerender(<IntelligenceCore session={session} state={state} />);
    expect(ui.container.firstElementChild?.getAttribute("data-phase")).toBe(phase);
  }
  expect(vi.getTimerCount()).toBe(0);
});
test("rehearsal clock tracks the deadline through mute and stops when hidden", () => {
  const m = motion();
  const ui = render(<Companion mode="mock" onActive={vi.fn()} />);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("Start demo"));
  const dial = ui.container.querySelector(".companion-dial");
  expect(dial?.getAttribute("data-link")).toBe("demo");
  advance(11000);
  fireEvent.click(screen.getByText("Mute"));
  expect(dial?.getAttribute("data-link")).toBe("muted");
  expect(screen.getByText("00:34")).toBeTruthy();
  advance(34000);
  expect(screen.getByText("Demo ended.")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText("Start demo"));
  act(() => m.hide());
  expect(screen.queryByText("Mute")).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
test("the counter starts empty, stays bounded, settles to updates and clears", () => {
  motion();
  const ui = render(<Counter value={0} />);
  const read = () => Number(ui.container.querySelector(".count-up")?.textContent);
  expect(read()).toBe(0);
  ui.rerender(<Counter value={37} />);
  advance(120);
  expect(read()).toBeGreaterThan(0);
  expect(read()).toBeLessThan(37);
  advance(500);
  expect(read()).toBe(37);
  ui.rerender(<Counter value={9} />);
  expect(read()).toBe(37);
  advance(600);
  expect(read()).toBe(9);
  ui.rerender(<Counter value={0} />);
  advance(600);
  expect(read()).toBe(0);
});
