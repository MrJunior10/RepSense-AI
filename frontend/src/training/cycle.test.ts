import { describe, expect, test } from "vitest";
import { curl, pushUp } from "./arms";
import { CycleAnalyzer, type CycleConfig } from "./cycle";
import { curlPose, cycle, lungePose, pushPose } from "./fixtures";
import { lunge } from "./lunge";
import type { PoseFrame } from "./types";

type Pose = (at: number, bend: number) => PoseFrame;
const hold = Array(24).fill(4);

function rig(config: CycleConfig, pose: Pose) {
  const analyzer = new CycleAnalyzer(config);
  const reps: { durationMs: number; change: number }[] = [];
  let at = 0;
  function run(values: number[], ms = 65, edit?: (frame: PoseFrame) => void, active = true) {
    for (const bend of values) {
      at += ms;
      const frame = pose(at, bend);
      edit?.(frame);
      const event = analyzer.update(frame, active);
      if (event) reps.push(event);
    }
  }
  return { analyzer, reps, run };
}

function coverage(config: CycleConfig, pose: Pose, joints: number[], peak: number) {
  describe(config.exercise, () => {
    test("starts only after an uninterrupted hold in the correct position", () => {
      const { analyzer, run, reps } = rig(config, pose);
      run(Array(30).fill(peak));
      expect(analyzer.progress).toBe(0);
      run(hold.slice(0, 5));
      expect(analyzer.holdingStart).toBe(true);
      expect(analyzer.progress).toBeGreaterThan(0);
      run([4], 65, (f) => {
        f.points = [];
      });
      run(hold.slice(0, 5));
      expect(analyzer.progress).toBeLessThan(1);
      run(hold);
      expect(analyzer.state).toBe(config.phases.start);
      run(cycle, 65, undefined, false);
      expect(reps).toHaveLength(0);
    });
    test.each([50, 80, 125])("two complete reps at %i ms per frame", (ms) => {
      const { run, reps, analyzer } = rig(config, pose);
      run(hold);
      run(cycle.slice(0, 14), ms);
      expect(analyzer.state).toBe(config.phases.peak);
      expect(reps).toHaveLength(0);
      run(cycle.slice(14), ms);
      expect(reps).toHaveLength(1);
      run(hold);
      run(config === lunge ? opposite : cycle, ms);
      run(hold);
      expect(reps).toHaveLength(2);
      expect(reps[0]?.change).toBeGreaterThan(config.peakChange);
      expect(reps[0]?.durationMs).toBeGreaterThanOrEqual(650);
    });
    test("a sparse return counts only after a second home observation", () => {
      // Separate the home-hold logic from landmark noise at low frame rates.
      const sparse = { ...config, smoothingMs: 1, reversalChange: config === lunge ? 18 : 73 };
      const { run, reps, analyzer } = rig(sparse, pose);
      run(hold);
      run(cycle.slice(0, 14), 80);
      expect(analyzer.state).toBe(config.phases.peak);
      run([62, 42, 22, 4], 100);
      expect(reps).toHaveLength(0);
      run([4], 100);
      expect(reps).toHaveLength(1);
    });
    test("abrupt swaps between two stills are not a movement", () => {
      const { run, reps } = rig(config, pose);
      run(hold);
      run(Array(22).fill(peak));
      run(hold);
      expect(reps).toHaveLength(0);
    });
    test("static, partial, threshold jitter, duplicate timestamps and fast spikes", () => {
      const { run, reps } = rig(config, pose);
      run(hold);
      run(hold);
      run(cycle.map((b) => Math.min(44, b)));
      run(Array.from({ length: 36 }, (_, i) => config.entryChange + (i % 2 ? 7 : 1)));
      run([peak, 28, 15, ...hold]);
      run(hold);
      run(cycle, 0);
      run(cycle, 15);
      run(hold);
      expect(reps).toHaveLength(0);
    });
    test("threshold noise through one uninterrupted peak yields just one return", () => {
      const { run, reps, analyzer } = rig(config, pose);
      run(hold);
      run(cycle.slice(0, 14));
      expect(analyzer.state).toBe(config.phases.peak);
      run(Array.from({ length: 22 }, (_, i) => (i % 2 ? peak - 3 : peak)));
      expect(reps).toHaveLength(0);
      run(cycle.slice(14));
      run(hold);
      expect(reps).toHaveLength(1);
    });
    test.each(joints)("missing joint %i aborts rep even if the other side appears", (index) => {
      const { run, reps, analyzer } = rig(config, pose);
      run(hold);
      run(cycle.slice(0, 14));
      run([peak], 65, (f) => {
        if (config !== lunge) for (const i of joints) f.points[i + 1] = f.points[i];
        f.points[index] = undefined;
      });
      expect(analyzer.sample).toBeNull();
      expect(analyzer.progress).toBe(0);
      run(cycle.slice(14));
      expect(reps).toHaveLength(0);
      run(hold);
      run(cycle);
      expect(reps).toHaveLength(1);
    });
    test("degenerate joint, poor visibility, long gaps and camera translation discard pending motion", () => {
      const { run, reps, analyzer } = rig(config, pose);
      for (const edit of [
        (f: PoseFrame) => {
          if (config === lunge) f.points[25] = f.points[27];
          else f.points[13] = f.points[15];
        },
        (f: PoseFrame) => {
          const p = f.points[config === curl ? 11 : 23];
          if (p) p.presence = 0.2;
        },
        (f: PoseFrame) => {
          for (const p of f.points) if (p) p.x += 0.09;
        },
        (f: PoseFrame) => {
          f.height = 0;
        },
        undefined,
      ]) {
        run(hold);
        run(cycle.slice(0, 14));
        run([peak], edit ? 65 : 550, edit);
        expect(analyzer.state).toBe("Tracking lost");
        expect(analyzer.sample).toBeNull();
        run(cycle.slice(14));
      }
      expect(reps).toHaveLength(0);
    });
  });
}
const opposite = cycle.map((b) => -b);
coverage(lunge, lungePose, [23, 24, 25, 26, 27, 28], 88);
coverage(pushUp, pushPose, [11, 13, 15, 23, 25, 27], 88);

