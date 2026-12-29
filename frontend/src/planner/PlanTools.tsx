import { ArrowLeftRight, Check, ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MovementArt } from "../ActivityArt";
import type { Connection } from "../api";
import { Academy, AcademyAction, type Lesson, lessonFor } from "./Academy";
import catalog from "./catalog.json";
import { FocusMap } from "./FocusMap";
import {
  type Daily,
  day,
  eligible,
  type Move,
  names,
  type Plan,
  PlanError,
  post,
  type useJournal,
} from "./journal";
import library from "./library.json";

type Store = ReturnType<typeof useJournal>;
type Props = {
  store: Store;
  connection: Connection;
  browse?: boolean;
  disabled?: boolean;
  openLesson?: (lesson: Lesson) => void;
};
type Preview = { message: string; apply: () => void };
const intents = [
  "time",
  "rest",
  "upper",
  "easier",
  "simplify",
  "equipment",
  "replace",
  "safety",
  "other",
];
const prompts = [
  "Beginner exercises without equipment",
  "Alternatives to push-ups",
  "Upper body with dumbbells",
  "Short home workouts",
  "Lower-impact exercises",
];
const edits = [
  "I only have 15 minutes today",
  "I don't have dumbbells",
  "Make this workout easier",
  "Simplify the instructions",
  "More upper body",
  "Replace this exercise",
  "I need a recovery day",
];
const simpleCues: Record<Move, string> = {
  squat: "Bend knees slightly. Hips back. Stand up slowly.",
  heel: "Hold steady support. Slowly lift both heels. Lower them.",
  step: "Step sideways. Feet together. Switch sides.",
  march: "March gently in place. Lift one foot at a time.",
  press: "Palms on a sturdy wall. Bend elbows. Push back gently.",
  roll: "Relax arms. Roll both shoulders back slowly.",
  curl: "Elbows at sides. Curl light dumbbells. Lower slowly.",
  squeeze: "Stand tall. Gently squeeze shoulder blades together. Release slowly.",
  reach: "Reach both arms forward at a comfortable height. Bring them back.",
  hammer: "Palms in. Elbows at sides. Lift light dumbbells. Lower slowly.",
  hinge: "Knees soft. Hips back. Keep spine long. Stand up.",
};
const safety =
  "Stop exercising if you feel pain, dizziness or illness. Seek medical advice for concerning or persistent symptoms. No workout change suggested.";
