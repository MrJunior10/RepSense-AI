import { ClipboardCheck, Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Connection, Mode } from "../api";
import sample from "./cowork/fictional.json";
import instructions from "./cowork/SKILL.md?raw";
import { type Entry, type Plan, PlanError, plainCue, post } from "./journal";
import "./review.css";

export function sessionPair(slot: number): [0 | 2, 1 | 3] {
  return slot === 2 ? [2, 1] : slot === 1 ? [2, 3] : [0, 1];
}
export function reviewPayload(plan: Plan, days: number[]) {
  const { level, goal, equipment, minutes } = plan.prefs;
  return {
    level,
    goal,
    equipment,
    minutes,
    days: plan.prefs.days,
    sessions: days.map((weekday, slot) => ({
      weekday,
      moves: sessionPair(slot).map((i) => {
        const row = plan.sheet?.[i];
        return {
          exercise: plan.moves[i],
          sets: row?.sets ?? (minutes === 10 ? 1 : minutes === 20 && level === "regular" ? 3 : 2),
          reps: row?.reps ?? (level === "regular" ? 8 : 6),
          rest: row?.rest ?? null,
          sheetCue: row ? Boolean(row.note.trim()) : null,
        };
      }),
    })),
  };
}
type Report = { strengths: string[]; issues: string[]; suggestions: string[]; mode: Mode };
function validReport(r: Report, mode: Mode) {
  return (
    r?.mode === mode &&
    Object.keys(r).sort().join() === "issues,mode,strengths,suggestions" &&
    [r.strengths, r.issues, r.suggestions].every(
      (a, i) =>
        Array.isArray(a) &&
        a.length <= (i === 0 ? 2 : i === 1 ? 7 : 8) &&
        a.every((v) => plainCue(v) && v.trim()) &&
        new Set(a).size === a.length,
    ) &&
    r.suggestions.length > 0
  );
}
export function Review({
  plan,
  days,
  mode,
  enabled = false,
  disabled,
}: {
  enabled?: boolean;
  plan: Plan;
  days: number[];
  mode: Connection;
  disabled: boolean;
}) {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function review() {
    if ((mode !== "mock" && !(mode === "live" && enabled)) || controller.current || disabled)
      return;
    const token = new AbortController();
    controller.current = token;
    setBusy(true);
    fail("");
    try {
      const result = await post(
        "/api/plan/review",
        { mode, ...reviewPayload(plan, days) },
        token.signal,
      );
      if (!validReport(result, mode)) throw Error();
      if (!token.signal.aborted) setReport(result);
    } catch (e) {
      if (!token.signal.aborted)
        fail(
          e instanceof PlanError && !e.message.includes("English plan")
            ? e.message
            : "Review unavailable. Check access and usage. Your plan is unchanged.",
        );
    } finally {
      if (controller.current === token) {
        controller.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <details className="panel job-panel week-review">
      <summary>
        <ClipboardCheck size={18} /> Independent plan review
      </summary>
      <p>
        {mode === "mock"
          ? "Mock · Local rules only. No Gemma request."
          : mode === "live" && !enabled
            ? "Gemma review is disabled in this backend."
            : mode === "live"
              ? "Gemma 4 31B · One paid Token Factory review. Sends plan preferences, days, exercises, sets, reps, rest and cue presence. No note text or log history."
              : "Connect the backend to review."}
      </p>
      <p>
        Weekly template only. Temporary changes are excluded. This review cannot certify safety or
        change your plan.
      </p>
      {report ? (
        <div role="status">
          <strong>{mode === "mock" ? "Sample review" : "Gemma + local checks"}</strong>
          {(
            [
              ["Strengths", report.strengths],
              ["Things to check", report.issues],
              ["Suggested adjustments", report.suggestions],
            ] as const
          ).map(([title, items]) => (
            <div key={title}>
              <h3>{title}</h3>
              {items.length ? (
                <ul>
                  {items.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p>No items flagged in this category.</p>
              )}
            </div>
          ))}
          <button type="button" onClick={() => setReport(null)}>
            Dismiss review
          </button>
        </div>
      ) : (
        <>
          <button
            className="coach-link"
            type="button"
            disabled={busy || disabled || !(mode === "mock" || (mode === "live" && enabled))}
            onClick={review}
          >
            {busy ? "Reviewing…" : "Review plan"}
          </button>
          {busy && (
            <button
              type="button"
              onClick={() => {
                controller.current?.abort();
                controller.current = null;
                setBusy(false);
                fail("Stopped locally. A submitted request may still incur charges.");
              }}
            >
              Cancel review
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </details>
  );
}

function save(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function WeeklyExport({ log, planned }: { log: Entry[]; planned: number }) {
  const [note, edit] = useState("");
  const [time, shareTime] = useState(true);
  const [target, shareTarget] = useState(true);
  const [message, notify] = useState("");
  const summary = JSON.stringify(
    {
      schema: "repsense.week.v1",
      fictional: false,
      ...(target && { currentPlannedSessions: planned }),
      loggedSessions: log.length,
      ...(time && { loggedMinutes: log.reduce((n, e) => n + e.minutes, 0) }),
      ...(note.trim() && { reflection: note.trim() }),
    },
    null,
    2,
  );
  function reset() {
    edit("");
    shareTime(true);
    shareTarget(true);
    notify("");
  }
  return (
    <details className="panel job-panel week-review">
      <summary>
        <Download size={18} /> Weekly review for Cowork
      </summary>
      <p>
        This week · private draft. The target is your current template. Earlier logs may reflect
        another plan. Correct the log in Activity before exporting.
      </p>
      <label>
        <input type="checkbox" checked={target} onChange={(e) => shareTarget(e.target.checked)} />{" "}
        Include current target
      </label>
      <label>
        <input type="checkbox" checked={time} onChange={(e) => shareTime(e.target.checked)} />{" "}
        Include logged minutes
      </label>
      <label>
        Optional reflection
        <input
          value={note}
          maxLength={300}
          onChange={(e) => edit(e.target.value)}
          placeholder="In your own words"
        />
      </label>
      <p>
        Journal entries are excluded. Cowork is disconnected. Download only what you want to share.
      </p>
      <div className="tool-preview">
        <strong>{log.length} sessions logged</strong>
        {target && <p>Weekly target · {planned} sessions</p>}
        {time && <p>{log.reduce((n, e) => n + e.minutes, 0)} minutes logged</p>}
        {note.trim() && <p dir="auto">{note.trim()}</p>}
      </div>
      <details>
        <summary>Inspect exact export</summary>
        <pre dir="auto">{summary}</pre>
      </details>
      <button
        className="coach-link"
        type="button"
        onClick={() => {
          save("repsense-week.txt", summary);
          notify("Download requested. Keep the file private.");
        }}
      >
        Download summary
      </button>
      <button type="button" onClick={reset}>
        Clear draft
      </button>
      <p role="status">{message}</p>
      <h3>Manual Cowork handoff</h3>
      <p>
        Nothing is uploaded. If authorized, open a private Cowork chat. Paste the review
        instructions and the summary you approved. Start with the fictional example. Check retention
        and cost before sharing.
      </p>
      <button type="button" onClick={() => save("weekly-review.md", instructions)}>
        Review instructions
      </button>
      <button
        type="button"
        onClick={() => save("fictional-week.txt", JSON.stringify(sample, null, 2))}
      >
        Fictional example
      </button>
    </details>
  );
}
