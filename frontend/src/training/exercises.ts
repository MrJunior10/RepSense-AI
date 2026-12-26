import { curl, curlFor, pushUp } from "./arms";
import { CycleAnalyzer, type CycleConfig, type Phases, type Signal } from "./cycle";
import { lunge } from "./lunge";
import { SquatAnalyzer, squat } from "./squat";
import type {
  ExerciseConfig,
  ExerciseId,
  Measurement,
  Movement,
  Observation,
  PoseFrame,
  Quality,
  RepEvent,
  Side,
} from "./types";

type Exercise = {
  id: ExerciseId;
  startCue: "start" | "startPush" | "startCurl" | "startLunge";
  name: string;
  difficulty: string;
  description: string;
  view: string;
  camera: string;
  landmarks: string;
  setup: string;
  calibration: string;
  phases: Phases;
  config: CycleConfig | ExerciseConfig;
  cues: { return: string; incomplete: string };
  issues: Partial<Record<Quality, string>>;
  metrics: (sample: Measurement | Signal | null, last?: Side) => [string, string][];
  summary: {
    label: string;
    explanation: string;
    unit: string;
    observation: (value: number | null) => Observation;
  };
};

const degree = (n?: number) => (n === undefined ? "—" : `~${Math.round(n)}°`);
const incomplete =
  "Rep not counted. The full cycle wasn’t detected. Stay within a comfortable range.";
const armMetrics: Exercise["metrics"] = (s) => [
  ["Elbow angle", degree(s && "position" in s ? s.position : undefined)],
  ["Tracked arm", s?.side ?? "—"],
];
const elbow = {
  label: "Mean peak elbow bend",
  unit: "°",
  explanation:
    "Estimated change from the starting elbow angle during counted reps. This doesn’t rate your form.",
};
const armIssues = {
  arms: "Keep your shoulder, elbow and wrist visible on the same side.",
  unstable: "Keep the camera fixed and return to your starting position.",
  angle: "Turn side-on so the working arm is clearly visible.",
  distance: "Move the camera closer while keeping the required joints visible.",
};

