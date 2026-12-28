import type { Move } from "./planner/journal";

// Side and front silhouettes for the local exercise catalogue.
const poses: Record<Move, [number, number, string]> = {
  squat: [44, 12, "M41 22 27 43 51 46 45 66H56 M41 22 55 31 69 30"],
  heel: [38, 10, "M38 21V43L36 61 45 67 M38 23 50 34 61 28 M61 21V67"],
  step: [42, 10, "M42 21V42 M42 24 29 35 21 33 M42 24 54 35 63 33 M42 42 22 66H15 M42 42 49 66H55"],
  march: [39, 10, "M39 21V43L35 66H43 M39 43H59V58 M39 23 51 33 60 22 M39 23 27 34 30 46"],
  press: [50, 12, "M46 22 34 43 21 65H30 M46 22 54 34 65 22 M66 9V67"],
  roll: [
    40,
    13,
    "M29 24 40 21 51 24 M29 25 32 45 M51 25 48 45 M40 22V44 M40 44 34 66 M40 44 46 66 M56 11Q68 17 59 26 M57 20 59 26 66 25",
  ],
  curl: [34, 10, "M34 21V44L33 66H42 M34 22 36 40 50 26 M45 21 55 31 M42 24 48 18 M52 34 58 28"],
  squeeze: [40, 10, "M40 21V44 M40 44 32 65 M40 44 48 65 M13 14V31L40 22 67 31V14"],
  reach: [32, 10, "M32 21V44L30 66H39 M33 24H66 M33 28 49 32 66 32"],
  hammer: [
    40,
    10,
    "M40 21V44 M40 44 32 65 M40 44 48 65 M40 22 24 39 16 23 M40 22 56 39 64 23 M12 23H20 M60 23H68",
  ],
  hinge: [56, 19, "M47 25 24 41 34 51 30 66H40 M47 25 48 50"],
};
export function MovementArt({ move }: { move: Move }) {
  const [x, y, d] = poses[move];
  return (
    <svg className="motion-art" aria-hidden="true" viewBox="0 0 80 80">
      <g fill="none" stroke="currentColor">
        <path d="M5 71H75M9 8V16M5 12H13" opacity=".36" />
        <path d={d} strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle fill="currentColor" cx={x} cy={y} r="6" />
    </svg>
  );
}
export function GoalRing({ done, target }: { done: number; target: number }) {
  const percent = Math.min(100, (100 * done) / target);
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className="goal-ring">
      <circle
        cx="50"
        cy="50"
        r="49"
        fill="none"
        stroke="currentColor"
        opacity=".53"
        pathLength="100"
        strokeDasharray=".23 1.77"
      />
      <g transform="rotate(130 50 50)" strokeWidth="8" fill="none">
        <circle cx="50" cy="50" r="43" stroke="#373d36" pathLength="100" strokeDasharray="78 22" />
        <circle
          cx="50"
          cy="50"
          r="43"
          stroke="currentColor"
          pathLength="100"
          strokeLinecap={done ? "round" : "butt"}
          strokeDasharray={`${percent * 0.78} 100`}
        />
      </g>
      <text x="50" y="57" textAnchor="middle" fontWeight="700" fontSize="22" fill="currentColor">
        {Math.round(percent)}%
      </text>
    </svg>
  );
}
