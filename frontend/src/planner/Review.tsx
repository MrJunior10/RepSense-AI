import { ClipboardCheck, Copy, Download, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch, weeklyBridge } from "../access";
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
export function WeeklyAccess({ summary }: { summary: string }) {
  const [status, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const [fictional, choose] = useState(true);
  const week = fictional ? sample : JSON.parse(summary);
  const payload = JSON.stringify(
    {
      schema: week.schema,
      fictional: week.fictional,
      currentPlannedSessions: week.currentPlannedSessions,
      loggedSessions: week.loggedSessions,
      loggedMinutes: week.loggedMinutes,
    },
    null,
    2,
  );
  async function grant(allow: boolean) {
    setBusy(true);
    try {
      const r = await apiFetch(
        "/api/week",
        allow
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json", "X-RepSense-Confirm": "yes" },
              body: payload,
              signal: AbortSignal.timeout(8000),
            }
          : { method: "DELETE", signal: AbortSignal.timeout(8000) },
      );
      if (r.status !== 204) throw Error();
      notify(
        allow
          ? "One read authorized for up to 60 seconds. Ask Cowork to use reviewed_week now. Delivery is unconfirmed."
          : "Unused access revoked.",
      );
    } catch {
      notify("Could not confirm access. Revoke or wait 60 seconds before trying again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <legend>Private connector access</legend>
      <p>
        Only use with your own verified connector. Anyone with its personal key can read this
        snapshot once. No reflections or journal text. Revoking cannot recall delivered data.
      </p>
      <label>
        <input type="checkbox" checked={fictional} onChange={(e) => choose(e.target.checked)} /> Use
        fictional example
      </label>
      <pre>{payload}</pre>
      <button type="button" onClick={() => grant(true)}>
        Allow Cowork to read these totals once
      </button>
      <button type="button" onClick={() => grant(false)}>
        Revoke unused access
      </button>
      <p role="status">{status}</p>
    </fieldset>
  );
}

const demoPrompt = `Use code to make one public HTTPS GET request to https://repsense-ai.onrender.com/api/cowork/demo without credentials, cookies, connectors, redirects or retries.
Show the execution and HTTP status. Continue only for HTTP 200 with schema "repsense.week.v1" and fictional set to true. If unavailable or invalid, stop and report the failure.
Label the result fictional. Report currentPlannedSessions, loggedSessions and loggedMinutes. Calculate the logged percentage of the target to one decimal place and suggest one practical scheduling improvement. Use only the returned data. Never invent missing values.`;

function CoworkDemo() {
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(demoPrompt);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }
  return (
    <section className="tool-preview cowork-demo" aria-label="Public fictional demo">
      <strong>Public demo · Fictional week</strong>
      <p>
        {sample.loggedSessions} of {sample.currentPlannedSessions} sessions logged ·{" "}
        {sample.loggedMinutes} minutes ·{" "}
        {((100 * sample.loggedSessions) / sample.currentPlannedSessions).toFixed(1)}% of target
      </p>
      <p>
        Ask Cowork to review this fixed example. Your private draft stays here. The authenticated
        connector is separate.
      </p>
      <div className="week-actions">
        <button type="button" onClick={copyPrompt}>
          <Copy size={16} aria-hidden="true" /> Copy demonstration prompt
        </button>
        <a
          className="secondary-action"
          href="https://indus.sarvam.ai/indus"
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLink size={16} aria-hidden="true" /> Open Sarvam Cowork
        </a>
      </div>
      <div role="status">
        {copy === "copied" && "Prompt copied. Paste it into a new Cowork task."}
        {copy === "manual" && "Clipboard unavailable. Select and copy the prompt below."}
      </div>
      {copy === "manual" && <pre>{demoPrompt}</pre>}
      <details>
        <summary>Setup instructions</summary>
        <ol>
          <li>Copy the prompt and open Sarvam Cowork in a new tab.</li>
          <li>
            Sign in with your own Sarvam account. No RepSense invitation or API key is needed.
          </li>
          <li>
            Start a new Cowork task, paste the prompt and run it. Check the returned totals above.
          </li>
        </ol>
        <p>
          If Cowork cannot fetch the sample, use Review instructions and Fictional example under
          Manual Cowork handoff below. This is a file review only.
        </p>
      </details>
    </section>
  );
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
      <CoworkDemo />
      <h3>Private weekly draft</h3>
      <p>
        The target is your current template. Earlier logs may reflect another plan. Correct the log
        in Activity before exporting.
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
      <p>Journal entries are excluded. Downloads stay on your device.</p>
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
      {weeklyBridge && <WeeklyAccess summary={summary} />}
      <h3>Manual Cowork handoff</h3>
      <p>
        For manual sharing, if authorized, open a private Cowork chat. Paste the review instructions
        and the summary you approved. Start with the fictional example. Check retention and cost
        before sharing.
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
