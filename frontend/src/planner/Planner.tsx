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
import { type Connection, type Language, languages } from "../api";
import { Academy, type Lesson, lessonFor } from "./Academy";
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
import { Review, reviewPayload, sessionPair, WeeklyExport } from "./Review";
import { SmartImport } from "./SmartImport";
import "./planner.css";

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
      minutes: entries.reduce((sum, e) => sum + e.minutes, 0),
    };
  });
  const max = Math.max(1, ...weeks.map((w) => w.minutes));
  return (
    <section className="panel week-progress">
      <h2>
        <TrendingUp />
        Activity
      </h2>
      <p className="week-muted">Minutes logged · last four weeks</p>
      {weeks.map((w, i) => (
        <div className="week-bar" key={w.start}>
          <span>{i === 3 ? "This week" : fmt(w.start)}</span>
          <progress aria-label={`Minutes for week of ${w.start}`} max={max} value={w.minutes} />
          <strong>{w.minutes}</strong>
        </div>
      ))}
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
  reviewEnabled = false,
  entries,
}: {
  reviewEnabled?: boolean;
  store: Store;
  connection: Connection;
  openJournal: () => void;
  entries: number;
}) {
  const {
    data: { plan, log },
    update,
  } = store;
  const { prefs, moves } = plan;
  const [draft, setDraft] = useState(prefs);
  const [lesson, selectLesson] = useState<Lesson>("heel");
  const academy = useRef<HTMLDetailsElement>(null);
  function openLesson(id: Lesson) {
    selectLesson(id);
    if (academy.current) {
      academy.current.open = true;
      academy.current.querySelector("summary")?.focus();
      academy.current.scrollIntoView?.({ block: "nearest" });
    }
  }
  const [today, setToday] = useState(() => day());
  const [language, setLanguage] = useState<Language>("hi");
  const [translation, setTranslation] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<"plan" | "translation" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [minutes, setMinutes] = useState("");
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
  const [chosen, choose] = useState<number | null>(null);
  const slot = chosen !== null && chosen < days.length ? chosen : Math.max(0, next);
  const done = week.find((e) => e.slot === slot);
  const daily = store.daily?.date === today ? store.daily : null;
  const duration = daily?.minutes ?? prefs.minutes;
  const pair: [0 | 1 | 2, 1 | 3] = daily?.kind === "upper" ? [1, 3] : sessionPair(slot);
  const connected = connection === "live" || connection === "mock";
  const live = connection === "live";
  const sets =
    daily?.kind === "upper" || daily?.kind === "easier" || duration === 10
      ? 1
      : duration === 20 && prefs.level === "regular"
        ? 3
        : 2;
  const reps = daily?.kind === "easier" ? 4 : prefs.level === "beginner" ? 6 : 8;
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
  }, [today]);
  useEffect(() => {
    setDraft(plan.prefs);
    setTranslation(null);
    choose(null);
    setMinutes("");
    setBusy(null);
    return () => controller.current?.abort();
  }, [plan]);
  function ask(value: string) {
    if (busy) return;
    setConfirm(value);
    dialog.current?.showModal();
  }
  function confirmed() {
    dialog.current?.close();
    if (confirm === "clear" || confirm === "forget") {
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
          <p className="eyebrow flex items-center gap-3">Personal training</p>
          <h1>
            My <span>week</span>
          </h1>
        </div>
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
              <button type="button" className="primary" onClick={() => apply(localPlan(draft))}>
                Apply locally <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="coach-link"
                disabled={!connected}
                onClick={() => send("plan")}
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
      <div className="week-grid">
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
              {goals[prefs.goal]} · {levels[prefs.level]} · {gear[prefs.equipment]} · {duration} min
              available
            </p>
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
          <details className="panel job-panel" ref={academy}>
            <summary>Exercise Academy · 3 audio lessons</summary>
            <Academy
              mode={connection}
              lesson={lesson}
              key={`${lesson}-${connection}`}
              onLesson={selectLesson}
            />
          </details>
          <PlanTools
            store={store}
            connection={connection}
            openLesson={openLesson}
            disabled={editing || !!busy}
          />
          {daily && (
            <div className="tool-preview">
              <div className="week-row">
                <b>
                  Today ·{" "}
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
                  {plan.sheet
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
              <ol>
                {pair.map((i) => {
                  const m = moves[i];
                  const row = daily ? undefined : plan.sheet?.[i];
                  return (
                    <li key={m}>
                      <div className="week-row">
                        <strong>{names[m]}</strong>
                        <b>
                          {row?.sets ?? sets} {(row?.sets ?? sets) === 1 ? "set" : "sets"} ×{" "}
                          {row?.reps ?? reps} reps
                        </b>
                      </div>
                      {cue(i + 1, catalog[m])}
                      {lessonFor(m) && (
                        <button type="button" className="lesson-link" onClick={() => openLesson(m)}>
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
          <Progress log={log} today={today} remove={ask} busy={!!busy} />
          <WeeklyExport key={start} log={week} planned={prefs.days} />
          <button className="coach-link journal-link" type="button" onClick={openJournal}>
            Fitness journal · {entries} saved <ArrowRight size={17} />
          </button>
          <Usage connection={connection} />
          <section className="panel week-data">
            <h2>
              <LockKeyhole />
              Your data
            </h2>
            <p className="week-muted">
              {store.saved
                ? "Saving on this browser. Anyone with access to it can read your plan and history."
                : "Tab only. Reloading clears unsaved changes."}{" "}
              Save preferences, the current plan and up to 365 manual sessions. Journal storage has
              separate controls. Translations and daily adjustments stay in memory.
            </p>
            {store.warning && (
              <p className="alert" role="alert">
                {store.warning}
              </p>
            )}
            <button
              className="coach-link"
              type="button"
              disabled={!!busy}
              onClick={() => (store.saved ? ask("forget") : update(store.data, true))}
            >
              {store.saved ? "Stop saving" : "Save on this browser"}
            </button>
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
      </div>
      <dialog ref={dialog} aria-labelledby="week-confirm">
        <div className="week-row">
          <h2 id="week-confirm">
            {confirm === "clear"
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
          {confirm === "clear"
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
      const response = await fetch("/api/features/usage", {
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
