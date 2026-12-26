import { type CycleConfig, timing } from "./cycle";
import { angle, distance, pixel } from "./geometry";

// Camera faces the participant. Raw image x increases toward their left.
// Work in the mirrored preview's direction and reject crossed or swapped labels.
export const lunge = {
  ...timing,
  exercise: "alternating_side_lunge",
  calibrationMs: 900,
  phases: { start: "Centered", outbound: "Shifting", peak: "Side lunge", returning: "Returning" },
  // Primary change in percentage points of ankle span. Travel in fractions of span.
  entryChange: 7,
  peakChange: 15,
  returnChange: 5,
  reversalChange: 4,
  entryTravel: 0.025,
  peakTravel: 0.085,
  returnTravel: 0.05,
  measure(frame, base) {
    const lh = pixel(frame, 23),
      rh = pixel(frame, 24),
      lk = pixel(frame, 25),
      rk = pixel(frame, 26),
      la = pixel(frame, 27),
      ra = pixel(frame, 28);
    if (!la || !ra || !lk || !rk || !lh || !rh) return "legs";
    const span = la.x - ra.x;
    if (span <= 0 || lh.x <= rh.x || lk.x <= rk.x) return "angle";
    if (span < 0.25 * frame.height) return "distance";
    const hips = (lh.y + rh.y) / 2;
    const level = ((la.y + ra.y) / 2 - hips) / span;
    if (
      level < 0.35 ||
      level > 1.25 ||
      Math.abs(la.y - ra.y) > span * 0.12 ||
      Math.abs(lh.y - rh.y) > span * 0.14 ||
      lh.x - rh.x < span * 0.12 ||
      lh.x - rh.x > span * 0.57
    )
      return "framing";
    const left = angle(lh, lk, la),
      right = angle(rh, rk, ra);
    if (
      !left ||
      !right ||
      lk.y - lh.y < span * 0.09 ||
      rk.y - rh.y < span * 0.09 ||
      la.y - lk.y < span * 0.14 ||
      ra.y - rk.y < span * 0.14
    )
      return "legs";
    const scale = span / frame.height;
    const anchor = { x: la.x / frame.height, y: la.y / frame.height };
    const secondary = { x: ra.x / frame.height, y: ra.y / frame.height };
    if (
      base &&
      (distance(base.anchor, anchor) > base.scale * 0.06 ||
        distance(base.secondary, secondary) > base.scale * 0.06 ||
        Math.abs(base.scale - scale) > base.scale * 0.08)
    )
      return "unstable";

    const shift = (lh.x + rh.x - (la.x + ra.x)) / (2 * span);
    const direction = Math.abs(shift) < 0.055 ? undefined : shift > 0 ? "left" : "right";
    const near = shift > 0 ? distance(lh, la) : distance(rh, ra);
    const far = shift > 0 ? distance(rh, ra) : distance(lh, la);
    const support = shift > 0 ? right : left;
    const knees = { left: (lk.x - la.x) / span, right: (ra.x - rk.x) / span };
    const kneeTravel = direction && base?.knees ? knees[direction] - base.knees[direction] : 0;
    return {
      scale,
      anchor,
      secondary,
      level,
      direction,
      knees,
      position: 100 - 100 * Math.abs(shift),
      ready: Math.abs(shift) <= 0.05 && Math.min(left, right) >= 153 && level >= 0.57,
      peakAllowed: kneeTravel >= 0.035 && support >= 150 && far - near > span * 0.12,
    };
  },
} as const satisfies CycleConfig;
