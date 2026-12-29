import type { Pixel } from "./geometry";
import type { Movement, PoseFrame, Quality, Side } from "./types";

export type Phases = {
  start: Movement;
  outbound: Movement;
  peak: Movement;
  returning: Movement;
};

// Distances are normalized to the frame height. Level decreases on the outward stroke.
export type Signal = {
  side?: Side;
  direction?: Side;
  position: number;
  level: number;
  scale: number;
  anchor: Pixel;
  secondary: Pixel;
  hipHeight?: number;
  knees?: Record<Side, number>;
  ready: boolean;
  hint?: string;
  peakAllowed: boolean;
};

export type CycleConfig = {
  exercise: "push_up" | "bicep_curl" | "alternating_side_lunge";
  phases: Phases;
  calibrationMs: number;
  recoveryMs: number;
  smoothingMs: number;
  maxGapMs: number;
  dwellMs: number;
  minRepMs: number;
  entryChange: number;
  peakChange: number;
  returnChange: number;
  reversalChange: number;
  entryTravel: number;
  peakTravel: number;
  returnTravel: number;
  measure: (frame: PoseFrame, base: Signal | null) => Signal | Exclude<Quality, "visible">;
};

export const timing = {
  calibrationMs: 900,
  recoveryMs: 600,
  smoothingMs: 65,
  maxGapMs: 450,
  dwellMs: 85,
  minRepMs: 650,
};

export class CycleAnalyzer {
  state: Movement = "Not ready";
  quality: Quality = "missing";
  sample: Signal | null = null;
  progress = 0;
  readonly config: CycleConfig;
  private previous = -Infinity;
  private lastPosition?: number;
  private stableFrames = 0;
  private startPosition = 0;
  private startLevel = 0;
  lastRejection = "";
  change = 0;
  travel = 0;
  private anchor: Signal | null = null;
  private reference: Signal | null = null;
  private recovering = false;
  private since = 0;
  private held: number | null = null;
  private started = 0;
  private peak = 0;
  private farthest = 0;

  lastSide?: Side;
  private direction?: Side;

  constructor(config: CycleConfig, lastSide?: Side) {
    this.lastSide = lastSide;
    this.config = config;
  }

  get holdingStart() {
    return this.state === "Calibrating" && !!this.anchor;
  }

  interrupt(quality: Quality = "missing") {
    if (this.holdingStart) this.lastRejection = "Starting hold interrupted";
    else if (
      this.reference &&
      this.state !== this.config.phases.start &&
      this.state !== "Rep completed"
    )
      this.lastRejection = "Movement interrupted before return";
    this.change = this.travel = 0;
    this.state = "Tracking lost";
    this.quality = quality;
    this.direction = undefined;
    this.lastPosition = undefined;
    this.recovering ||= !!this.reference;
    this.sample = this.anchor = this.reference = null;
    this.progress = 0;
    this.held = null;
  }

  private enter(state: Movement, at: number) {
    this.state = state;
    this.since = at;
    this.held = null;
  }

  private holds(test: boolean, at: number) {
    if (!test) this.held = null;
    else this.held ??= at;
    return this.held !== null && at - this.held >= this.config.dwellMs;
  }

  private calibrate(s: Signal, at: number) {
    this.state = "Calibrating";
    if (!s.ready) {
      if (this.anchor && !this.recovering)
        this.lastRejection = "Left the starting position during the hold";
      this.anchor = null;
      this.progress = 0;
      return;
    }
    if (
      !this.anchor ||
      Math.abs(this.anchor.position - s.position) > 9 ||
      Math.abs(this.anchor.level - s.level) > 0.05
    ) {
      if (this.anchor && !this.recovering) this.lastRejection = "Start was moving. Hold briefly.";
      this.stableFrames = 0;
      this.anchor = s;
      this.since = at;
    }
    const duration = this.recovering ? this.config.recoveryMs : this.config.calibrationMs;
    this.stableFrames++;
    // Keep only running means over this uninterrupted hold.
    this.startPosition += (s.position - this.startPosition) / this.stableFrames;
    this.startLevel += (s.level - this.startLevel) / this.stableFrames;
    this.progress = Math.min(1, (at - this.since) / duration, this.stableFrames / 4);
    if (this.progress === 1) {
      this.reference = {
        ...s,
        position: this.startPosition,
        level: this.startLevel,
      };
      this.recovering = false;
      this.enter(this.config.phases.start, at);
    }
  }

