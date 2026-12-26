import type { Measurement, Point, PoseFrame, Side, Tracking } from "./types";

export type Pixel = { x: number; y: number };
export const distance = (a: Pixel, b: Pixel) => Math.hypot(a.x - b.x, a.y - b.y);

export function angle(a: Pixel, b: Pixel, c: Pixel): number | null {
  const left = distance(a, b),
    right = distance(c, b);
  if (Math.min(left, right) < 1e-6 || !Number.isFinite(left + right)) return null;
  const cosine = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / (left * right);
  return Number.isFinite(cosine)
    ? (Math.acos(Math.max(-1, Math.min(1, cosine))) * 180) / Math.PI
    : null;
}

function reliable(p: Point | undefined): p is Point {
  return (
    !!p &&
    Number.isFinite(p.x) &&
    Number.isFinite(p.y) &&
    Number.isFinite(p.visibility) &&
    p.x >= 0.01 &&
    p.x <= 0.99 &&
    p.y >= 0.01 &&
    p.y <= 0.99 &&
    p.visibility >= 0.6 &&
    p.visibility <= 1 &&
    (p.presence === undefined ||
      (Number.isFinite(p.presence) && p.presence >= 0.6 && p.presence <= 1))
  );
}

export function pixel(frame: PoseFrame, index: number): Pixel | null {
  const p = frame.points[index];
  if (!reliable(p)) return null;
  return { x: p.x * frame.width, y: p.y * frame.height };
}

export function measure(frame: PoseFrame, locked?: Side): Tracking {
  const { width, height } = frame;
  if (!Number.isFinite(width + height) || Math.min(width, height) <= 0)
    return { quality: "missing", sample: null };
  let best: Measurement | null = null;
  let score = -1;
  let fault: Exclude<Tracking["quality"], "visible"> = "missing";
  for (const side of ["left", "right"] as const) {
    if (locked && side !== locked) continue;
    const i = side === "left" ? 0 : 1;
    const shoulder = pixel(frame, 11 + i),
      hip = pixel(frame, 23 + i),
      knee = pixel(frame, 25 + i),
      ankle = pixel(frame, 27 + i);
    if (!shoulder || !hip || !knee || !ankle) {
      // Report what the detector can see without guessing why a joint is missing.
      if (fault === "missing" && (shoulder || hip || knee || ankle)) {
        fault = shoulder && hip && (!knee || !ankle) ? "legs" : "framing";
      }
      continue;
    }
    const thigh = distance(hip, knee),
      shin = distance(knee, ankle),
      leg = thigh + shin;
    if (leg < height * 0.2 || leg > height * 0.85) {
      fault = leg > height * 0.85 ? "framing" : "distance";
      continue;
    }
    const other = pixel(frame, 12 - i),
      farHip = pixel(frame, 24 - i);
    if (
      (other && Math.abs(shoulder.x - other.x) > leg * 0.34) ||
      (farHip && Math.abs(hip.x - farHip.x) > leg * 0.26)
    ) {
      fault = "angle";
      continue;
    }
    const k = angle(hip, knee, ankle),
      h = angle(shoulder, hip, knee);
    if (
      k === null ||
      h === null ||
      thigh < 0.23 * leg ||
      shin < 0.23 * leg ||
      shoulder.y >= hip.y ||
      ankle.y <= knee.y
    )
      continue;
    const confidence = [11, 23, 25, 27].reduce(
      (sum, n) => sum + (frame.points[n + i]?.visibility ?? 0),
      0,
    );
    if (confidence > score) {
      best = {
        side,
        knee: k,
        hip: h,
        height: (ankle.y - hip.y) / leg,
        scale: leg / height,
        footX: ankle.x / height,
        footY: ankle.y / height,
      };
      score = confidence;
    }
  }
  return best ? { quality: "visible", sample: best } : { quality: fault, sample: null };
}

const bones = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [29, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [30, 32],
] as const;
export function overlay(canvas: HTMLCanvasElement, frame: PoseFrame) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (canvas.width !== frame.width || canvas.height !== frame.height) {
    canvas.width = frame.width;
    canvas.height = frame.height;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = Math.max(2, frame.width / 270);
  ctx.strokeStyle = "#c1fa40";
  ctx.fillStyle = "#fff";
  ctx.lineCap = "round";
  for (const [a, b] of bones) {
    const p = pixel(frame, a),
      q = pixel(frame, b);
    if (!p || !q) continue;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    for (const point of [p, q]) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, ctx.lineWidth * 1.65, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}
