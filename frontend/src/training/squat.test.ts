import { expect, test } from "vitest";
import { cycle, pose } from "./fixtures";
import { angle, measure } from "./geometry";
import { Feedback, Session } from "./session";

test("straight, right, collinear and degenerate angles", () => {
  const a = { x: 2, y: 0 },
    b = { x: 0, y: 0 };
  expect(angle(a, b, { x: -1, y: 0 })).toBe(180);
  expect(angle(a, b, { x: 0, y: 4 })).toBe(90);
  expect(angle(a, b, a)).toBe(0);
  expect(angle(a, b, b)).toBeNull();
  expect(angle(a, b, { x: NaN, y: 1 })).toBeNull();
});
test("angles are invariant to normalized aspect ratio", () => {
  const frame = pose(0, 70);
  expect(measure(frame).sample?.knee).toBeCloseTo(110);
  frame.width /= 2;
  for (const p of frame.points) if (p) p.x = 2 * p.x - 0.5;
  expect(measure(frame).sample?.knee).toBeCloseTo(110);
  expect(measure(frame).sample?.hip).toBeCloseTo(110);
});
test.each([
  { visibility: 0.2 },
  { presence: 0.1 },
  { x: -0.2 },
  { y: NaN },
  { x: Infinity },
  { visibility: NaN },
])("bad landmark %o", (change) => {
  const frame = pose(0);
  const p = frame.points[25];
  if (p) Object.assign(p, change);
  expect(measure(frame).sample).toBeNull();
});
test("front view, missing points and invalid dimensions suppress estimates", () => {
  const frame = pose(0);
  frame.points[12] = { x: 0.75, y: 0.1, visibility: 1 };
  expect(measure(frame).quality).toBe("angle");
  expect(measure({ ...frame, width: 0 }).sample).toBeNull();
  expect(measure({ ...frame, points: [] }).sample).toBeNull();
});

test("natural standing requires an uninterrupted hold and a separate start", () => {
  const s = new Session();
  for (let at = 0; at <= 1400; at += 100) s.frame(pose(at, 85));
  expect(s.analyzer.holdingStandingPose).toBe(false);
  expect(s.analyzer.progress).toBe(0);
  expect(s.start(1400)).toBe(false);
  for (let at = 1500; at <= 2400; at += 100) s.frame(pose(at, 0));
  expect(s.analyzer.holdingStandingPose).toBe(true);
  expect(s.analyzer.progress).toBeGreaterThan(0);
  const cut = pose(2500);
  cut.points[27] = undefined;
  s.frame(cut);
  expect(s.analyzer.quality).toBe("legs");
  expect(s.analyzer.progress).toBe(0);
  for (let at = 2600; at <= 3800; at += 100) s.frame(pose(at, 0));
  expect(s.start(3800)).toBe(false);
  s.frame(pose(3900, 0));
  expect(s.analyzer.progress).toBe(1);
  expect(s.state.status).toBe("setup");
  expect(s.start(3900)).toBe(true);
});

test("a partial cycle emits an explanation without changing counts", () => {
  const { s, sequence } = workout();
  sequence(cycle.map((b) => Math.min(b, 48)));
  expect(s.state.reps).toBe(0);
  expect(s.feedback.current?.type).toBe("incomplete");
  sequence(cycle);
  expect(s.state.reps).toBe(1);
});

function workout() {
  const s = new Session(4);
  let at = 0;
  function sequence(values: number[], ms = 65) {
    for (const n of values) {
      at += ms;
      s.frame(pose(at, n));
    }
  }
  const stand = () => sequence(Array(26).fill(4));
  const hide = () => {
    at += 65;
    s.frame({ ...pose(at), points: [] });
  };
  expect(s.start(at)).toBe(false);
  stand();
  expect(s.start(at)).toBe(true);
  return { s, sequence, stand, hide, now: () => at };
}

