export type Point = { x: number; y: number; visibility: number; presence?: number };
export type PoseFrame = {
  at: number; // monotonic capture time in ms
  width: number;
  height: number;
  points: (Point | undefined)[];
};
export type Side = "left" | "right";
export type Quality =
  | "visible"
  | "missing"
  | "legs"
  | "arms"
  | "floor"
  | "plank"
  | "framing"
  | "angle"
  | "distance"
  | "unstable";
export type Measurement = {
  side: Side;
  knee: number;
  hip: number;
  height: number;
  scale: number;
  footX: number;
  footY: number;
};
export type Tracking =
  | { quality: "visible"; sample: Measurement }
  | { quality: Exclude<Quality, "visible">; sample: null };
export type ExerciseConfig = {
  exercise: "bodyweight_squat";
  calibrationMs: number;
  recoveryMs: number;
  maxGapMs: number;
  smoothingMs: number;
  downDegrees: number;
  depthDegrees: number;
  minDrop: number;
  upDegrees: number;
  standingDegrees: number;
  dwellMs: number;
  minRepMs: number;
};
export type Movement =
  | "Not ready"
  | "Calibrating"
  | "Standing"
  | "Upper position"
  | "Lowered"
  | "Centered"
  | "Shifting"
  | "Side lunge"
  | "Returning"
  | "Arm down"
  | "Curling"
  | "Flexed"
  | "Extending"
  | "Descending"
  | "Bottom"
  | "Ascending"
  | "Rep completed"
  | "Tracking lost"
  | "Paused";
export type RepEvent = { type: "rep"; at: number; durationMs: number; bend: number };
export type CoachingEvent = {
  type: "lost" | "ready" | "return" | "incomplete" | "rep" | "complete" | "rest";
  at: number;
};
export type Observation =
  | {
      exercise: "bodyweight_squat";
      mean_knee_bend_deg: number | null;
      mean_elbow_bend_deg?: never;
      mean_hip_shift_pct?: never;
    }
  | {
      exercise: "push_up" | "bicep_curl";
      mean_elbow_bend_deg: number | null;
      mean_knee_bend_deg?: never;
      mean_hip_shift_pct?: never;
    }
  | {
      exercise: "alternating_side_lunge";
      mean_hip_shift_pct: number | null;
      mean_knee_bend_deg?: never;
      mean_elbow_bend_deg?: never;
    };
export type ExerciseId = Observation["exercise"];
export type WorkoutSummary = Observation & {
  reps: number;
  target: number;
  active_ms: number;
  interruptions: number;
  mean_rep_ms: number | null;
};
export type WorkoutSession = {
  status: "setup" | "active" | "paused" | "ended";
  target: number;
  reps: number;
  interruptions: number;
  activeMs: number;
};
export interface WorkoutRepository {
  save(summary: WorkoutSummary): Promise<void>;
  list(): Promise<WorkoutSummary[]>;
  clear(): Promise<void>;
}
