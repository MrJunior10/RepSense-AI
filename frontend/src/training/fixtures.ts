import type { PoseFrame } from "./types";

// Deterministic, two-segment side-view leg in a 960 x 540 image. Test imports only.
export function pose(at: number, bend = 4, shift = 0): PoseFrame {
  const width = 960,
    height = 540,
    points: PoseFrame["points"] = [];
  const half = (bend * Math.PI) / 360;
  const x = 420 + shift,
    hipY = 480 - 248 * Math.cos(half);
  function mark(index: number, px: number, py: number) {
    points[index] = { x: px / width, y: py / height, visibility: 0.95 };
  }
  mark(27, x, 480);
  mark(25, x + 124 * Math.sin(half), 480 - 124 * Math.cos(half));
  mark(23, x, hipY);
  mark(11, x + 130 * Math.sin(half), hipY - 130 * Math.cos(half));
  return { at, width, height, points };
}
export const cycle = [
  4, 10, 18, 28, 38, 49, 60, 71, 80, 85, 87, 88, 88, 85, 80, 74, 65, 57, 46, 34, 23, 12, 7, 4, 4, 4,
  4, 4, 4, 4,
];

// A straight supporting leg and a pivoting torso over a fixed hand.
export function pushPose(at: number, bend = 4): PoseFrame {
  const half = (bend * Math.PI) / 360;
  const y = 430 - 200 * Math.cos(half);
  const points: PoseFrame["points"] = [];
  function mark(i: number, x: number, y: number) {
    points[i] = { x: x / 960, y: y / 540, visibility: 0.95 };
  }
  mark(11, 220, y);
  mark(13, 220 + 100 * Math.sin(half), (430 + y) / 2);
  mark(15, 220, 430);
  mark(23, 440, y + (410 - y) * 0.4);
  mark(25, 605, y + (410 - y) * 0.7);
  mark(27, 770, 410);
  return { at, width: 960, height: 540, points };
}

// Front view, planted ankles. Signed phase describes the direction in the mirror.
export function lungePose(at: number, phase = 0): PoseFrame {
  const points: PoseFrame["points"] = [];
  const t = phase / 88;
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1;
    const x = 480 + sign * 47 + 65 * t,
      y = 238 + 50 * Math.abs(t);
    const foot = 480 + sign * 155;
    function mark(n: number, px: number, py: number) {
      points[n + i] = { x: px / 960, y: py / 540, visibility: 0.95 };
    }
    mark(23, x, y);
    mark(
      25,
      (x + foot) / 2 + sign * 24 * Math.max(0, sign * t),
      (y + 470) / 2 - 12 * Math.max(0, sign * t),
    );
    mark(27, foot, 470);
  }
  return { at, width: 960, height: 540, points };
}

export function curlPose(at: number, bend = 4): PoseFrame {
  const rad = (bend * Math.PI) / 180;
  const points: PoseFrame["points"] = [];
  function mark(i: number, x: number, y: number) {
    points[i] = { x: x / 960, y: y / 540, visibility: 0.95 };
  }
  mark(11, 420, 120);
  mark(13, 420, 225);
  mark(15, 420 + 96 * Math.sin(rad), 225 + 96 * Math.cos(rad));
  mark(23, 426, 310);
  return { at, width: 960, height: 540, points };
}
