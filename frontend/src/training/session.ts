import { type Analyzer, createAnalyzer, curlExercise, exercises } from "./exercises";
import { framing, framingText } from "./framing";
import type {
  CoachingEvent,
  ExerciseId,
  PoseFrame,
  Side,
  WorkoutSession,
  WorkoutSummary,
} from "./types";

const priority = { lost: 4, ready: 1, return: 1, incomplete: 2, rep: 2, complete: 5, rest: 3 };
export class Feedback {
  current: CoachingEvent | null = null;
  private last = new Map<CoachingEvent["type"], number>();
  emit(type: CoachingEvent["type"], at: number) {
    const prev = this.current;
    if (at - (this.last.get(type) ?? -Infinity) < (type === "rep" ? 500 : 1800)) return;
    if (prev && at - prev.at < 900 && priority[type] < priority[prev.type]) return;
    this.current = { type, at };
    this.last.set(type, at);
  }
}

export class Session {
  readonly exercise;
  analyzer: Analyzer;
  private lastSide?: Side;
  feedback = new Feedback();
  state: WorkoutSession;
  private runningFrom: number | null = null;
  framing: ReturnType<typeof framing> | null = null;
  lastIssue = "";
  lastTransition = "Waiting for camera";
  lastRejection = "";
  private transition(from: string) {
    const next = this.analyzer.state;
    if (next !== from) this.lastTransition = `${from} → ${next}`;
  }
  private repTime = 0;
  private totalChange = 0;
  private interrupted = false;
  private lastFrame = -Infinity;

  constructor(
    target = 10,
    id: ExerciseId = "bodyweight_squat",
    readonly arm: Side = "left",
  ) {
    this.exercise = id === "bicep_curl" ? curlExercise(arm) : exercises[id];
    this.analyzer = createAnalyzer(this.exercise);
    this.state = { status: "setup", target, reps: 0, interruptions: 0, activeMs: 0 };
  }
  start(at: number) {
    if (
      this.state.status !== "setup" ||
      this.analyzer.state !== this.exercise.phases.start ||
      !Number.isFinite(at) ||
      at < this.lastFrame ||
      at - this.lastFrame > this.analyzer.config.maxGapMs
    )
      return false;
    this.state.status = "active";
    this.runningFrom = at;
    this.feedback.emit("ready", at);
    return true;
  }
  elapsed(at: number) {
    return Math.round(
      this.state.activeMs +
        (this.state.status === "active" && this.runningFrom !== null
          ? Math.max(0, at - this.runningFrom)
          : 0),
    );
  }
  pause(at: number) {
    if (this.state.status !== "active") return;
    this.state.activeMs = this.elapsed(at);
    this.runningFrom = null;
    this.state.status = "paused";
    this.lastTransition = `${this.analyzer.state} → Paused`;
    this.analyzer = createAnalyzer(this.exercise, this.lastSide);
    this.analyzer.state = "Paused";
    this.feedback = new Feedback();
    this.framing = null;
    this.feedback.emit("rest", at);
  }
  resume(at: number) {
    if (this.state.status !== "paused") return;
    this.state.status = "active";
    this.lastFrame = Math.max(this.lastFrame, at);
    this.lastTransition = "Paused → Recalibration";
    this.interrupted = false;
    this.feedback = new Feedback();
    this.analyzer = createAnalyzer(this.exercise, this.lastSide);
  }
  lost(at: number) {
    if (this.state.status === "paused" || this.state.status === "ended") return;
    const before = this.analyzer.state;
    if (before !== "Tracking lost") this.framing = null;
    if (before !== "Tracking lost") this.analyzer.interrupt();
    this.transition(before);
    this.lastIssue = `${this.analyzer.quality} · ${framingText(this.framing)}`;
    if (this.runningFrom !== null) {
      this.state.activeMs = this.elapsed(
        Math.min(at, this.lastFrame + this.analyzer.config.maxGapMs),
      );
      this.runningFrom = null;
      this.lastRejection = this.analyzer.lastRejection || "Tracking interrupted";
    }
    if (this.state.status === "active" && !this.interrupted) {
      this.interrupted = true;
      this.state.interruptions++;
      this.feedback.emit("lost", at);
    }
  }
  frame(frame: PoseFrame) {
    const { at } = frame;
    const active = this.state.status === "active";
    if (
      !Number.isFinite(at) ||
      at <= this.lastFrame ||
      (!active && this.state.status !== "setup") ||
      this.state.reps >= this.state.target ||
      (this.runningFrom !== null && at < this.runningFrom)
    )
      return;
    const before = this.analyzer.state;
    const phases = this.exercise.phases;
    const locked = this.exercise.id === "bicep_curl" ? this.arm : this.analyzer.sample?.side;
    const previousReason = this.analyzer.lastRejection;
    const event = this.analyzer.update(frame, active);
    this.framing = framing(frame, this.exercise.id, this.analyzer.sample?.side ?? locked);
    this.transition(before);
    if (this.analyzer.lastRejection && this.analyzer.lastRejection !== previousReason)
      this.lastRejection = this.analyzer.lastRejection;
    if (this.analyzer.state === "Tracking lost") this.lost(at);
    // Cap time across a delivery gap against the preceding frame.
    this.lastFrame = at;
    if (this.analyzer.state === phases.start) {
      this.interrupted = false;
      if (active && this.runningFrom === null) this.runningFrom = at;
    }
    if (
      active &&
      this.analyzer.state === phases.start &&
      (before === phases.outbound || before === phases.returning)
    ) {
      this.lastRejection = this.analyzer.lastRejection || "Full squat cycle not confirmed";
      this.feedback.emit("incomplete", at);
    }
    if (this.analyzer.state === phases.returning) this.feedback.emit("return", at);
    if (event) {
      this.repTime += event.durationMs;
      this.totalChange += "bend" in event ? event.bend : event.change;
      this.lastSide = this.analyzer.lastSide;
      this.state.reps++;
      this.feedback.emit(this.state.reps === this.state.target ? "complete" : "rep", at);
    }
  }
  end(at: number): WorkoutSummary {
    const { reps, target, interruptions } = this.state;
    this.state.activeMs = this.elapsed(at);
    this.state.status = "ended";
    this.runningFrom = null;
    // Release calibration references. Only aggregate results and local diagnostic text survive.
    this.analyzer = createAnalyzer(this.exercise);
    this.framing = null;
    return {
      ...this.exercise.summary.observation(reps ? Math.round(this.totalChange / reps) : null),
      reps,
      target,
      interruptions,
      active_ms: this.state.activeMs,
      mean_rep_ms: reps ? Math.round(this.repTime / reps) : null,
    };
  }
  reset() {
    return new Session(this.state.target, this.exercise.id, this.arm);
  }
}
