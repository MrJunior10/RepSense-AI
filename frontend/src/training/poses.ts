import type { ExerciseId } from "./types";
export type Point = [number, number];
export type Body = {
  hip: Point;
  shoulder: Point;
  knee: Point;
  ankle: Point;
  elbow: Point;
  wrist: Point;
};
export function move([x, y]: Point, dx: number, dy: number): Point {
  return [x + dx, y + dy];
}
export function ray(p: Point, length: number, degrees: number) {
  const a = (degrees * Math.PI) / 180;
  return move(p, length * Math.cos(a), length * Math.sin(a));
}
export const mix = ([x, y]: Point, [u, v]: Point, t: number): Point => [
  x + (u - x) * t,
  y + (v - y) * t,
];
// Solve equal-length arm links with hand planted and elbow folding toward feet.
function bend(a: Point, b: Point, length: number) {
  const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
  const k = Math.sqrt(Math.max(0, length * length - (d * d) / 4)) / d;
  return move(mix(a, b, 0.5), k * (b[1] - a[1]), k * (a[0] - b[0]));
}
export function posture(id: ExerciseId, amount: number): [Body, Body] {
  if (id === "alternating_side_lunge") {
    // Frontal projection. The flexed knee moves forward out of the image plane.
    // The extended leg constrains pelvis height for either direction.
    const shift = amount * 55,
      height = Math.sqrt(180 ** 2 - (100 + Math.abs(shift)) ** 2);
    const leg = (side: number) => {
      const ankle: Point = [320 + 121 * side, 326];
      const hip: Point = [320 + shift + side * 21, 326 - height];
      const shoulder: Point = [320 + shift * 1.23 + side * 39, hip[1] - 96];
      const mid = mix(hip, ankle, 0.5);
      const knee = side * amount > 0 ? move(mid, amount * 21, -Math.abs(amount) * 16) : mid;
      const elbow = move(shoulder, side * 14, 49);
      const wrist = move(shoulder, -side * 32, 26);
      return { ankle, knee, hip, shoulder, elbow, wrist };
    };
    return [leg(-1), leg(1)];
  }
  const push = id === "push_up",
    curl = id === "bicep_curl";
  const ankle: Point = push ? [468, 306] : [315, 326];
  const knee = ray(ankle, 81, push ? 200 - 14 * amount : -90 + (curl ? 0 : 25 * amount));
  const hip = ray(knee, 85, push ? 200 - 14 * amount : -90 - (curl ? 0 : 72 * amount));
  const shoulder = ray(hip, 103, push ? 200 - 14 * amount : -90 + (curl ? 0 : 35 * amount));
  const elbow = ray(shoulder, 54, curl ? 87 : 74 - 80 * amount);
  const wrist: Point = push
    ? [236, 328]
    : ray(elbow, 55, curl ? 80 - 145 * amount : 62 - 76 * amount);
  const near = {
    ankle,
    knee,
    hip,
    shoulder,
    elbow: push ? bend(shoulder, wrist, 59) : elbow,
    wrist,
  };
  // Small depth offset for the far profile.
  const far = {
    ...near,
    ankle: move(ankle, 12, -3),
    knee: move(knee, 12, -3),
    hip: move(hip, 9, -3),
    shoulder: move(shoulder, 10, -3),
    elbow: move(near.elbow, 12, -3),
    wrist: move(wrist, 13, -3),
  };
  if (curl) {
    far.elbow = move(far.shoulder, -5, 54);
    far.wrist = move(far.elbow, -4, 55);
  }
  return [far, near];
}
export function sample(id: ExerciseId, fraction: number) {
  const side = id === "alternating_side_lunge";
  const t = Math.min(1, Math.max(0, fraction)) * (side ? 2 : 1);
  const p = t > 1 ? t - 1 : t;
  const peak = Math.min(1, Math.max(0, (Math.min(p, 1 - p) - 0.07) / 0.36));
  const amount = (t > 1 ? -1 : 1) * (0.5 - 0.5 * Math.cos(peak * Math.PI));
  const step = peak === 0 ? 0 : peak === 1 ? 2 : p < 0.5 ? 1 : 3;
  return { amount, step };
}
