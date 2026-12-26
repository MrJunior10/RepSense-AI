import { expect, test } from "vitest";
import { curl, curlFor, pushUp } from "./arms";
import { CycleAnalyzer, type CycleConfig } from "./cycle";
import { curlPose, cycle, pushPose } from "./fixtures";
import { Session } from "./session";
import type { PoseFrame } from "./types";

// Synthetic pixel geometry only. Change projected proportions and orientation independently.
function run(
  config: CycleConfig,
  pose: (at: number, bend: number) => PoseFrame,
  values: number[],
  ms = 65,
) {
  const a = new CycleAnalyzer(config);
  let reps = 0;
  for (const [i, bend] of values.entries()) {
    if (a.update(pose(i * ms, bend), true)) reps++;
  }
  return { a, reps };
}
const hold = (bend = 4) => Array(26).fill(bend);
const sweep = (start: number, peak: number) =>
  cycle.map((b) => start + ((peak - start) * (b - 4)) / 84);

test("a brief stable top position is sufficient and two sparse frames never calibrate", () => {
  expect(run(pushUp, pushPose, Array(8).fill(12)).a.progress).toBe(1);
  expect(run(pushUp, pushPose, [12, 12], 400).a.progress).toBeLessThan(1);
});
test.each([55, 95, 160])(
  "controlled push-up from soft elbows with a modest range at %i ms",
  (ms) => {
    const { reps } = run(pushUp, pushPose, [...hold(16), ...sweep(16, 66)], ms);
    expect(reps).toBe(1);
  },
);
test("a comfortable curl does not require a fully extended start or visible hip", () => {
  const { reps } = run(
    curl,
    (at, b) => {
      const f = curlPose(at, b);
      f.points[23] = undefined;
      return f;
    },
    [...hold(21), ...sweep(21, 86)],
  );
  expect(reps).toBe(1);
});
test("a shorter projected forearm can complete a curl", () => {
  const { reps } = run(
    curl,
    (at, b) => {
      const f = curlPose(at, b);
      const wrist = f.points[15];
      if (wrist) {
        wrist.x = 420 / 960 + (wrist.x - 420 / 960) * 0.53;
        wrist.y = 225 / 540 + (wrist.y - 225 / 540) * 0.53;
      }
      return f;
    },
    [...hold(24), ...sweep(24, 100)],
  );
  expect(reps).toBe(1);
});
test("a late frame cannot charge the entire gap to the active timer", () => {
  const s = new Session(3, "push_up");
  for (let t = 0; t <= 800; t += 80) s.frame(pushPose(t));
  expect(s.start(800)).toBe(true);
  s.frame(pushPose(2400));
  expect(s.elapsed(2600)).toBe(s.analyzer.config.maxGapMs);
  expect(s.state.interruptions).toBe(1);
});
test("recovery and resume holds do not use active time", () => {
  const s = new Session(3, "push_up");
  for (let t = 0; t <= 1600; t += 80) s.frame(pushPose(t));
  expect(s.start(1600)).toBe(true);
  s.frame(pushPose(1740));
  s.lost(1800);
  expect(s.elapsed(2300)).toBe(200);
  for (let t = 2400; t < 4000 && s.analyzer.progress < 1; t += 80) {
    s.frame(pushPose(t));
    expect(s.elapsed(t)).toBe(200);
  }
  expect(s.analyzer.progress).toBe(1);
  s.pause(4000);
  const prior = s.elapsed(4000);
  s.resume(5000);
  s.frame(pushPose(5100));
  expect(s.elapsed(5200)).toBe(prior);
});

test.each([true, false])(
  "image reflection never swaps anatomical curl selection (mirror %s)",
  (mirrored) => {
    function rightOnly(at: number, bend: number) {
      const frame = curlPose(at, bend);
      const left = curlPose(at, 4);
      for (const i of [11, 13, 15, 23]) {
        const p = frame.points[i];
        if (p) frame.points[i + 1] = { ...p, x: mirrored ? 1 - p.x : p.x };
        frame.points[i] = left.points[i];
        const q = frame.points[i];
        if (q && mirrored) q.x = 1 - q.x;
      }
      return frame;
    }
    const motion = [...hold(), ...cycle, ...hold()];
    expect(run(curlFor("right"), rightOnly, motion).reps).toBe(1);
    expect(run(curlFor("left"), rightOnly, motion).reps).toBe(0);
  },
);

test.each([-10, 12])("slight camera roll %i° with varying frame intervals", (degrees) => {
  const a = new CycleAnalyzer(pushUp);
  const r = (degrees * Math.PI) / 180;
  let time = 0,
    reps = 0;
  for (const bend of [...hold(12), ...sweep(12, 72), ...hold(12)]) {
    time += time % 3 === 0 ? 72 : 110;
    const f = pushPose(time, bend);
    for (const p of f.points)
      if (p) {
        const x = p.x * 960 - 480,
          y = p.y * 540 - 290;
        p.x = (480 + (x * Math.cos(r) - y * Math.sin(r)) * 0.9) / 960;
        p.y = (290 + (y * Math.cos(r) + x * Math.sin(r)) * 0.9) / 540;
      }
    if (a.update(f, true)) reps++;
  }
  expect(reps).toBe(1);
});
test("push-up selects the ready side when another visible elbow is flexed", () => {
  const { a, reps } = run(
    pushUp,
    (at, b) => {
      const f = pushPose(at, 82),
        right = pushPose(at, b);
      for (const i of [11, 13, 15, 23, 25, 27]) {
        const p = right.points[i];
        if (p) f.points[i + 1] = { ...p, visibility: 0.85 };
      }
      return f;
    },
    [...hold(), ...cycle],
  );
  expect(a.sample?.side).toBe("right");
  expect(reps).toBe(1);
});
test("a long stalled return cannot complete a stale rep", () => {
  const result = run(curl, curlPose, [
    ...hold(),
    ...cycle.slice(0, 14),
    ...Array(245).fill(82),
    ...cycle.slice(14),
  ]);
  expect(result.reps).toBe(0);
  expect(result.a.lastRejection).toContain("15 seconds");
});
