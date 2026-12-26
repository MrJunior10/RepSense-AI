import { type CycleConfig, type Signal, timing } from "./cycle";
import { angle, distance, type Pixel, pixel } from "./geometry";
import type { PoseFrame, Quality, Side } from "./types";

type Arm = {
  shoulder: Pixel;
  elbow: Pixel;
  wrist: Pixel;
  hip: Pixel | null;
  lower: number;
  angle: number;
  length: number;
};
type Fault = Exclude<Quality, "visible">;
type ReadArm = (
  frame: PoseFrame,
  offset: number,
  arm: Arm,
  base: Signal | null,
) => Omit<Signal, "side" | "position"> | Fault;

// Use pixel aspect ratio for angles and frame-height units for anchors across resolutions.
function readArm(read: ReadArm, required?: Side): CycleConfig["measure"] {
  return (frame, base) => {
    let best: Signal | null = null;
    let score = -1;
    let fault: Fault = "missing";
    for (const i of [0, 1]) {
      const side: Side = i ? "right" : "left";
      if ((required && required !== side) || (base && base.side !== side)) continue;
      const shoulder = pixel(frame, 11 + i),
        elbow = pixel(frame, 13 + i),
        wrist = pixel(frame, 15 + i),
        hip = pixel(frame, 23 + i);
      if (!shoulder || !elbow || !wrist || (!required && !hip)) {
        if (fault === "missing" && (shoulder || elbow || wrist || hip))
          fault = shoulder && wrist && elbow ? "framing" : "arms";
        continue;
      }
      const flexion = angle(shoulder, elbow, wrist);
      const upper = distance(shoulder, elbow),
        lower = distance(elbow, wrist);
      const length = upper + lower;
      if (flexion === null || Math.min(upper, lower) < length * 0.25) {
        fault = "arms";
        continue;
      }
      if (length < frame.height * 0.16) {
        fault = "distance";
        continue;
      }
      const far = pixel(frame, 12 - i);
      // The opposite shoulder can be displaced vertically by perspective. Check horizontal spread at setup only.
      if (!base && far && Math.abs(shoulder.x - far.x) > length * 0.52) {
        fault = "angle";
        continue;
      }
      const sample = read(
        frame,
        i,
        { shoulder, elbow, wrist, hip, angle: flexion, length, lower },
        base,
      );
      if (typeof sample === "string") {
        fault = sample;
        continue;
      }
      // Prefer a usable start and score every required joint before locking a side.
      const confidence =
        (sample.ready ? 10 : 0) +
        (required ? [11, 13, 15] : [11, 13, 15, 23, 25, 27]).reduce(
          (sum, n) => sum + (frame.points[n + i]?.visibility ?? 0),
          0,
        );
      if (confidence > score) {
        best = { ...sample, side, position: flexion };
        score = confidence;
      }
    }
    return best ?? fault;
  };
}

function normalized(p: Pixel, height: number) {
  return { x: p.x / height, y: p.y / height };
}

export const pushUp = {
  ...timing,
  exercise: "push_up",
  calibrationMs: 360,
  recoveryMs: 300,
  phases: {
    start: "Upper position",
    outbound: "Descending",
    peak: "Lowered",
    returning: "Ascending",
  },
  entryChange: 19,
  peakChange: 42,
  returnChange: 16,
  reversalChange: 12,
  entryTravel: 0.035,
  peakTravel: 0.095,
  returnTravel: 0.075,
  measure: readArm((frame, i, { shoulder, wrist, hip, length, angle: extension }, base) => {
    if (!hip) return "framing";
    const knee = pixel(frame, 25 + i),
      ankle = pixel(frame, 27 + i);
    if (!knee || !ankle) return "legs";
    const leg = angle(hip, knee, ankle),
      trunk = angle(shoulder, hip, ankle);
    const span = distance(wrist, ankle);
    if (span < length * 1.55 || Math.abs(wrist.y - ankle.y) > span * 0.32) return "floor";
    // Signed perpendicular distance to the projected wrist–ankle line rejects camera roll.
    const elevation = (p: Pixel) =>
      (((wrist.y - p.y) * (ankle.x - wrist.x) + (p.x - wrist.x) * (ankle.y - wrist.y)) *
        Math.sign(ankle.x - wrist.x)) /
      span;
    if (
      !leg ||
      leg < 143 ||
      !trunk ||
      trunk < 142 ||
      elevation(shoulder) <= 0 ||
      elevation(hip) <= 0
    )
      return "plank";
    const h = frame.height;
    const anchor = normalized(wrist, h),
      secondary = normalized(ankle, h);
    const scale = length / h;
    if (
      base &&
      (distance(base.anchor, anchor) > base.scale * 0.15 ||
        distance(base.secondary, secondary) > base.scale * 0.18 ||
        Math.abs(scale - base.scale) > base.scale * 0.25)
    )
      return "unstable";
    const unit = base?.scale ?? scale;
    const level = elevation(shoulder) / h / unit;
    const hipHeight = elevation(hip) / h / unit;
    return {
      anchor,
      secondary,
      scale,
      level,
      hipHeight,
      hint:
        extension < 148
          ? "Start at the top with arms comfortably extended. Rest if needed."
          : "Check the side view with the camera low and hands beneath your shoulders.",
      ready:
        extension >= 148 &&
        level >= 0.76 &&
        level >= (distance(shoulder, wrist) / h / unit) * 0.79 &&
        (!base || Math.abs((base.hipHeight ?? hipHeight) - hipHeight) <= 0.09),
      peakAllowed: extension <= 130 && !!base && (base.hipHeight ?? hipHeight) - hipHeight >= 0.045,
    };
  }),
} as const satisfies CycleConfig;

export function curlFor(side: Side) {
  return {
    ...timing,
    exercise: "bicep_curl",
    calibrationMs: 600,
    recoveryMs: 400,
    phases: { start: "Arm down", outbound: "Curling", peak: "Flexed", returning: "Extending" },
    entryChange: 22,
    peakChange: 55,
    returnChange: 16,
    reversalChange: 13,
    entryTravel: 0.08,
    peakTravel: 0.5,
    returnTravel: 0.18,
    measure: readArm(
      ({ height }, _i, { shoulder, elbow, wrist, lower, length, angle: extension }, base) => {
        const upper = distance(shoulder, elbow);
        if (elbow.y - shoulder.y < upper * 0.68) return "arms";
        const anchor = normalized(shoulder, height),
          secondary = normalized(elbow, height);
        const scale = length / height;
        if (
          base &&
          (distance(base.anchor, anchor) > base.scale * 0.18 ||
            distance(base.secondary, secondary) > base.scale * 0.2 ||
            Math.abs(scale - base.scale) > base.scale * 0.23)
        )
          return "unstable";
        // Project wrist lift relative to the user's own forearm, independent of upper arm length.
        const level = (wrist.y - elbow.y) / lower;
        return {
          anchor,
          secondary,
          scale,
          level,
          hint:
            extension < 145
              ? `Let your ${side} arm relax down before curling.`
              : `Keep your ${side} wrist below your elbow at the start.`,
          ready:
            extension >= 145 && level >= 0.72 && Math.abs(shoulder.x - wrist.x) < length * 0.55,
          peakAllowed: extension <= 112,
        };
      },
      side,
    ),
  } as const satisfies CycleConfig;
}
export const curl = curlFor("left");
