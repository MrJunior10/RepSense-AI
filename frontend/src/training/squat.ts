import { measure } from "./geometry";
import type { ExerciseConfig, Measurement, Movement, PoseFrame, Quality, RepEvent } from "./types";

export const squat: ExerciseConfig = {
  exercise: "bodyweight_squat",
  calibrationMs: 1300,
  recoveryMs: 600,
  maxGapMs: 450,
  smoothingMs: 65,
  downDegrees: 18,
  depthDegrees: 52,
  minDrop: 0.115,
  upDegrees: 12,
  standingDegrees: 11,
  dwellMs: 85,
  minRepMs: 650,
};

function moved(a: Measurement, b: Measurement) {
  return (
    Math.hypot(a.footX - b.footX, a.footY - b.footY) > 0.14 * a.scale ||
    Math.abs(a.scale - b.scale) > 0.23 * a.scale
  );
}

export class SquatAnalyzer {
  state: Movement = "Not ready";
  quality: Quality = "missing";
  sample: Measurement | null = null;
  progress = 0;
  private reference: Measurement | null = null;
  private anchor: Measurement | null = null;
  private since = 0;
  private previousKnee?: number;
  private stableFrames = 0;
  private previous = -Infinity;
  private started = 0;
  private peak = 0;
  private deepest = 0;
  private heldFrom: number | null = null;
  private recovering = false;
  readonly config: ExerciseConfig;

  constructor(config = squat) {
    this.config = config;
  }

  get holdingStandingPose() {
    return this.state === "Calibrating" && this.anchor !== null;
  }

  interrupt(quality: Quality = "missing") {
    this.state = "Tracking lost";
    this.quality = quality;
    this.previousKnee = undefined;
    this.sample = null;
    this.recovering ||= this.reference !== null;
    this.anchor = null;
    this.reference = null;
    this.progress = 0;
    this.heldFrom = null;
  }

  private enter(state: Movement, at: number) {
    this.state = state;
    this.heldFrom = null;
    this.since = at;
  }

  private holds(test: boolean, at: number) {
    if (!test) {
      this.heldFrom = null;
      return false;
    }
    this.heldFrom ??= at;
    return at - this.heldFrom >= this.config.dwellMs;
  }

  private calibrate(s: Measurement, at: number) {
    this.state = "Calibrating";
    if (s.knee < 154 || s.hip < 145 || s.height < 0.85) {
      this.anchor = null;
      this.progress = 0;
      return;
    }
    if (
      !this.anchor ||
      moved(this.anchor, s) ||
      Math.abs(this.anchor.knee - s.knee) > 9 ||
      Math.abs(this.anchor.height - s.height) > 0.045 ||
      Math.abs(this.anchor.hip - s.hip) > 12
    ) {
      this.stableFrames = 0;
      this.anchor = s;
      this.since = at;
    }
    this.progress = Math.min(
      1,
      ++this.stableFrames / 4,
      (at - this.since) / (this.recovering ? this.config.recoveryMs : this.config.calibrationMs),
    );
    if (this.progress === 1) {
      this.reference = s;
      this.recovering = false;
      this.enter("Standing", at);
    }
  }

  update(frame: PoseFrame, active: boolean): RepEvent | null {
    const { at } = frame;
    const cfg = this.config;
    if (!Number.isFinite(at) || at <= this.previous) return null;
    const dt = at - this.previous;
    this.previous = at;
    if (Number.isFinite(dt) && dt > cfg.maxGapMs) {
      this.interrupt();
      return null;
    }
    const track = measure(frame, this.reference?.side ?? this.anchor?.side);
    if (!track.sample) {
      this.interrupt(track.quality);
      return null;
    }
    const raw = track.sample;
    const base = this.reference;
    const origin = base ?? this.anchor;
    if (origin && moved(origin, raw)) {
      this.interrupt("unstable");
      return null;
    }
    // Reject a full-depth jump between stills before smoothing can invent a descent.
    if (
      base &&
      this.previousKnee !== undefined &&
      Math.abs(raw.knee - this.previousKnee) >= cfg.depthDegrees
    ) {
      this.interrupt("unstable");
      return null;
    }
    this.previousKnee = raw.knee;
    this.quality = "visible";
    const old = this.sample;
    const alpha = 1 - Math.exp(-dt / cfg.smoothingMs);
    const s =
      old && old.side === raw.side
        ? {
            ...raw,
            knee: old.knee + alpha * (raw.knee - old.knee),
            hip: old.hip + alpha * (raw.hip - old.hip),
            height: old.height + alpha * (raw.height - old.height),
          }
        : raw;
    this.sample = s;
    if (!base) {
      this.calibrate(s, at);
      return null;
    }
    const bend = base.knee - s.knee;
    const drop = base.height - s.height;
    const upright = bend <= cfg.standingDegrees && drop < 0.055 && s.hip >= base.hip - 20;
    if (!active) {
      if (!upright) this.interrupt("unstable");
      return null;
    }
    if (this.state === "Rep completed" && (at - this.since >= 350 || !upright))
      this.enter("Standing", at);
    if (this.state === "Standing") {
      if (this.holds(bend >= cfg.downDegrees && drop > 0.018, at)) {
        this.started = this.heldFrom ?? at;
        this.peak = bend;
        this.deepest = drop;
        this.enter("Descending", at);
      }
      return null;
    }
    if (at - this.started > 15000) {
      this.interrupt("unstable");
      return null;
    }
    this.peak = Math.max(this.peak, bend);
    this.deepest = Math.max(this.deepest, drop);
    if (this.state === "Descending") {
      if (upright) {
        this.enter("Standing", at);
        return null;
      }
      if (
        this.holds(bend >= cfg.depthDegrees && drop >= cfg.minDrop && s.hip < base.hip - 15, at)
      ) {
        this.enter("Bottom", at);
      }
    } else if (this.state === "Bottom") {
      if (
        at - this.since >= cfg.dwellMs &&
        this.peak - bend >= cfg.upDegrees &&
        this.deepest - drop > 0.035
      ) {
        this.enter("Ascending", at);
        this.holds(upright, at);
      }
    } else if (this.state === "Ascending") {
      if (bend >= this.peak - 5) {
        this.enter("Bottom", at);
        return null;
      }
      if (this.holds(upright, at)) {
        const durationMs = at - this.started;
        if (durationMs < cfg.minRepMs) {
          this.enter("Standing", at);
          return null;
        }
        this.enter("Rep completed", at);
        return { type: "rep", at, durationMs, bend: this.peak };
      }
    }
    return null;
  }
}
