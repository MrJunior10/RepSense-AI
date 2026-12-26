import {
  ArrowRight,
  ChevronDown,
  Globe2,
  MessageSquareText,
  RotateCcw,
  Timer,
  Trophy,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoachingError, type Connection, coachWorkout, type Language, languages } from "../api";
import { exercises } from "./exercises";
import type { Side, WorkoutSummary } from "./types";

export type TrainingProps = {
  connection: Connection;
  language: Language;
  reconnect: () => void;
  home: () => void;
};

export function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map((x) => String(x).padStart(2, "0")).join(":");
}

export function Summary({
  summary: s,
  arm,
  reset,
  home,
  connection,
  language: initial,
  reconnect,
  notice,
}: TrainingProps & { arm?: Side; summary: WorkoutSummary; reset: () => void; notice: string }) {
  const [language, setLanguage] = useState(initial);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const exercise = exercises[s.exercise];
  const observation = s.mean_knee_bend_deg ?? s.mean_elbow_bend_deg ?? s.mean_hip_shift_pct;
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const reached = s.reps === s.target;
  const connected = connection === "mock" || connection === "live";
  async function request() {
    if (!connected || busy) return;
    const task = new AbortController();
    pending.current = task;
    setBusy(true);
    setError("");
    try {
      const reply = await coachWorkout(s, language, connection, task.signal);
      if (!task.signal.aborted) setAnswer(reply);
    } catch (e) {
      if (task.signal.aborted) return;
      setError(
        e instanceof CoachingError
          ? e.message
          : "Couldn’t reach the coach. Check usage before trying again.",
      );
    } finally {
      if (!task.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="wrap training completed">
      <div className="section-title">
        <h1 ref={heading} tabIndex={-1}>
          Session <span>summary</span>
        </h1>
        <span className="mode">Camera off</span>
      </div>
      {notice && (
        <p className="alert" role="alert">
          {notice}
        </p>
      )}
      <div className="training-layout">
        <section className="panel results">
          <h2>
            <Trophy />
            {reached ? "Set complete" : "Session ended"}
          </h2>
          <p className="mt-2 text-muted">
            {exercise.name} · {s.exercise === "bicep_curl" && arm ? `${arm} arm · ` : ""}Take a
            comfortable rest.
          </p>
          <div className="stats">
            <div>
              <span>Reps / target</span>
              <strong>
                {s.reps} <small>/ {s.target}</small>
              </strong>
            </div>
            <div>
              <span>
                <Timer size={16} /> Active time
              </span>
              <strong>{clock(s.active_ms)}</strong>
            </div>
          </div>
          <progress aria-label="Target completion" value={s.reps} max={s.target} />
          <dl className="mt-5">
            <div>
              <dt>Tracking interruptions</dt>
              <dd>{s.interruptions}</dd>
            </div>
            {s.reps > 0 && s.mean_rep_ms !== null && (
              <>
                <div>
                  <dt>Mean rep time</dt>
                  <dd>{(s.mean_rep_ms / 1000).toFixed(2)} s</dd>
                </div>
                <div>
                  <dt>{exercise.summary.label}</dt>
                  <dd>
                    ~{observation}
                    {exercise.summary.unit}
                  </dd>
                </div>
              </>
            )}
          </dl>
          <p className="notice my-4">
            {s.reps
              ? exercise.summary.explanation
              : "No complete reps detected. Movement averages are unavailable."}
          </p>
          <div className="flex flex-wrap gap-4">
            <button type="button" className="primary" onClick={reset}>
              <RotateCcw size={18} />
              Restart
            </button>
            <button className="help" type="button" onClick={home}>
              Return home
            </button>
          </div>
        </section>
        <section className="panel session-coach" aria-busy={busy}>
          <h2>
            <MessageSquareText />
            Session coaching
          </h2>
          <p className="my-4 text-sm text-muted">
            Share only these workout metrics and your reply language.{" "}
            {connection === "live"
              ? "Sends to Sarvam 105B and uses credits."
              : connection === "mock"
                ? "Mock mode gives a sample tip without using credits."
                : "The coach must be connected first."}
          </p>
          {connection === "offline" && (
            <button type="button" className="help underline" onClick={reconnect}>
              Reconnect coach
            </button>
          )}
          <div className="flex flex-wrap gap-3">
            <label className="language">
              <Globe2 size={17} />
              <select
                aria-label="Session reply language"
                disabled={busy}
                value={language}
                onChange={(e) => {
                  setAnswer("");
                  setError("");
                  setLanguage(e.target.value as Language);
                }}
              >
                {Object.entries(languages).map(([code, label]) => (
                  <option key={code} value={code} lang={code}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            {!answer && (
              <button
                className="primary"
                type="button"
                disabled={busy || !connected}
                onClick={request}
              >
                {busy ? "Coaching…" : "Get session coaching"}
                <ArrowRight size={18} />
              </button>
            )}
          </div>
          {error && (
            <p role="alert" className="mt-4 text-orange-200">
              {error}
            </p>
          )}
          <div aria-live="polite">
            {answer && (
              <p className="answer" lang={language} dir="auto">
                {answer}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