test("valid cycles require the return, summarize measured excursion and tempo", () => {
  const { s, sequence, stand, now } = workout();
  sequence(cycle.slice(0, 14));
  expect(s.state.reps).toBe(0);
  sequence(cycle.slice(14));
  stand();
  sequence(cycle);
  const result = s.end(now());
  expect(result.reps).toBe(2);
  expect(result.mean_knee_bend_deg).toBeGreaterThan(75);
  expect(result.mean_rep_ms).toBeGreaterThan(650);
  expect(result.interruptions).toBe(0);
  sequence(cycle);
  expect(s.state.reps).toBe(2);
});
test.each([45, 65, 110, 160])("controlled rep at %i ms/frame", (ms) => {
  const { s, sequence } = workout();
  sequence(cycle, ms);
  expect(s.state.reps).toBe(1);
});
test("static, partial, jitter, camera drift and stale timestamps never count", () => {
  const { s, sequence, stand, now } = workout();
  stand();
  sequence(cycle.map((b) => Math.min(48, b)));
  sequence(Array.from({ length: 100 }, (_, i) => (i % 2 ? 20 : 25)));
  stand();
  for (const n of cycle) s.frame(pose(now(), n));
  for (let i = 1; i <= 80; i++) s.frame(pose(now() + i * 60, 4, Math.sin(i / 10) * 60));
  expect(s.state.reps).toBe(0);
});
test("isolated depth spike and impossibly fast cycle are rejected", () => {
  const { s, sequence } = workout();
  sequence([30, 45, 48, 49, 90, 40, 30, 10, 4, 4, 4, 4]);
  sequence(cycle, 15);
  expect(s.state.reps).toBe(0);
});
test("tracking loss invalidates the pending rep and recovery requires standing", () => {
  const { s, sequence, stand, hide } = workout();
  sequence(cycle.slice(0, 14));
  hide();
  hide();
  expect(s.analyzer.state).toBe("Tracking lost");
  expect(s.analyzer.sample).toBeNull();
  sequence(cycle.slice(14));
  expect(s.state.reps).toBe(0);
  stand();
  sequence(cycle);
  expect(s.state.reps).toBe(1);
  expect(s.state.interruptions).toBe(1);
});
test("a gap or major camera shift interrupts the current cycle", () => {
  const { s, sequence, now } = workout();
  sequence(cycle.slice(0, 14));
  sequence([88], 600);
  sequence(cycle.slice(14));
  expect(s.state.reps).toBe(0);
  expect(s.state.interruptions).toBe(1);
  s.frame(pose(now() + 60, 4, 130));
  expect(s.analyzer.sample).toBeNull();
});
test("pause rejects old frames, excludes elapsed time and resets mid-rep", () => {
  const { s, sequence, now } = workout();
  const start = now();
  sequence(cycle.slice(0, 15));
  const paused = now();
  s.pause(paused);
  sequence(cycle);
  expect(s.elapsed(now())).toBe(paused - start);
  s.resume(now());
  sequence(cycle.slice(15));
  expect(s.state.reps).toBe(0);
  expect(s.elapsed(now())).toBe(paused - start);
  while (s.analyzer.progress < 1 && now() - paused < 10000) sequence([4]);
  expect(s.analyzer.progress).toBe(1);
  const countingAgain = now();
  expect(s.elapsed(now())).toBe(paused - start);
  sequence(cycle);
  const result = s.end(now());
  expect(result.active_ms).toBe(paused - start + now() - countingAgain);
  expect(result.reps).toBe(1);
  const reset = s.reset();
  expect(reset.state).toEqual({
    status: "setup",
    target: 4,
    reps: 0,
    activeMs: 0,
    interruptions: 0,
  });
  expect(reset.end(now()).mean_rep_ms).toBeNull();
});
test("feedback prioritizes interruptions and suppresses repeated cues", () => {
  const feed = new Feedback();
  feed.emit("lost", 50);
  feed.emit("return", 140);
  feed.emit("lost", 600);
  expect(feed.current).toEqual({ type: "lost", at: 50 });
  feed.emit("complete", 700);
  expect(feed.current?.type).toBe("complete");
});

test("switching between stationary poses cannot simulate a squat", () => {
  const { s, sequence, stand } = workout();
  sequence(Array(21).fill(87));
  stand();
  expect(s.state.reps).toBe(0);
  sequence(cycle);
  expect(s.state.reps).toBe(1);
});
test("a stale squat cannot complete after a long bottom hold", () => {
  const { s, sequence, stand } = workout();
  sequence(cycle.slice(0, 14));
  sequence(Array(155).fill(85), 100);
  sequence(cycle.slice(14));
  stand();
  expect(s.state.reps).toBe(0);
});