  update(
    frame: PoseFrame,
    active: boolean,
  ): { type: "rep"; at: number; durationMs: number; change: number } | null {
    const { at, width, height } = frame;
    const cfg = this.config;
    const phase = cfg.phases;
    if (!Number.isFinite(at) || at <= this.previous) return null;
    const dt = at - this.previous;
    this.previous = at;
    if (
      (Number.isFinite(dt) && dt > cfg.maxGapMs) ||
      !Number.isFinite(width + height) ||
      Math.min(width, height) <= 0
    ) {
      this.interrupt();
      return null;
    }
    const base = this.reference;
    const raw = cfg.measure(frame, base ?? this.anchor);
    if (typeof raw === "string") {
      this.interrupt(raw);
      return null;
    }
    const old = this.sample;
    // A jump across the whole stroke in one capture has no observed direction.
    if (
      base &&
      this.lastPosition !== undefined &&
      Math.abs(raw.position - this.lastPosition) >= cfg.peakChange
    ) {
      this.interrupt("unstable");
      return null;
    }
    this.lastPosition = raw.position;
    const a = 1 - Math.exp(-dt / cfg.smoothingMs);
    const s =
      old && raw.side === old.side
        ? {
            ...raw,
            position: old.position + a * (raw.position - old.position),
            level: old.level + a * (raw.level - old.level),
          }
        : raw;
    this.sample = s;
    this.quality = "visible";
    if (!base) {
      this.calibrate(s, at);
      return null;
    }

    const change = base.position - s.position;
    const travel = base.level - s.level;
    this.change = change;
    this.travel = travel;
    const home = s.ready && change <= cfg.returnChange && Math.abs(travel) <= cfg.returnTravel;
    if (!active) {
      if (!home) this.interrupt("unstable");
      return null;
    }
    if (this.state === "Rep completed" && (at - this.since >= 350 || !home))
      this.enter(phase.start, at);
    if (this.state === phase.start) {
      if (this.holds(change >= cfg.entryChange && travel >= cfg.entryTravel, at)) {
        this.direction = s.direction;
        this.started = this.held ?? at;
        this.peak = change;
        this.farthest = travel;
        this.enter(phase.outbound, at);
      }
      return null;
    }
    if (s.direction && this.direction !== s.direction) {
      this.interrupt("unstable");
      return null;
    }
    if (at - this.started > 15000) {
      this.interrupt("unstable");
      this.lastRejection = "No confirmed return within 15 seconds";
      return null;
    }
    this.peak = Math.max(this.peak, change);
    this.farthest = Math.max(this.farthest, travel);
    if (this.state === phase.outbound) {
      if (home) {
        this.lastRejection =
          this.peak < cfg.peakChange
            ? `Partial cycle · peak change ${Math.round(this.peak)} below ${cfg.peakChange}`
            : this.farthest < cfg.peakTravel
              ? `Partial cycle · peak travel ${Math.round(this.farthest * 100)}% below ${cfg.peakTravel * 100}%`
              : "Peak not confirmed by supporting motion and dwell";
        this.enter(phase.start, at);
      } else if (
        this.holds(s.peakAllowed && change >= cfg.peakChange && travel >= cfg.peakTravel, at)
      )
        this.enter(phase.peak, at);
    } else if (this.state === phase.peak) {
      if (
        at - this.since >= cfg.dwellMs &&
        this.peak - change >= cfg.reversalChange &&
        this.farthest - travel >= cfg.peakTravel * 0.2
      ) {
        this.enter(phase.returning, at);
        // A low-frame-rate capture may first show reversal at home. Include
        // this sample in the return hold, still requiring a later confirmation.
        this.holds(home, at);
      }
    } else if (this.state === phase.returning) {
      if (change >= this.peak - cfg.reversalChange * 0.4) this.enter(phase.peak, at);
      else if (this.holds(home, at)) {
        const durationMs = at - this.started;
        if (durationMs < cfg.minRepMs || (this.direction && this.direction === this.lastSide)) {
          this.lastRejection = durationMs < cfg.minRepMs ? "Cycle too brief" : "Repeated side";
          this.enter(phase.start, at);
        } else {
          this.lastSide = this.direction;
          this.enter("Rep completed", at);
          return { type: "rep", at, durationMs, change: this.peak };
        }
      }
    }
    return null;
  }
}
