import { FileUp } from "lucide-react";
import { useRef, useState } from "react";
import type { Connection } from "../api";
import { daysOfWeek, names, type Plan, type Prescription, plainCue, sheetPlan } from "./journal";
import library from "./library.json";
import { useJob } from "./useJob";
import "./jobs.css";

const numbers = {
  sets: ["Sets", 1, 3],
  reps: ["Reps", 1, 12],
  rest: ["Rest (s)", 15, 180],
  minutes: ["Session (min)", 10, 20],
} as const;
type Line = { id: number; printed: string; uncertain: string[]; row: Prescription };
export function readRows(input: unknown): Line[] {
  if (!Array.isArray(input) || !input.length || input.length > 16) throw Error();
  return input.map((value, id) => {
    const { printed, uncertain, day, exercise, sets, reps, rest, minutes, equipment, note } = value;
    if (
      ![printed, day, exercise, equipment, note].every(plainCue) ||
      !Array.isArray(uncertain) ||
      uncertain.length > 8 ||
      !uncertain.every((k) =>
        ["day", "exercise", "equipment", "note", ...Object.keys(numbers)].includes(k),
      ) ||
      ![sets, reps, rest, minutes].every((v) => v === null || Number.isSafeInteger(v)) ||
      (day && !daysOfWeek.includes(day)) ||
      !["", "none", "dumbbells"].includes(equipment) ||
      (exercise && !Object.hasOwn(names, exercise))
    )
      throw Error();
    return {
      id,
      printed,
      uncertain,
      row: { day, exercise, sets, reps, rest, minutes, equipment, note },
    };
  });
}

