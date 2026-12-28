import { type Body, mix, move, type Point, posture } from "./poses";
import type { ExerciseId, Side } from "./types";

const lime = "#c5ff50";
export function render(
  ctx: CanvasRenderingContext2D,
  id: ExerciseId,
  arm: Side,
  amount: number,
  back: boolean,
) {
  const push = id === "push_up",
    curl = id === "bicep_curl",
    front = id === "alternating_side_lunge";
  ctx.save();
  ctx.clearRect(0, 0, 640, 400);
  ctx.translate(16, 17);
  ctx.scale(0.95, 0.95);
  if (curl && arm === "left") {
    ctx.translate(640, 0);
    ctx.scale(-1, 1);
  }
  function line(a: Point, b: Point, color: string, width = 1) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function disc(a: Point, r: number, c: string) {
    ctx.beginPath();
    ctx.arc(...a, r, 0, 2 * Math.PI);
    ctx.fillStyle = c;
    ctx.fill();
  }
  function joint(p: Point) {
    disc(p, 17, "#bcff4220");
    disc(p, 9, lime);
    disc(p, 7, "#15280e");
    disc(p, 3.6, "#edffc5");
  }
  // Tapered shells overlap at the joint centers. A broad edge light
  // and a second narrow seam keep the near and far limbs distinct.
  function shell(a: Point, b: Point, r: number, t: number, dim = false, lit = false) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    ctx.save();
    ctx.translate(...a);
    ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    const g = ctx.createLinearGradient(0, -r, 0, r);
    const palette: [string, string, string] = dim
      ? ["#56685b", "#33423d", "#1d2927"]
      : lit
        ? ["#dbff88", "#789d39", "#253e22"]
        : ["#f3f7ef", "#9daea8", "#455354"];
    g.addColorStop(0, palette[0]);
    g.addColorStop(0.45, palette[1]);
    g.addColorStop(1, palette[2]);
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.bezierCurveTo(d * 0.42, -r * 1.28, d * 0.68, -t, d, -t);
    ctx.quadraticCurveTo(d + 1.62 * t, 0, d, t);
    ctx.bezierCurveTo(d * 0.68, t, d * 0.35, r * 1.35, 0, r);
    ctx.bezierCurveTo(-r * 1.22, r, -r * 1.22, -r, 0, -r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = dim ? "#5c7166" : lit ? lime : "#d8ece1";
    ctx.stroke();
    line(
      [d * 0.18, -r * 0.64],
      [d * 0.7, -t * 0.69],
      dim ? "#778c82" : lit ? "#f1ffbb" : "#f2fffba3",
      1.5,
    );
    ctx.restore();
  }
  const [far, near] = posture(id, amount);
  const s = front ? mix(far.shoulder, near.shoulder, 0.5) : near.shoulder;
  const h = front ? mix(far.hip, near.hip, 0.5) : near.hip;
  const head = mix(h, s, 1.37);
  const shade = ctx.createRadialGradient(320, 344, 0, 320, 344, 248);
  shade.addColorStop(0, "#b9ff5128");
  shade.addColorStop(1, "#b9ff5100");
  ctx.save();
  ctx.translate(0, 344 * 0.93);
  ctx.scale(1, 0.07);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 640, 640);
  ctx.restore();
  line([42, 345], [598, 345], "#b6d5ac75", 1.4);
  for (let x = 60; x <= 580; x += 20) line([x, 346], [x, x % 100 === 0 ? 357 : 351], "#c9f1bf69");
  function leg(b: Body, dim: boolean, side: number) {
    const p = b.ankle,
      tip = move(p, push ? -13 : 30 * side, push ? 32 : 12);
    shell(p, tip, 9, 6, dim);
    if (!push) shell(move(p, -side * 7, 10), tip, 7, 5, dim);
    shell(b.knee, p, 13, 7, dim);
    shell(b.hip, b.knee, 19, 11, dim, !dim && !curl && !push && (!front || side * amount > 0.15));
  }
  function hand(b: Body, dim: boolean) {
    shell(b.shoulder, b.elbow, 13, 9, dim, !dim && (push || curl));
    shell(b.elbow, b.wrist, 10, 6, dim);
    if (push) shell(move(b.wrist, 0, 7), move(b.wrist, -22, 10), 9, 6, dim);
    else disc(b.wrist, 9, dim ? "#596e66" : "#dce8e3");
  }
  leg(far, !front, front ? -1 : 1);
  if (!front) hand(far, true);
  shell(h, mix(h, s, 0.52), front ? 31 : 20, front ? 24 : 16);
  shell(mix(h, s, 0.42), s, front ? 24 : 16, front ? 39 : 23);
  shell(s, head, 10, 11);
  ctx.save();
  ctx.translate(...head);
  ctx.rotate(push ? 1.78 : 0.04);
  shell([0, -3], [0, 6], 16, 14);
  shell([front ? -14 : 3, 0], [16, 0], 5, 4, true);
  line([front ? -9 : 9, 0], [16, 0], lime, 2);
  ctx.restore();
  leg(near, false, 1);
  if (front) hand(far, false);
  hand(near, false);
  if (front) {
    joint(far.knee);
    joint(near.knee);
  } else if (curl || push) joint(near.elbow);
  else {
    joint(near.hip);
    joint(near.knee);
  }
  // Direction chevron, independent of live tracking.
  const origin: Point = front ? [475, 141] : push ? [100, 258] : curl ? [458, 176] : [157, 200];
  ctx.save();
  ctx.translate(...origin);
  ctx.rotate(
    front ? (amount < 0 !== back ? Math.PI : 0) : curl !== back ? -Math.PI / 2 : Math.PI / 2,
  );
  line([-34, 0], [31, 0], lime, 2);
  line([19, -9], [32, 0], lime, 3);
  line([19, 9], [32, 0], lime, 3);
  ctx.restore();
  ctx.restore();
}
