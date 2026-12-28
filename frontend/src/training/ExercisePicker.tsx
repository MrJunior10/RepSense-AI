import { ArrowUpRight } from "lucide-react";
import { curlExercise, exercises } from "./exercises";
import type { ExerciseId, Side } from "./types";

export function ExercisePicker({
  selected,
  choose,
}: {
  selected: ExerciseId;
  choose: (id: ExerciseId) => void;
}) {
  return (
    <fieldset aria-label="Choose exercise" className="exercise-picker">
      {Object.values(exercises).map(({ id, name, view }, i) => (
        <button
          type="button"
          aria-label={name}
          key={id}
          aria-pressed={selected === id}
          onClick={() => choose(id)}
        >
          <span aria-hidden="true">0{i + 1}</span>
          <span>
            {name}
            <small>{view}</small>
          </span>
        </button>
      ))}
    </fieldset>
  );
}

// Original schematic pairs, independent of the live pose overlay.
const diagrams = {
  push_up: [
    {
      head: [46, 129],
      path: "M74 153L150 177L207 193L263 209L278 236 M74 153L74 194L74 236L59 236",
    },
    {
      head: [40, 177],
      path: "M70 191L150 200L207 205L263 209L278 236 M70 191L106 214L74 236L59 236",
    },
  ],
  bicep_curl: [
    { head: [130, 59], path: "M130 93L130 191L130 261 M130 97L144 166L150 235" },
    { head: [130, 59], path: "M130 93L130 191L130 261 M130 97L144 166L203 130" },
  ],
  alternating_side_lunge: [
    {
      head: [150, 42],
      path: "M115 78H185L174 157H126L115 78 M126 157L83 221L40 284 M174 157L217 221L260 284",
    },
    {
      head: [99, 73],
      path: "M64 109H134L123 188H75L64 109 M75 188L42 227L40 284 M123 188L192 236L260 284",
    },
  ],
} as const;

export function SetupExample({ id, arm }: { id: ExerciseId; arm: Side }) {
  if (id === "bodyweight_squat")
    return <img src="/squat.webp" alt="Side view of a bodyweight squat for camera positioning" />;
  const exercise = id === "bicep_curl" ? curlExercise(arm) : exercises[id];
  return (
    <svg viewBox="0 0 640 400" role="img" className="motion-example">
      <title>
        {exercise.name} setup example. {exercise.description}
      </title>
      <path d="M320 100V318M46 340H594" stroke="currentColor" opacity=".16" strokeDasharray="5 6" />
      {diagrams[id].map(({ head, path }, i) => (
        <g key={path} transform={`translate(${i * 320 + 10},46)`} fill={i ? "#c1fa40" : "#e6e8ee"}>
          <circle cx={head[0]} cy={head[1]} r={21} />
          <path
            d={path}
            stroke={i ? "#c1fa40" : "#e6e8ee"}
            strokeWidth="13"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x="150" y="329" textAnchor="middle">
            {i ? exercise.phases.peak : exercise.phases.start}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function MovementStrip({ choose }: { choose: (id: ExerciseId) => void }) {
  return (
    <div className="movement-strip">
      {Object.values(exercises).map(({ id, name, view }) => {
        const pose =
          id === "bodyweight_squat"
            ? { head: [179, 49], path: "M153 84L94 167L196 188L170 279H220 M153 84L215 105L277 97" }
            : diagrams[id][1];
        return (
          <button key={id} type="button" onClick={() => choose(id)} aria-label={`Set up ${name}`}>
            <svg aria-hidden="true" viewBox="0 0 300 305">
              <circle cx={pose.head[0]} cy={pose.head[1]} r={25} fill="currentColor" />
              <path
                d={pose.path}
                fill="none"
                stroke="currentColor"
                strokeWidth={18}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              {name}
              <small>{view}</small>
            </span>
            <ArrowUpRight size={18} />
          </button>
        );
      })}
    </div>
  );
}
