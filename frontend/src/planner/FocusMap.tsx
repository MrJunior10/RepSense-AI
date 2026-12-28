import type { Move } from "./journal";
import library from "./library.json";

// Regions are an index into the catalog. The drawing is a schematic.
const zones = [
  ["Shoulders", "roll", "M65 55 Q45 53 44 81 Q58 80 68 63Z"],
  ["Chest", "press", "M69 63 Q80 61 98 68 L98 88 Q76 96 61 80Z"],
  ["Biceps", "curl", "M45 84 L58 82 Q59 102 38 118 L36 108Z"],
  ["Forearms", "hammer", "M34 114 L43 118 L23 158 L17 155Z"],
  ["Thighs", "squat", "M72 161 L92 170 L87 227 Q69 217 68 177Z"],
  ["Calves", "heel", "M76 239 L88 238 L84 282 L79 281 Q68 257 76 239Z"],
] as const satisfies ReadonlyArray<readonly [string, Move, string]>;

export function FocusMap({ value, pick }: { value: string; pick: (group: string) => void }) {
  return (
    <div className="focus-map">
      <div className="figure">
        <svg aria-hidden="true" viewBox="0 0 200 308">
          <g fill="none" stroke="#a7bb8a" opacity=".26">
            <circle cx="100" cy="143" r="95" strokeDasharray="2 6" />
            <path d="M0 144H200 M100 0V308 M26 296H174" />
          </g>
          <path fill="#9ca895" d="M86 23 Q85 6 100 5 Q115 6 114 23 L111 36 Q100 53 89 36Z" />
          {[false, true].map((mirror) => (
            <g key={String(mirror)} transform={mirror ? "translate(200 0) scale(-1 1)" : undefined}>
              <path
                fill="#596359"
                stroke="#a9b0a7"
                strokeWidth=".65"
                d="M100 48 L90 41 86 49 60 54 Q45 56 43 80 L35 106 Q25 119 15 157 L10 171 12 181 24 167 26 156 47 118 61 94 74 124 68 158 Q58 180 74 228 L73 240 Q66 253 77 282 L75 289 63 300 H87 L90 244 94 222 100 181Z"
              />
              <path
                fill="#303831"
                d="M62 89 L77 98 77 117Z M80 96 L98 92 98 111 82 110Z M82 114 H98 V129 L81 126Z M81 131 L98 134 V150 L78 142Z M71 146 L100 160 V178 L69 158Z"
              />
              {zones.map(([label, id, d]) => (
                <path
                  key={label}
                  d={d}
                  fill={value === library[id].muscles ? "#c5fc56" : "#99a694"}
                />
              ))}
            </g>
          ))}
        </svg>
      </div>
      <div className="zone-list">
        <strong>Focus area</strong>
        <p>{value || "All muscle groups"}</p>
        {zones.map(([label, id]) => {
          const group = library[id].muscles;
          return (
            <button
              type="button"
              key={id}
              aria-pressed={value === group}
              onClick={() => pick(value === group ? "" : group)}
            >
              {label}
              <span aria-hidden="true">↗</span>
            </button>
          );
        })}
        <button type="button" onClick={() => pick("")} aria-pressed={!value}>
          All areas
        </button>
      </div>
    </div>
  );
}
