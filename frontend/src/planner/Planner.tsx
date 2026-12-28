import {
  ArrowRight,
  CalendarDays,
  Check,
  ClipboardCheck,
  Globe2,
  LockKeyhole,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GoalRing, MovementArt } from "../ActivityArt";
import { apiFetch, hosted } from "../access";
import { type Connection, type Language, languages } from "../api";
import { type Lesson, lessonFor } from "./Academy";
import catalog from "./catalog.json";
import {
  day,
  daysOfWeek,
  gear,
  goals,
  initial,
  type Journal,
  levels,
  localPlan,
  monday,
  names,
  PlanError,
  type Prefs,
  requestPlan,
  translate,
  type useJournal,
} from "./journal";
import { PlanTools } from "./PlanTools";
import type { useNotes } from "./Reflections";
import { Review, reviewPayload, sessionPair, WeeklyExport } from "./Review";
import { SmartImport } from "./SmartImport";
import "./planner.css";
import { limitedMotion } from "../motion";
import { Counter } from "./Counter";

type Store = ReturnType<typeof useJournal>;
const fmt = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const providers = {
  local: "Local plan",
  mock: "Sample recommendations",
  live: "Sarvam 105B selections",
};

function Progress({
  log,
  remove,
  today,
  busy,
}: {
  busy: boolean;
  log: Journal["log"];
  remove: (date: string) => void;
  today: string;
}) {
  const now = new Date(`${today}T12:00`);
  const weeks = [-3, -2, -1, 0].map((i) => {
    const start = monday(now, i);
    const entries = log.filter((e) => e.date >= start && e.date < monday(now, i + 1));
    return {
      start,
      sessions: entries.length,
      minutes: entries.reduce((sum, e) => sum + e.minutes, 0),
    };
  });
  const max = Math.max(1, ...weeks.map((w) => w.minutes));
  const [highlight, select] = useState(3);
  const active = weeks[highlight] ?? weeks[3];
  const activeWeeks = weeks.filter((w) => w.sessions > 0).length;
  const prior = weeks[highlight - 1];
  const total = weeks.reduce((n, w) => n + w.minutes, 0);
  return (
    <section className="panel week-progress">
      <h2>
        <TrendingUp />
        Activity
      </h2>
      <p className="week-muted">Minutes logged · last four weeks</p>
      {!activeWeeks && (
        <p className="empty-note">
          Log your first workout in Workout Planner to start your four-week chart.
        </p>
      )}
      <div className="history-graph">
        <div className="graph-head">
          <span>{activeWeeks ? `Active in ${activeWeeks} of 4 weeks` : "Four weeks"}</span>
          <strong>
            <Counter value={total} /> <small>min</small>
          </strong>
        </div>
        <fieldset className="columns" aria-label="Select a week">
          {weeks.map((w, i) => (
            <button
              className="column"
              type="button"
              key={w.start}
              aria-pressed={highlight === i}
              onClick={() => select(i)}
              aria-label={`Week of ${fmt(w.start)}, ${w.minutes} minutes`}
            >
              <span>{i === 3 ? "This week" : fmt(w.start)}</span>
              <i>
                <span style={{ transform: `scaleY(${w.minutes / max})` }} />
              </i>
              <strong>{w.minutes}</strong>
            </button>
          ))}
        </fieldset>
      </div>
      {active && (
        <p className="readout" role="status">
          Week of {fmt(active.start)} · {active.sessions} logged{" "}
          {active.sessions === 1 ? "session" : "sessions"} · {active.minutes} min
          {prior && (active.minutes > 0 || prior.minutes > 0) && (
            <span className="comparison">
              {active.minutes === prior.minutes
                ? "Same logged time"
                : `${Math.abs(active.minutes - prior.minutes)} min ${active.minutes > prior.minutes ? "more" : "less"}`}{" "}
              than the previous week{highlight === 3 ? " · week in progress" : ""}
            </span>
          )}
        </p>
      )}
      <details className="week-history" open={log.length > 0}>
        <summary>Session history · {log.length}</summary>
        {log.length === 0 ? (
          <p className="week-muted">Your first manual session will appear here.</p>
        ) : (
          <ul>
            {log.map((e) => (
              <li key={e.date}>
                <div>
                  <b>
                    {fmt(e.date)} {e.date.slice(0, 4)} · {e.minutes} min
                  </b>
                  <p>{e.moves.map((m) => names[m]).join(" + ")}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Remove session ${e.date}`}
                  disabled={busy}
                  onClick={() => remove(e.date)}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

export function Planner({
  store,
  connection,
  openJournal,
  planWithCoach,
  trainCurl,
  view,
  notes,
  languagePreference,
  prefer,
  companionEnabled,
  openLesson,
  reviewEnabled = false,
  entries,
}: {
  view: "Workout Planner" | "Settings & Privacy" | "Progress & Insights";
  notes: ReturnType<typeof useNotes>;
  languagePreference: Language;
  prefer: (language: Language) => void;
  companionEnabled: boolean;
  openLesson: (id: Lesson) => void;
  reviewEnabled?: boolean;
  store: Store;
  connection: Connection;
  openJournal: () => void;
  planWithCoach?: () => void;
  trainCurl?: () => void;
  entries: number;
}) {
  const {
    data: { plan, log },
    update,
  } = store;
  const { prefs } = plan;
  const [draft, setDraft] = useState(prefs);
  const {
    language,
    setLanguage,
    translation,
    setTranslation,
    chosen,
    choose,
    minutes,
    setMinutes,
  } = store;
  const planning = view === "Workout Planner";
  const progress = view === "Progress & Insights";
  const [today, setToday] = useState(() => day());
  const [busy, setBusy] = useState<"plan" | "translation" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState("");
  const controller = useRef<AbortController | null>(null);
  const [editing, setEditing] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const now = new Date(`${today}T12:00`);
  const start = monday(now);
  const days = plan.sheet
    ? plan.sheet.filter((_, i) => i % 2 === 0).map((r) => daysOfWeek.indexOf(r.day))
    : prefs.days === 2
      ? [0, 3]
      : [0, 2, 4];
  const week = log.filter((e) => e.date >= start && e.date <= today);
  const next = days.findIndex((_, i) => !week.some((e) => e.slot === i));
  const slot = chosen !== null && chosen < days.length ? chosen : Math.max(0, next);
  const done = week.find((e) => e.slot === slot);
  const daily = store.daily?.override
    ? store.daily.date >= start && store.daily.override.slot === slot
      ? store.daily
      : null
    : store.daily?.date === today
      ? store.daily
      : null;
  const upcoming = store.daily?.override
    ? store.daily.date >= start && store.daily.override.slot === next
      ? store.daily
      : null
    : daily;
  const nextMoves = upcoming?.override?.plan.moves ?? plan.moves;
  const nextPair = upcoming?.kind === "upper" ? ([1, 3] as const) : sessionPair(Math.max(0, next));
  const activePlan = daily?.override?.plan ?? plan;
  const { moves } = activePlan;
  const sessionPrefs = activePlan.prefs;
  const previousMoves = useRef(moves);
  useEffect(() => {
    if (previousMoves.current !== moves) {
      previousMoves.current = moves;
      setTranslation(null);
      setBusy(null);
    }
    return () => controller.current?.abort();
  }, [setTranslation, moves]);
  const duration = daily?.minutes ?? prefs.minutes;
  const pair: [0 | 1 | 2, 1 | 3] = daily?.kind === "upper" ? [1, 3] : sessionPair(slot);
  const connected = connection === "live" || connection === "mock";
  const live = connection === "live";
  const sets =
    daily?.kind === "upper" || daily?.kind === "easier" || duration === 10
      ? 1
      : duration === 20 && sessionPrefs.level === "regular"
        ? 3
        : 2;
  const reps = daily?.kind === "easier" ? 4 : sessionPrefs.level === "beginner" ? 6 : 8;
  const todayDone = week.some((e) => e.date === today);
  const canLog = !done && !todayDone && week.length < prefs.days;
  useEffect(() => {
    const timer = setInterval(() => {
      const current = day();
      if (current === today) return;
      setToday(current);
      choose(null);
      setMinutes("");
      setNotice("");
    }, 30000);
    return () => clearInterval(timer);
  }, [today, choose, setMinutes]);
  useEffect(() => {
    setDraft(plan.prefs);
    setBusy(null);
    if (dialog.current?.open) {
      dialog.current.close();
      setConfirm("");
    }
    return () => controller.current?.abort();
  }, [plan]);
  function ask(value: string) {
    if (busy) return;
    setConfirm(value);
    dialog.current?.showModal();
  }
  function confirmed() {
    dialog.current?.close();
    if (confirm === "local") apply(localPlan(draft));
    else if (confirm === "recommend") void send("plan");
    else if (confirm === "notes" || confirm === "unsave") {
      const clear = confirm === "notes";
      if (notes.commit(clear ? [] : notes.notes, false, true) && clear) notes.edit("");
    } else if (confirm === "clear" || confirm === "forget") {
      store.erase(confirm === "clear");
      if (confirm === "clear") {
        setDraft(initial.plan.prefs);
        setEditing(false);
        choose(null);
        setLanguage("hi");
        setTranslation(null);
        setMinutes("");
        setError("");
      }
      setNotice(confirm === "clear" ? "Planner reset." : "Saving switched off.");
    } else {
      update({ plan, log: log.filter((e) => e.date !== confirm) });
      setNotice("Session removed.");
    }
    setConfirm("");
  }
  function apply(p: typeof plan) {
    store.setDaily(null);
    update({ plan: p, log });
    setEditing(false);
    setNotice("Weekly plan updated. Past sessions are unchanged.");
    setError("");
  }
  async function send(task: "plan" | "translation") {
    if (!connected || busy) return;
    const token = new AbortController();
    controller.current = token;
    setBusy(task);
    setError("");
    setNotice("");
    try {
      if (task === "plan") {
        const result = await requestPlan(connection, draft, token.signal);
        if (!token.signal.aborted) apply(result);
      } else {
        const lines = await translate(connection, moves, language, token.signal);
        if (!token.signal.aborted) setTranslation(lines);
      }
    } catch (e) {
      if (!token.signal.aborted)
        setError(
          e instanceof PlanError
            ? e.message
            : "Unable to reach the service. Check usage before retrying.",
        );
    } finally {
      if (!token.signal.aborted) setBusy(null);
    }
  }
  function field<K extends keyof Prefs>(label: string, k: K, options: Record<string, string>) {
    return (
      <label>
        {label}
        <select
          value={draft[k]}
          onChange={(e) =>
            setDraft({
              ...draft,
              [k]: typeof draft[k] === "number" ? Number(e.target.value) : e.target.value,
            })
          }
        >
          {Object.entries(options).map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function cue(index: number, text: string) {
    return (
      <div className="week-cue">
        <span>{text}</span>
        {translation && <p lang={language}>{translation[index]}</p>}
      </div>
    );
  }
  return (
    <div className="wrap week" aria-busy={!!busy}>
      <div className="week-title">
        <div>
          <p className="eyebrow flex items-center gap-3">
            {planning ? "Personal training" : progress ? "Manual activity" : "This device"}
          </p>
          <h1>
            {planning ? (
              <>
                Workout <span>Planner</span>
              </>
            ) : progress ? (
              <>
                Progress &amp; <span>Insights</span>
              </>
            ) : (
              <>
                Settings &amp; <span>Privacy</span>
              </>
            )}
          </h1>
        </div>
        {planning && (
          <button
            className="coach-link"
            type="button"
            disabled={!!busy}
            aria-expanded={editing}
            onClick={() => {
              setEditing(!editing);
              setDraft(prefs);
              setError("");
              setNotice("");
            }}
          >
            <SlidersHorizontal size={17} />
            {editing ? "Close preferences" : "Edit preferences"}
          </button>
        )}
      </div>
      {editing && (
        <section className="panel week-edit">
          <h2>Shape your week</h2>
          <fieldset disabled={!!busy}>
            <div className="week-fields">
              {field("Fitness goal", "goal", goals)}
              {field("Experience", "level", levels)}
              {field("Time available", "minutes", {
                10: "10 minutes",
                15: "15 minutes",
                20: "20 minutes",
              })}
              {field("Equipment", "equipment", gear)}
              {field("Workout days", "days", { 2: "Mon · Thu", 3: "Mon · Wed · Fri" })}
            </div>
            <div className="week-actions">
              <button type="button" className="primary" onClick={() => ask("local")}>
                Apply locally <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="coach-link"
                disabled={!connected}
                onClick={() => ask("recommend")}
              >
                <Sparkles size={17} />
                {busy === "plan"
                  ? "Choosing exercises…"
                  : live
                    ? "Recommend with 105B"
                    : "Use sample picks"}
              </button>
            </div>
          </fieldset>
          <p className="week-muted">
            {live
              ? "Recommend sends only these five choices to Sarvam 105B and uses credits."
              : connected
                ? "Mock mode uses a local sample. No credits used."
                : "Server unavailable. Apply locally to continue."}{" "}
            Either action replaces the weekly template. Logged sessions stay in history.
          </p>
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
      {notice && (
        <p className="week-notice" role="status">
          {notice}
        </p>
      )}
      <div
        className="week-grid"
        data-insights={progress ? (limitedMotion() ? "static" : "motion") : undefined}
      >
        {planning ? (
          <>
            <div className="week-stack">
              <section className="panel week-calendar">
                <div className="week-row">
                  <h2>
                    <CalendarDays />
                    {fmt(start)} – {fmt(day(new Date(`${start}T12:00`), 6))}
                  </h2>
                  <b>
                    {week.length} / {prefs.days} done
                  </b>
                </div>
                <p className="week-muted">
                  {goals[sessionPrefs.goal]} · {levels[sessionPrefs.level]} ·{" "}
                  {gear[sessionPrefs.equipment]} · {duration} min available
                </p>
                <progress
                  className="plan-fill"
                  aria-label="Weekly workout target"
                  value={week.length}
                  max={prefs.days}
                />
                <div className="week-days">
                  {weekdays.map((label, i) => {
                    const index = days.indexOf(i);
                    const complete = week.some((e) => e.slot === index);
                    return index < 0 ? (
                      <div key={label}>
                        <span>{label}</span>Rest
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-pressed={index === slot}
                        key={label}
                        onClick={() => {
                          choose(index);
                          setMinutes("");
                          setNotice("");
                        }}
                      >
                        <span>{label}</span>
                        {complete ? (
                          <>
                            <Check size={18} />
                            <span className="sr-only">Done</span>
                          </>
                        ) : (
                          `0${index + 1}`
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="week-muted">
                  Select a workout to review or log it today. The schedule repeats weekly.
                </p>
              </section>
              {daily && (
                <div className="tool-preview">
                  <div className="week-row">
                    <b>
                      {daily.override ? "Next workout" : "Today"} ·{" "}
                      {daily.kind === "time"
                        ? `${duration} minutes`
                        : daily.kind === "rest"
                          ? "Recovery day"
                          : daily.kind === "upper"
                            ? "Upper body"
                            : "Gentle session"}
                    </b>
                    <button type="button" onClick={() => store.setDaily(null)}>
                      Undo adjustment
                    </button>
                  </div>
                  <p className="week-muted">Tab only. Your weekly template stays the same.</p>
                </div>
              )}
              {daily?.kind !== "rest" && (
                <section className="panel week-session">
                  <div className="week-row">
                    <span className="week-kicker">
                      Workout 0{slot + 1} · {weekdays[days[slot] ?? 0]}
                    </span>
                    <small>
                      {daily?.override
                        ? "Coach · next workout"
                        : plan.sheet
                          ? daily
                            ? "Adjusted · sheet paused"
                            : "Reviewed sheet"
                          : providers[plan.source]}
                    </small>
                  </div>
                  <h2>
                    {names[moves[pair[0]]]} + {names[moves[pair[1]]]}
                  </h2>
                  <p className="week-muted">Warm-up · {duration === 10 ? 2 : 3} min</p>
                  {cue(0, catalog.intro)}
                  <details className="session-preview" open key={slot}>
                    <summary>Movement guide · {pair.length} exercises</summary>
                    <ol>
                      {pair.map((i) => {
                        const m = moves[i];
                        const row = daily ? undefined : plan.sheet?.[i];
                        return (
                          <li key={m}>
                            <MovementArt move={m} />
                            <div className="week-row">
                              <strong>{names[m]}</strong>
                              <b>
                                {row?.sets ?? sets} {(row?.sets ?? sets) === 1 ? "set" : "sets"} ×{" "}
                                {row?.reps ?? reps} reps
                              </b>
                            </div>
                            {cue(i + 1, catalog[m])}
                            {m === "curl" && trainCurl && (
                              <button type="button" className="lesson-link" onClick={trainCurl}>
                                Open single-arm curl setup
                              </button>
                            )}
                            {lessonFor(m) && (
                              <button
                                type="button"
                                className="lesson-link"
                                onClick={() => openLesson(m)}
                              >
                                Learn {names[m]} in Academy
                              </button>
                            )}
                            {row && (
                              <p className="week-muted">
                                Rest {row.rest}s{" "}
                                {row.note && (
                                  <>
                                    · Sheet cue — <bdi>{row.note}</bdi>
                                  </>
                                )}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                  <p className="week-muted">Cool-down · 2 min</p>
                  {cue(5, catalog.finish)}
                  <div className="week-translation">
                    <div className="week-actions">
                      <label>
                        <Globe2 size={16} />
                        <select
                          aria-label="Plan language"
                          disabled={!!busy || editing}
                          value={language}
                          onChange={(e) => {
                            setTranslation(null);
                            setError("");
                            setLanguage(e.target.value as Language);
                          }}
                        >
                          {Object.entries(languages)
                            .filter(([code]) => code !== "en" && (live || code === "hi"))
                            .map(([code, title]) => (
                              <option value={code} key={code} lang={code}>
                                {title}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        className="coach-link"
                        type="button"
                        disabled={!!busy || !connected || editing}
                        onClick={() => (translation ? setTranslation(null) : send("translation"))}
                      >
                        {translation
                          ? "Hide translation"
                          : busy === "translation"
                            ? "Translating…"
                            : "Translate plan"}
                      </button>
                    </div>
                    <p className="week-muted">
                      {editing
                        ? "Finish editing before translating."
                        : live
                          ? "Sarvam Translate · Sends six English cues for the week and the target language. Uses credits."
                          : connected
                            ? "Mock translation · Fixed Hindi sample only. No credits used."
                            : "Translation requires the local server."}{" "}
                      Names and targets stay in English.
                    </p>
                    {!editing && error && (
                      <p className="alert" role="alert">
                        {error}
                      </p>
                    )}
                  </div>
                  {done && planWithCoach && (
                    <button type="button" className="coach-link" onClick={planWithCoach}>
                      Plan from feedback →
                    </button>
                  )}
                  {canLog ? (
                    <form
                      className="week-actions"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (
                          !canLog ||
                          busy ||
                          editing ||
                          day() !== today ||
                          !Number.isInteger(+minutes) ||
                          +minutes < 1 ||
                          +minutes > 180
                        )
                          return;
                        const entry = {
                          date: today,
                          slot,
                          minutes: +minutes,
                          moves: pair.map((i) => moves[i]),
                        };
                        update({ plan, log: [entry, ...log].slice(0, 365) });
                        setMinutes("");
                        choose(slot);
                        if (daily?.override) store.setDaily(null);
                        setNotice("Session logged for today.");
                      }}
                    >
                      <label>
                        Actual minutes
                        <input
                          required
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max="180"
                          value={minutes}
                          placeholder="1–180"
                          onChange={(e) => setMinutes(e.target.value)}
                        />
                      </label>
                      <button type="submit" className="primary" disabled={!!busy || editing}>
                        <ClipboardCheck size={18} />
                        Log completed workout
                      </button>
                    </form>
                  ) : (
                    <p className="week-notice">
                      {done
                        ? `Slot logged on ${fmt(done.date)} · ${done.minutes} min · ${done.moves.map((m) => names[m]).join(" + ")}`
                        : todayDone
                          ? "Today’s workout is logged. One entry per day."
                          : "Weekly target reached."}
                    </p>
                  )}
                </section>
              )}
            </div>
            <div className="week-stack">
              <PlanTools
                store={store}
                connection={connection}
                openLesson={openLesson}
                disabled={editing || !!busy}
              />
              <Review
                enabled={reviewEnabled}
                key={JSON.stringify([connection, reviewPayload(plan, days)])}
                plan={plan}
                days={days}
                mode={connection}
                disabled={editing || !!busy}
              />
              <SmartImport
                key={connection}
                mode={connection}
                plan={plan}
                apply={apply}
                disabled={editing || !!busy}
                saved={store.saved}
              />
            </div>
          </>
        ) : progress ? (
          <>
            <div className="week-stack">
              <section className="panel weekly-target">
                <GoalRing done={week.length} target={prefs.days} />
                <h2>This week</h2>
                <p>
                  {week.length} / {prefs.days} done ·{" "}
                  <Counter value={week.reduce((n, e) => n + e.minutes, 0)} /> min logged
                </p>
              </section>
              <Progress log={log} today={today} remove={ask} busy={!!busy} />
            </div>
            <div className="week-stack">
              {planWithCoach && (
                <section className="insight-next">
                  <span>{next < 0 ? "Weekly goal met" : `Up next · Workout 0${next + 1}`}</span>
                  <p>
                    {next < 0
                      ? "Review your sessions before planning another week."
                      : upcoming?.kind === "rest"
                        ? "Rest today. Review your schedule when ready."
                        : nextPair.map((i) => names[nextMoves[i]]).join(" + ")}
                  </p>
                  <button type="button" className="loop-link" onClick={planWithCoach}>
                    Plan my next workout <ArrowRight size={17} />
                  </button>
                </section>
              )}
              <WeeklyExport key={start} log={week} planned={prefs.days} />
              <button className="coach-link journal-link" type="button" onClick={openJournal}>
                Fitness journal · {entries} saved <ArrowRight size={17} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="week-stack">
              <section className="panel privacy">
                <h2>Preferences</h2>
                <label>
                  Preferred language for coaching and training
                  <select
                    value={languagePreference}
                    onChange={(e) => prefer(e.target.value as Language)}
                  >
                    {Object.entries(languages).map(([id, label]) => (
                      <option value={id} key={id} lang={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  Applies to new requests in this tab. Each voice and translation tool shows its own
                  supported languages.
                </p>
                <h2>Processing</h2>
                <p>
                  <strong className="privacy-type">On your device</strong> Camera frames and poses
                  stay on this device. Recognition depends on framing, lighting and the selected
                  exercise. Counts can miss movements.
                </p>
                <p>
                  <strong className="privacy-type">With consent</strong> Microphone access is
                  separate. In live mode Send clip shares up to six seconds with Sarvam. Consenting
                  to hands-free AI Coach automatically shares speech and recent context, plays
                  replies and resumes listening. Voice Companion streams audio only after consent
                  and Start conversation. Sarvam may retain conversations.
                </p>
                <p>
                  <strong className="privacy-type">On request</strong> Live questions, requested
                  summaries, plan preferences, searches, documents and dubbing go to Sarvam on
                  request and can cost credits. Journal text stays local.
                </p>
                <h2>Service status</h2>
                <p>Backend · {connection}</p>
                <p>
                  {connection === "mock"
                    ? "Local samples and companion rehearsal only."
                    : live
                      ? `Review ${reviewEnabled ? "enabled" : "off"} · Voice Companion ${companionEnabled ? "enabled" : "off"}. Provider access unverified.`
                      : "Waiting for server access."}{" "}
                  Cowork uses manual export.
                </p>
              </section>
              <Usage connection={connection} />
            </div>
            <div className="week-stack">
              <section className="panel week-data">
                <h2>Journal privacy</h2>
                <p className="week-muted">
                  {notes.saved
                    ? "Saved on this browser. Anyone using this profile can read saved reflections."
                    : "Tab only. Reloading removes these reflections."}
                </p>
                {!hosted && (
                  <button
                    type="button"
                    className="coach-link"
                    disabled={!!notes.error && !notes.saved}
                    onClick={() => (notes.saved ? ask("unsave") : notes.commit(notes.notes, true))}
                  >
                    {notes.saved ? "Stop saving journal" : "Save journal on this browser"}
                  </button>
                )}
                <button type="button" className="week-clear" onClick={() => ask("notes")}>
                  Clear journal
                </button>
                {notes.error && <p role="alert">{notes.error}</p>}
              </section>
              <section className="panel week-data">
                <h2>
                  <LockKeyhole />
                  Your data
                </h2>
                <p className="week-muted">
                  {store.saved
                    ? "Saving on this browser. Anyone with access to it can read your plan and history."
                    : "Tab only. Reloading clears unsaved changes."}{" "}
                  {hosted
                    ? "Browser saving is disabled on this site."
                    : "Save preferences, the current plan and up to 365 manual sessions. Journal storage has separate controls."}{" "}
                  Translations and daily adjustments stay in memory.
                </p>
                {store.warning && (
                  <p className="alert" role="alert">
                    {store.warning}
                  </p>
                )}
                {!hosted && (
                  <button
                    className="coach-link"
                    type="button"
                    disabled={!!busy}
                    onClick={() => (store.saved ? ask("forget") : update(store.data, true))}
                  >
                    {store.saved ? "Stop saving" : "Save on this browser"}
                  </button>
                )}
                <button
                  className="week-clear"
                  type="button"
                  disabled={!!busy}
                  onClick={() => ask("clear")}
                >
                  <Trash2 size={16} />
                  Clear planner data
                </button>
              </section>
            </div>
          </>
        )}{" "}
      </div>
      <dialog ref={dialog} aria-labelledby="week-confirm">
        <div className="week-row">
          <h2 id="week-confirm">
            {confirm === "notes"
              ? "Clear journal?"
              : confirm === "unsave"
                ? "Stop saving journal?"
                : confirm === "local" || confirm === "recommend"
                  ? "Replace weekly plan?"
                  : confirm === "clear"
                    ? "Clear planner data?"
                    : confirm === "forget"
                      ? "Stop saving?"
                      : "Remove session?"}
          </h2>
          <button
            className="close"
            type="button"
            aria-label="Close confirmation"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>
          {confirm === "notes"
            ? "Delete all reflections, draft and saved copy."
            : confirm === "unsave"
              ? "Remove the browser copy and keep notes in this tab."
              : confirm === "local" || confirm === "recommend"
                ? `${confirm === "recommend" ? (live ? "Send preferences to Sarvam 105B and spend credits." : "Use mock recommendations.") : "Use local selections."} Replace the current plan and any sheet or daily changes with ${draft.days} workouts per week, ${draft.minutes} minutes each. Logs stay unchanged.`
                : confirm === "clear"
                  ? "Remove preferences, plan and all manual sessions from this tab and browser."
                  : confirm === "forget"
                    ? "Remove the browser copy. Keep your data in this tab until reload."
                    : "Remove this manual entry from your history and progress."}
        </p>
        <div className="week-actions">
          <button className="primary" type="button" onClick={confirmed}>
            Confirm
          </button>
          <button type="button" className="coach-link" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </div>
  );
}

function Usage({ connection }: { connection: Connection }) {
  const [message, set] = useState("");
  const [checking, wait] = useState(false);
  async function inspect() {
    wait(true);
    try {
      const response = await apiFetch("/api/features/usage", {
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
        redirect: "error",
      });
      const data = await response.json();
      if (!response.ok || data.mode !== connection) throw Error();
      const format = (id: string) => {
        const item = data.features[id];
        if (
          !Number.isSafeInteger(item.attempts) ||
          item.attempts < 0 ||
          (connection === "live"
            ? !Number.isSafeInteger(item.ceiling) || item.ceiling < 1
            : item.ceiling !== null)
        )
          throw Error();
        return item.ceiling ? `${item.attempts}/${item.ceiling}` : String(item.attempts);
      };
      set(`Search ${format("search")} · Adapt ${format("adapt")} · Dictate ${format("dictate")}`);
    } catch {
      set("Usage unavailable. Check your local server.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="panel request-counts">
      <summary>Request counts</summary>
      <p className="week-muted">
        Local attempts since server start, including failures. Live limits are per process. Check
        actual billing in Sarvam.
      </p>
      <button className="underline" type="button" disabled={checking} onClick={inspect}>
        {checking ? "Checking…" : "Check counts"}
      </button>
      <p className="week-muted" role="status">
        {message}
      </p>
    </details>
  );
}
