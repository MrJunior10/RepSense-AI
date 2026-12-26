import { pixel } from "./geometry";
import type { ExerciseId, PoseFrame, Side } from "./types";

const joints = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 };
type Joint = keyof typeof joints;
const required: Record<ExerciseId, Joint[]> = {
  bodyweight_squat: ["shoulder", "hip", "knee", "ankle"],
  push_up: ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"],
  bicep_curl: ["shoulder", "elbow", "wrist"],
  alternating_side_lunge: ["hip", "knee", "ankle"],
};

// Visibility alone is useful at rest. Never use it to authorize a count.
export function framing(frame: PoseFrame, id: ExerciseId, locked?: Side) {
  const needs = required[id];
  function check(side: Side) {
    const missing = needs.filter((key) => !pixel(frame, joints[key] + (side === "right" ? 1 : 0)));
    return { side, missing, total: needs.length };
  }
  if (id === "alternating_side_lunge") {
    return {
      side: "both" as const,
      total: needs.length * 2,
      missing: (["left", "right"] as const).flatMap((side) =>
        check(side).missing.map((j) => `${side} ${j}`),
      ),
    };
  }
  if (locked) return check(locked);
  const left = check("left"),
    right = check("right");
  return right.missing.length < left.missing.length ? right : left;
}
export function framingText(f: ReturnType<typeof framing> | null) {
  if (!f) return "Waiting for a frame";
  return `${f.side} · ${f.total - f.missing.length}/${f.total} visible${f.missing.length ? ` · missing ${f.missing.join(", ")}` : ""}`;
}