function isMove(m: unknown): m is Move {
  return typeof m === "string" && Object.hasOwn(library, m);
}
function compatible(plan: Plan, target: Move | undefined, m: Move) {
  return (
    eligible(m, plan.prefs) &&
    (!target ||
      (plan.moves.includes(target) &&
        !plan.moves.includes(m) &&
        library[target].alternatives.includes(m) &&
        library[m].region === library[target].region))
  );
}
export function PlanTools(props: Props) {
  const [tool, open] = useState<"find" | "adapt" | null>(props.browse ? "find" : null);
  const { plan } = props.store.data;
  const [notice, notify] = useState("");
  return (
    <section className="panel plan-tools" aria-label="Workout tools">
      <div className="tool-options">
        {(["find", "adapt"] as const).map((k) =>
          (props.browse ? k === "adapt" : k === "find") ? null : (
            <button
              key={k}
              disabled={props.disabled}
              type="button"
              aria-expanded={tool === k}
              onClick={() => {
                notify("");
                open(tool === k ? null : k);
              }}
            >
              {k === "find" ? <Search size={18} /> : <SlidersHorizontal size={18} />}
              {k === "find" ? "Find exercises" : "Adapt workout"}
              <ChevronDown size={15} />
            </button>
          ),
        )}
      </div>
      {notice && (
        <p className="week-notice" role="status">
          {notice}
        </p>
      )}
      {tool && !props.disabled && (
        <Tool
          key={JSON.stringify([
            tool,
            plan,
            props.connection,
            props.store.daily,
            props.store.data.log.map((e) => e.date),
            props.store.saved,
          ])}
          confirmed={() => {
            open(null);
            notify("Change applied to Workout Planner.");
          }}
          {...props}
          find={tool === "find"}
        />
      )}
    </section>
  );
}
function Tool({
  openLesson,
  store,
  connection,
  find,
  confirmed,
}: Props & { find: boolean; confirmed: () => void }) {
  const { plan } = store.data;
  const { prefs, moves } = plan;
  const [query, set] = useState("");
  const [target, select] = useState<Move | undefined>(undefined);
  const [results, show] = useState<Move[] | null>(null);
  const [preview, review] = useState<Preview | null>(null);
  const [simple, simplify] = useState(false);
  const [status, say] = useState("");
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const live = connection === "live";
  const connected = live || connection === "mock";
  const [filters, filter] = useState({ equipment: "", level: "", muscles: "" });
  const all = Object.keys(library).filter(isMove);
  const visible = (
    results ?? (find ? all.filter((m) => !target || compatible(plan, target, m)) : [])
  ).filter(
    (m) =>
      (!filters.level || library[m].level === filters.level) &&
      (!filters.equipment || library[m].equipment === filters.equipment) &&
      (!filters.muscles || library[m].muscles === filters.muscles),
  );
  const proposed = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (preview) proposed.current?.focus();
  }, [preview]);
  function reset() {
    simplify(false);
    show(null);
    review(null);
    say("");
    fail("");
  }
  function change(next: Plan) {
    store.update({
      ...store.data,
      plan: { prefs: next.prefs, moves: next.moves, source: next.source },
    });
    store.setDaily(null);
  }
  function replacement(from: Move, next: Move) {
    if (!compatible(plan, from, next)) return;
    const updated: Plan["moves"] = [...moves];
    updated[moves.indexOf(from)] = next;
    review({
      message: `Replace ${names[from]} with ${names[next]} across Workout Planner? This clears today's temporary adjustments. Past logs stay unchanged.${plan.sheet ? " This restores default scheduling, sets and reps and removes sheet cues." : ""}`,
      apply: () => change({ ...plan, moves: updated, source: "local" }),
    });
  }
  function daily(kind: Daily["kind"], message: string, minutes?: Daily["minutes"]) {
    review({
      message: `${message} Today only, in this tab. Replaces any earlier change for today.${plan.sheet ? " Sheet instructions pause for today." : ""}`,
      apply: () => store.setDaily({ date: day(), kind, minutes }),
    });
  }
  function classify(r: {
    intent: string;
    probability: number | null;
    status: string;
    minutes: Daily["minutes"] | null;
  }) {
    if (
      !intents.includes(r.intent) ||
      !["safety", "uncertain", "review", "unsupported"].includes(r.status)
    )
      throw new PlanError("Unknown decision. Nothing changed.");
    if (r.status === "safety" || r.intent === "safety") return say(safety);
    if (
      live &&
      (typeof r.probability !== "number" ||
        !Number.isFinite(r.probability) ||
        r.probability < 0 ||
        r.probability > 1)
    )
      throw new PlanError("Invalid probability.");
    const score =
      live && r.probability !== null
        ? `Prism · ${(100 * r.probability).toFixed(1)}% top probability. `
        : "Mock rules · ";
    if (r.status !== "review" || r.intent === "other" || (live && (r.probability ?? 0) < 0.8))
      return say(
        `${score}No clear supported change. Ask for one adjustment, such as 10, 15 or 20 minutes.`,
      );
    say(`${score}Review the change before applying it.`);
    switch (r.intent) {
      case "simplify":
        simplify(true);
        say(`${score}Simpler wording selected. Your plan is unchanged.`);
        break;
      case "time": {
        const n = r.minutes;
        if (!n || ![10, 15, 20].includes(n) || Number(query.match(/\d+/)?.[0]) !== n)
          throw new PlanError("Specify 10, 15 or 20 minutes.");
        daily("time", `Set the available time to ${n} minutes and adjust the set count to fit.`, n);
        break;
      }
      case "easier":
        daily("easier", "Use one set of four gentle reps per movement.");
        break;
      case "rest":
        daily(
          "rest",
          "Take a recovery day. Pause today's workout logging without changing your weekly target.",
        );
        break;
      case "upper":
        daily("upper", "Use both upper-body movements for one set each instead of the mixed pair.");
        break;
      case "equipment": {
        const updated: Plan["moves"] = [...moves];
        for (const i of [1, 3] as const) {
          const m = updated[i];
          if (library[m].equipment === "none") continue;
          const free = library[m].alternatives.find(
            (id): id is Move =>
              isMove(id) &&
              compatible({ ...plan, moves: updated }, m, id) &&
              library[id].equipment === "none",
          );
          if (!free) throw new PlanError("Choose no equipment in preferences.");
          updated[i] = free;
        }
        if (prefs.equipment === "none") return say("Your plan already uses no equipment.");
        review({
          message: `Switch Workout Planner to no equipment and clear today's adjustments? Your weekly movements will be ${updated.map((m) => names[m]).join(", ")}.${plan.sheet ? " This restores default scheduling, sets and reps and removes sheet cues." : ""}`,
          apply: () =>
            change({
              ...plan,
              source: "local",
              prefs: { ...prefs, equipment: "none" },
              moves: updated,
            }),
        });
        break;
      }
      case "replace": {
        const from = target ?? moves[0];
        select(from);
        show(
          library[from].alternatives.filter(
            (m): m is Move => isMove(m) && compatible(plan, from, m),
          ),
        );
        break;
      }
    }
  }
  async function submit() {
    if (!connected || pending.current || !query.trim()) return;
    const task = new AbortController();
    pending.current = task;
    reset();
    wait(true);
    try {
      const body = { mode: connection, query: query.trim() };
      const r = await post(
        find ? "/api/exercises/search" : "/api/plan/adapt",
        find
          ? {
              ...body,
              moves,
              level: prefs.level,
              equipment: prefs.equipment,
              replace: target ?? null,
            }
          : body,
        task.signal,
      );
      if (task.signal.aborted) return;
      if (r?.mode !== connection) throw new PlanError("Provider changed. Reload to continue.");
      if (!find) {
        classify(r);
        return;
      }
      if (
        !Array.isArray(r.results) ||
        r.results.length > 5 ||
        new Set(r.results).size !== r.results.length ||
        !r.results.every((m: unknown) => isMove(m) && compatible(plan, target, m))
      )
        throw new PlanError("Invalid search results. Your plan is unchanged.");
      show(r.results);
    } catch (e) {
      if (!task.signal.aborted)
        fail(
          e instanceof PlanError ? e.message : "Service unavailable. Check usage before retrying.",
        );
    } finally {
      pending.current = null;
      if (!task.signal.aborted) wait(false);
    }
  }
  return (
    <div className={find ? "tool-body discovery" : "tool-body"}>
      {find && (
        <FocusMap
          value={filters.muscles}
          pick={(muscles) => {
            review(null);
            filter({ ...filters, muscles });
          }}
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy}>
          <label>
            {find ? "Exercise search" : "What would you like to change?"}
            <input
              type="text"
              maxLength={200}
              value={query}
              placeholder={
                find ? "Try a gentle upper-body alternative" : "I only have 15 minutes today"
              }
              onChange={(e) => {
                reset();
                set(e.target.value);
              }}
            />
          </label>
          <div className="tool-chips">
            {(find ? prompts : edits).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  reset();
                  set(q);
                }}
              >
                {q}
              </button>
            ))}
          </div>
          <div className="week-actions">
            <label>
              {find ? "Search scope" : "For swaps"}
              <select
                value={target ?? ""}
                onChange={(e) => {
                  reset();
                  select(isMove(e.target.value) ? e.target.value : undefined);
                }}
              >
                {find ? (
                  <option value="">All eligible search results</option>
                ) : (
                  <option value="">Replace {names[moves[0]]}</option>
                )}
                {moves.map((m, i) =>
                  !find && !i ? null : (
                    <option key={m} value={m}>
                      Replace {names[m]}
                    </option>
                  ),
                )}
              </select>
            </label>
            <button type="submit" className="primary" disabled={!connected || !query.trim()}>
              {busy ? "Working…" : find ? "Search library" : "Review change"}
            </button>
          </div>
        </fieldset>
        <p className="week-muted">
          {connected
            ? live
              ? find
                ? "Token Factory · Sends your query and, once per process, the public exercise library. Uses credits."
                : "Prism · Sends only your change request. Uses credits."
              : find
                ? "Mock search · Local keyword ranking."
                : "Mock adaptation · English rules only."
            : "Start the local backend to use this tool."}{" "}
          {find
            ? `Search and swaps limited to ${prefs.level} level and ${prefs.equipment === "none" ? "no equipment" : "light dumbbells"}.`
            : "Leave out health details. No automatic changes."}
        </p>
      </form>
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      <p role="status" className="week-muted">
        {results?.length === 0
          ? "No suitable alternatives. Try another scope or edit your equipment."
          : status}
      </p>
      {simple && (
        <section className="tool-preview">
          <h3>Short cues for your weekly movements</h3>
          <p>
            Written by RepSense. Follow your original sets, reps, timing and any extra instructions
            on your sheet.
          </p>
          <p>{catalog.intro}</p>
          {moves.map((m) => (
            <p key={m}>
              <strong>{names[m]}</strong> · {simpleCues[m]}
            </p>
          ))}
          <p>{catalog.finish}</p>
        </section>
      )}
      {find && (
        <>
          <h2>
            {results ? "Search results" : target ? "Compatible alternatives" : "Browse the catalog"}
          </h2>
          <div className="filters">
            {(["equipment", "muscles", "level"] as const).map((k) => (
              <label key={k}>
                {
                  {
                    equipment: "Equipment filter",
                    muscles: "Muscle group",
                    level: "Experience level",
                  }[k]
                }
                <select
                  value={filters[k]}
                  onChange={(e) => {
                    review(null);
                    filter({ ...filters, [k]: e.target.value });
                  }}
                >
                  <option value="">All</option>
                  {Array.from(new Set(all.map((id) => library[id][k])))
                    .sort()
                    .map((v) => (
                      <option value={v} key={v}>
                        {v === "none" ? "No equipment" : v.charAt(0).toUpperCase() + v.slice(1)}
                      </option>
                    ))}
                </select>
              </label>
            ))}
            <button
              type="button"
              className="help"
              onClick={() => {
                reset();
                set("");
                select(undefined);
                filter({ equipment: "", level: "", muscles: "" });
              }}
            >
              Reset library
            </button>
          </div>
          <p className="match-count" role="status">
            {visible.length
              ? `${visible.length} ${visible.length === 1 ? "movement" : "movements"} in view`
              : "No matches for these filters."}
          </p>
        </>
      )}
      <div key={filters.muscles} className={find ? "catalog" : undefined}>
        {visible.map((m) => (
          <article key={m} data-match={find && !!filters.muscles && eligible(m, prefs)}>
            {find && <MovementArt move={m} />}
            <strong>{names[m]}</strong>
            <p className="week-muted">
              {library[m].muscles} · {library[m].category} ·{" "}
              {library[m].equipment === "none" ? "No equipment" : "Dumbbells"}
            </p>
            <p>{catalog[m]}</p>
            <small>
              {library[m].level} ·{" "}
              {eligible(m, prefs) ? "Fits preferences" : "Outside plan preferences"}
            </small>
            {find && moves.includes(m) && (
              <button
                className="secondary-action"
                type="button"
                onClick={() => {
                  reset();
                  select(m);
                  filter({ equipment: "", level: "", muscles: "" });
                }}
              >
                <ArrowLeftRight size={15} aria-hidden="true" /> Alternatives for {names[m]}
              </button>
            )}
            {lessonFor(m) &&
              (openLesson ? (
                <AcademyAction lesson={m} open={openLesson} />
              ) : (
                <details>
                  <summary>Exercise Academy · {names[m]}</summary>
                  <Academy mode={connection} lesson={m} />
                </details>
              ))}
            <div className="tool-chips">
              {moves.includes(m) ? (
                <small>In Workout Planner</small>
              ) : (
                moves
                  .filter((from) => (!target || target === from) && compatible(plan, from, m))
                  .map((from) => (
                    <button key={from} type="button" onClick={() => replacement(from, m)}>
                      <ArrowLeftRight size={14} />
                      Replace {names[from]} with {names[m]}
                    </button>
                  ))
              )}
            </div>
          </article>
        ))}
      </div>
      {preview && (
        <fieldset
          tabIndex={-1}
          ref={proposed}
          className="tool-preview"
          aria-label="Proposed change"
        >
          <p>{preview.message}</p>
          <div className="week-actions">
            <button
              type="button"
              className="primary"
              onClick={() => {
                preview.apply();
                confirmed();
                reset();
              }}
            >
              <Check size={16} />
              Apply change
            </button>
            <button type="button" className="coach-link" onClick={reset}>
              Dismiss
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