test("push-up also tracks the right side in the opposite orientation", () => {
  const { run, reps, analyzer } = rig(pushUp, pushPose);
  run([...hold, ...cycle], 65, (f) => {
    for (const i of [11, 13, 15, 23, 25, 27]) {
      const p = f.points[i];
      if (p) f.points[i + 1] = { ...p, x: 1 - p.x };
      f.points[i] = undefined;
    }
  });
  expect(analyzer.sample?.side).toBe("right");
  expect(reps).toHaveLength(1);
});
coverage(curl, curlPose, [11, 13, 15], 88);

test("only the left arm counts and shoulder swings break tracking", () => {
  const { run, reps, analyzer } = rig(curl, curlPose);
  run(hold);
  run(cycle, 65, (f) => {
    f.points[16] = f.points[15];
    f.points[15] = curlPose(0).points[15];
  });
  expect(reps).toHaveLength(0);
  run(cycle.slice(0, 14));
  run([88], 65, (f) => {
    const p = f.points[13];
    if (p) p.x += 0.07;
  });
  expect(analyzer.progress).toBe(0);
  run(cycle.slice(14));
  expect(reps).toHaveLength(0);
});
test("right-arm landmarks alone cannot start a curl", () => {
  const { run, analyzer } = rig(curl, curlPose);
  run(hold, 65, (f) => {
    for (const i of [11, 13, 15, 23]) {
      f.points[i + 1] = f.points[i];
      f.points[i] = undefined;
    }
  });
  expect(analyzer.progress).toBe(0);
});

test("push-up requires torso motion and cannot start from an upright arm movement", () => {
  const { run, reps, analyzer } = rig(pushUp, pushPose);
  run(hold, 65, (f) => {
    const p = f.points[27];
    if (p) p.x = 0.25;
  });
  expect(analyzer.progress).toBe(0);
  run(hold);
  run(cycle, 65, (f) => {
    f.points[23] = pushPose(0).points[23];
  });
  expect(reps).toHaveLength(0);
});

test.each([1, -1])(
  "alternation from either starting direction, repeat and recovery (%i)",
  (sign) => {
    const { run, analyzer, reps } = rig(lunge, lungePose);
    const first = cycle.map((b) => sign * b);
    run(hold);
    run(first);
    expect(analyzer.lastSide).toBe(sign > 0 ? "left" : "right");
    run(first);
    expect(reps).toHaveLength(1);
    run([4], 65, (f) => {
      f.points = [];
    });
    run(hold);
    run(first);
    expect(reps).toHaveLength(1);
    run(first.map((b) => -b));
    expect(reps).toHaveLength(2);
  },
);
test("a lateral hip shift with stationary knees is insufficient", () => {
  const { run, reps } = rig(lunge, lungePose);
  run(hold);
  run(cycle, 65, (f) => {
    for (const i of [25, 26]) f.points[i] = lungePose(0).points[i];
  });
  expect(reps).toHaveLength(0);
});
test("side lunge rejects translation without drop, central squat, crossing and moved feet", () => {
  const { run, reps, analyzer } = rig(lunge, lungePose);
  run(hold);
  for (const key of ["x", "y"] as const) {
    run(cycle, 65, (f) => {
      const neutral = lungePose(0);
      for (const i of [23, 24, 25, 26]) {
        const p = f.points[i],
          q = neutral.points[i];
        if (p && q) p[key] = q[key];
      }
    });
    run(hold);
  }
  run(cycle.slice(0, 14));
  run(opposite.slice(14));
  run(hold);
  run(cycle.slice(0, 14));
  run([80], 65, (f) => {
    const p = f.points[27];
    if (p) p.x -= 0.04;
  });
  expect(analyzer.state).toBe("Tracking lost");
  run(cycle.slice(14));
  expect(reps).toHaveLength(0);
  run(hold, 65, (f) => {
    [f.points[25], f.points[26]] = [f.points[26], f.points[25]];
  });
  expect(analyzer.quality).toBe("angle");
});