export function curlExercise(side: Side): Exercise {
  return {
    id: curl.exercise,
    startCue: "startCurl",
    name: "Bicep curl",
    difficulty: "Beginner",
    view: "Single arm",
    description: `Curl and lower your ${side} arm for one rep. No weight needed.`,
    camera: `Place the camera at elbow height with your ${side} side facing it.`,
    landmarks: `Keep your ${side} shoulder, elbow and wrist in view.`,
    setup: `Relax your ${side} arm down. Keep your elbow by your side.`,
    calibration: "Arm down",
    config: curlFor(side),
    phases: curl.phases,
    cues: { return: `Lower your ${side} forearm back to the start.`, incomplete },
    issues: {
      ...armIssues,
      arms: `Show your ${side} shoulder, elbow and wrist. Keep your upper arm still.`,
    },
    metrics: armMetrics,
    summary: {
      ...elbow,
      observation: (mean_elbow_bend_deg) => ({ exercise: curl.exercise, mean_elbow_bend_deg }),
    },
  };
}
export const exercises: Record<ExerciseId, Exercise> = {
  bodyweight_squat: {
    id: squat.exercise,
    startCue: "start",
    name: "Bodyweight squat",
    difficulty: "Beginner",
    view: "Side view",
    description: "Lower and return to standing. Each complete cycle counts once.",
    camera: "Place the camera near hip height on a steady surface.",
    landmarks: "Turn sideways. Keep shoulders, hips, knees and ankles in view.",
    setup: "Stand naturally to calibrate. Keep your hips and knees straight and comfortable.",
    calibration: "Standing",
    phases: { start: "Standing", outbound: "Descending", peak: "Bottom", returning: "Ascending" },
    config: squat,
    cues: { return: "Return to standing to complete the repetition.", incomplete },
    issues: {
      missing: "Stand sideways in good light with your full body in view.",
      framing: "Move farther back so your shoulders, hips and feet are all visible.",
      legs: "Keep your knees and ankles visible. Step back if your feet are cut off.",
      distance: "Move a little closer while keeping your full body in view.",
      angle: "Turn sideways to the camera with your full body in view.",
      unstable: "Keep the camera steady and stand still in the new position.",
    },
    metrics: (s) => [
      ["Knee angle", degree(s && "knee" in s ? s.knee : undefined)],
      ["Hip angle", degree(s && "hip" in s ? s.hip : undefined)],
    ],
    summary: {
      label: "Mean peak knee bend",
      unit: "°",
      explanation:
        "Bend is the estimated change from standing during counted reps. It doesn’t rate your form.",
      observation: (mean_knee_bend_deg) => ({ exercise: squat.exercise, mean_knee_bend_deg }),
    },
  },
  push_up: {
    id: pushUp.exercise,
    startCue: "startPush",
    name: "Push-up",
    difficulty: "Intermediate",
    view: "Side view",
    description: "Floor push-up on toes. Lower and return to the top for one rep.",
    camera: "Set the camera low and level beside you, far enough to fit your full body.",
    landmarks: "Show shoulder, elbow, wrist, hip, knee and ankle on one side.",
    setup: "Hold the top of a floor push-up on hands and toes, arms comfortably extended.",
    calibration: "Upper position",
    config: pushUp,
    phases: pushUp.phases,
    cues: { return: "Return to the upper position at a comfortable pace.", incomplete },
    issues: {
      ...armIssues,
      legs: "Keep the near knee and ankle in frame.",
      framing: "Move farther back to fit your shoulder, hip and feet in view.",
      floor: "Lower the camera and aim along the floor. Keep hands and feet in frame.",
      plank:
        "Body in view. Rest first. When ready, start on hands and toes with your body extended.",
    },
    metrics: armMetrics,
    summary: {
      ...elbow,
      observation: (mean_elbow_bend_deg) => ({ exercise: pushUp.exercise, mean_elbow_bend_deg }),
    },
  },
  bicep_curl: curlExercise("left"),
  alternating_side_lunge: {
    id: lunge.exercise,
    startCue: "startLunge",
    name: "Alternating side lunge",
    difficulty: "Intermediate",
    view: "Front view",
    description:
      "Feet stay planted. Shift and lower to one side, then recenter for one rep. Alternate sides.",
    camera: "Face a level camera at hip height. Leave space on both sides.",
    landmarks: "Keep both hips, knees and ankles visible throughout.",
    setup: "Stand centered in a comfortably wide stance with both legs extended.",
    calibration: "Center stance",
    config: lunge,
    phases: lunge.phases,
    cues: {
      return: "Come back to center before changing sides.",
      incomplete: "Rep not counted. Return to center and follow the next side shown.",
    },
    issues: {
      angle: "Face the camera with both legs clearly separated.",
      legs: "Keep both hips, knees and ankles in view.",
      distance: "Fit both legs clearly in frame in a comfortably wide stance.",
      unstable: "Keep your feet and camera still. Return to center before switching sides.",
      framing: "Face the camera with your full stance in view.",
    },
    metrics: (s, last) => [
      ["Hip offset", s && "position" in s ? `~${Math.round(100 - s.position)}% of stance` : "—"],
      ["Next side", last ? (last === "left" ? "Right" : "Left") : "Either"],
    ],
    summary: {
      label: "Mean peak hip shift",
      unit: "% of stance",
      explanation:
        "Estimated lateral change from center during counted reps, as a percentage of ankle spacing. Each alternating return counts once.",
      observation: (mean_hip_shift_pct) => ({ exercise: lunge.exercise, mean_hip_shift_pct }),
    },
  },
};

export interface Analyzer {
  state: Movement;
  quality: Quality;
  sample: Signal | Measurement | null;
  progress: number;
  config: CycleConfig | ExerciseConfig;
  readonly holdingStandingPose?: boolean;
  readonly holdingStart?: boolean;
  readonly lastSide?: Side;
  readonly lastRejection?: string;
  readonly change?: number;
  readonly travel?: number;
  interrupt(quality?: Quality): void;
  update(
    frame: PoseFrame,
    active: boolean,
  ): RepEvent | { type: "rep"; at: number; durationMs: number; change: number } | null;
}

export function createAnalyzer(exercise: Exercise, lastSide?: Side) {
  return exercise.config.exercise === "bodyweight_squat"
    ? new SquatAnalyzer(exercise.config)
    : new CycleAnalyzer(exercise.config, lastSide);
}