export function SmartImport({
  plan,
  mode,
  disabled,
  apply,
  saved,
}: {
  plan: Plan;
  mode: Connection;
  disabled: boolean;
  apply: (p: Plan) => void;
  saved: boolean;
}) {
  const job = useJob(mode, "sheet");
  const [lines, setLines] = useState<Line[]>([]);
  const [file, select] = useState<File | null>(null);
  const [consent, agree] = useState<Connection | null>(null);
  const [review, confirm] = useState<Plan | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const next = sheetPlan(
    lines.map((l) => l.row),
    plan.prefs,
  );
  const valid =
    file &&
    file.size > 0 &&
    file.size <= 900000 &&
    ["application/pdf", "image/png"].includes(file.type);
  function reset() {
    job.cancel();
    setLines([]);
    confirm(null);
    agree(null);
    select(null);
    if (picker.current) picker.current.value = "";
  }
  function change(id: number, fields?: Partial<Prescription>) {
    confirm(null);
    setLines(
      lines.flatMap((l) =>
        l.id !== id ? [l] : fields ? [{ ...l, row: { ...l.row, ...fields } }] : [],
      ),
    );
  }
  return (
    <details className="panel job-panel">
      <summary>
        <FileUp size={18} /> Import workout sheet
      </summary>
      <p>
        One simple PDF page or flat PNG · 900 KB max · English schedule.{" "}
        <a href="/api/import/example" download>
          Download fictional sheet
        </a>
      </p>
      {!lines.length && (
        <fieldset disabled={disabled || job.busy}>
          <label>
            Workout document
            <input
              type="file"
              accept="application/pdf,image/png"
              ref={picker}
              onChange={(e) => {
                const f = e.target.files?.[0];
                job.cancel();
                select(f ?? null);
                agree(null);
              }}
            />
          </label>
          {file && (
            <p>
              <bdi>{file.name}</bdi> · {file.size.toLocaleString()} bytes · {file.type || "Unknown"}{" "}
              {!valid && "Choose a supported file."}
            </p>
          )}
          <p>
            {mode === "live"
              ? "Sarvam receives the entire document. Basic Extract costs about ₹1 per page. Retention guidance differs (45 days vs 8 days). Verify your account first. Never send personal records."
              : mode === "mock"
                ? "Mock · Sent to the local backend only. Every valid file returns the same fictional example. No credits used."
                : "Connect the backend to import."}
          </p>
          <label>
            <input
              type="checkbox"
              checked={consent === mode}
              onChange={(e) => agree(e.target.checked ? mode : null)}
              disabled={!valid}
            />{" "}
            I have permission to submit this sheet {mode === "live" ? "to Sarvam" : "locally"}.
          </label>
          <button
            className="coach-link"
            type="button"
            disabled={!valid || consent !== mode || !(mode === "live" || mode === "mock")}
            onClick={() => {
              if (file && consent === mode) {
                agree(null);
                void job.start(file, (data) => {
                  setLines(readRows(data));
                  select(null);
                });
              }
            }}
          >
            Extract workout
          </button>
        </fieldset>
      )}
      <p role="status">{job.status}</p>
      {lines.length > 0 && (
        <fieldset disabled={disabled}>
          <legend>Review every field</legend>
          <p>
            Keep four distinct exercises on two non-adjacent days in week order. Each day needs a
            lower then an upper movement. Match your level and equipment. Use the same 10, 15 or 20
            minutes throughout.
          </p>
          {lines.map(({ row, id, printed, uncertain }, i) => (
            <fieldset key={id} className="sheet-row">
              <legend>
                {i + 1} · {printed || "Unclear exercise"}
              </legend>
              {!row.exercise && <strong>Unsupported or missing exercise</strong>}
              {uncertain.length > 0 && <strong>Check original — {uncertain.join(", ")}</strong>}
              <div className="sheet-fields">
                <label>
                  Day
                  <select value={row.day} onChange={(e) => change(id, { day: e.target.value })}>
                    <option value="">Choose…</option>
                    {daysOfWeek.map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Exercise
                  <select
                    value={row.exercise}
                    onChange={(e) => change(id, { exercise: e.target.value })}
                  >
                    <option value="">Choose…</option>
                    {Object.entries(library).map(([key, m]) => (
                      <option value={key} key={key}>
                        {m.name} · {m.region} · {m.equipment}
                      </option>
                    ))}
                  </select>
                </label>
                {Object.entries(numbers).map(([key, [label, min, max]]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min={min}
                      max={max}
                      step={key === "minutes" ? 5 : 1}
                      value={row[key as keyof typeof numbers] ?? ""}
                      onChange={(e) =>
                        change(id, { [key]: e.target.value ? Number(e.target.value) : null })
                      }
                    />
                  </label>
                ))}
                <label>
                  Equipment
                  <select
                    value={row.equipment}
                    onChange={(e) => change(id, { equipment: e.target.value })}
                  >
                    <option value="">Choose…</option>
                    <option value="none">None</option>
                    <option value="dumbbells">Dumbbells</option>
                  </select>
                </label>
                <label>
                  Sheet cue (optional)
                  <input
                    maxLength={160}
                    value={row.note}
                    onChange={(e) => change(id, { note: e.target.value })}
                  />
                </label>
              </div>
              {i > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const reordered = lines.slice();
                    reordered.splice(i - 1, 0, ...reordered.splice(i, 1));
                    confirm(null);
                    setLines(reordered);
                  }}
                >
                  Move row {i + 1} up
                </button>
              )}
              {lines.length > 4 && (
                <button type="button" onClick={() => change(id)}>
                  Remove row {i + 1}
                </button>
              )}
            </fieldset>
          ))}
          {!next && (
            <p role="alert">
              Check order, equipment and values. Use 1–3 sets, 1–12 reps and 15–180 seconds rest.
              Incomplete plans cannot be applied.
            </p>
          )}
          <p>
            {saved
              ? "Edited rows including cues will be saved in this browser."
              : "Edited rows stay in this tab unless planner saving is enabled."}{" "}
            Logs stay unchanged. Temporary adjustments clear.
          </p>
          <label>
            <input
              type="checkbox"
              checked={review === plan}
              disabled={!next}
              onChange={(e) => confirm(e.target.checked ? plan : null)}
            />{" "}
            I verified the rows and want to replace my weekly plan.
          </label>
          <button
            type="button"
            className="coach-link"
            disabled={!next || review !== plan}
            onClick={() => {
              if (next && review === plan) {
                apply(next);
                reset();
              }
            }}
          >
            Replace weekly plan
          </button>
        </fieldset>
      )}
      {(file || lines.length > 0 || job.busy) && (
        <button type="button" onClick={reset}>
          {job.busy ? "Cancel locally" : "Discard import"}
        </button>
      )}
      <p>Leaving stops local updates. Sarvam processing and charges may continue.</p>
    </details>
  );
}
