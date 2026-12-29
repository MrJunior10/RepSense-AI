import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MovementArt } from "../ActivityArt";
import type { Language, Mode } from "../api";
import catalog from "./catalog.json";
import {
  day,
  gear,
  goals,
  initial,
  levels,
  monday,
  names,
  type Plan,
  PlanError,
  type Prefs,
  post,
  requestPlan,
  type useJournal,
} from "./journal";
import { sessionPair } from "./Review";

type Hints = {
  action: "preview";
  goal: Prefs["goal"] | null;
  equipment: Prefs["equipment"] | null;
  minutes: Prefs["minutes"] | null;
  easier: boolean;
  language: "en" | "bn" | "hi" | null;
};
export function validateHints(v: unknown): Hints {
  const fail = () => {
    throw new PlanError("Unrecognized proposal. The planner is unchanged.");
  };
  if (
    !v ||
    typeof v !== "object" ||
    Object.keys(v).sort().join() !== "action,easier,equipment,goal,language,minutes"
  )
    return fail();
  const h = v as Hints;
  if (
    h.action !== "preview" ||
    typeof h.easier !== "boolean" ||
    ![10, 15, 20, null].includes(h.minutes) ||
    !["en", "bn", "hi", null].includes(h.language) ||
    !["none", "dumbbells", null].includes(h.equipment) ||
    !["strength", "habit", "mobility", null].includes(h.goal)
  )
    return fail();
  return h;
}
type Store = ReturnType<typeof useJournal>;
type Proposal = { action: "week" | "next"; plan: Plan; slot: number; gentle: boolean };
function explain(p: Proposal, lang: Language) {
  const { minutes, equipment } = p.plan.prefs;
  if (lang === "bn")
    return `আপনার জন্য ${minutes} মিনিটের পরিকল্পনা। ${equipment === "none" ? "ডাম্বেল লাগবে না।" : "হালকা ডাম্বেল ব্যবহার করা যেতে পারে।"} ${p.gentle ? "সহজ রাখতে প্রতিটি ব্যায়াম এক সেটে চারবার করুন।" : "নিচে ব্যায়ামগুলো দেখে নিন।"} ${p.action === "next" ? "সাপ্তাহিক পরিকল্পনা একই থাকবে।" : "অনুমোদন দিলে সাপ্তাহিক পরিকল্পনা বদলাবে।"}`;
  if (lang === "hi")
    return `आपके लिए ${minutes} मिनट की योजना। ${equipment === "none" ? "डम्बल की ज़रूरत नहीं है।" : "हल्के डम्बल इस्तेमाल कर सकते हैं।"} ${p.gentle ? "आसान रखने के लिए हर व्यायाम का एक सेट और चार दोहराव रखें।" : "नीचे व्यायाम देखें।"} ${p.action === "next" ? "साप्ताहिक योजना वही रहेगी।" : "आपकी मंज़ूरी के बाद साप्ताहिक योजना बदलेगी।"}`;
  return p.gentle
    ? "A lighter session with one set of four per movement. Your weekly plan stays intact."
    : p.action === "week"
      ? "Review the repeating schedule before replacing your week."
      : "Only the selected workout changes. Your weekly plan stays intact.";
}
export function ProposalDialog({
  store,
  mode,
  initialText,
  language,
  close,
  openPlan,
}: {
  store: Store;
  mode: Mode;
  initialText: string;
  language: Language;
  close: () => void;
  openPlan: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [base] = useState(store.data);
  const [date] = useState(() => day());
  const [text, edit] = useState(initialText);
  const [prefs, set] = useState<Prefs | null>(null);
  const [usePlan, allow] = useState(false);
  const [shareActivity, share] = useState(false);
  const [next, adapt] = useState(false);
  const [gentle, light] = useState(false);
  const [lang, choose] = useState<Language>(language);
  const [preview, show] = useState<Proposal | null>(null);
  const [busy, loading] = useState(false);
  const [error, say] = useState("");
  const weekStart = monday(new Date(`${date}T12:00`));
  const records = next ? base.log.filter((e) => e.date >= weekStart && e.date <= date) : [];
  const slot = next
    ? Array.from({ length: base.plan.prefs.days }, (_, i) => i).find(
        (i) => !records.some((e) => e.slot === i),
      )
    : 0;
  const last = next ? base.log[0] : undefined;
  const activity =
    mode === "live" && next && last && slot !== undefined
      ? {
          lastMoves: last.moves,
          lastMinutes: last.minutes,
          nextSlot: slot + 1,
          completedThisWeek: records.length,
        }
      : undefined;
  const stale = base !== store.data || date !== day();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      abort.current?.abort();
      dialog?.close();
    };
  }, []);
  function cancel() {
    abort.current?.abort();
    close();
  }
  async function review() {
    if (abort.current || stale || slot === undefined) return;
    const task = new AbortController();
    abort.current = task;
    loading(true);
    say("");
    try {
      if (!prefs) {
        const h = validateHints(
          await post("/api/plan/intent", { action: "propose", question: text.trim() }, task.signal),
        );
        if (task.signal.aborted) return;
        const defaults = usePlan || next ? base.plan.prefs : initial.plan.prefs;
        const duration = last && h.easier ? (last.minutes >= 20 ? 15 : 10) : defaults.minutes;
        set({
          ...defaults,
          goal: h.goal ?? defaults.goal,
          minutes: h.minutes ?? duration,
          equipment: h.equipment ?? defaults.equipment,
        });
        choose(h.language ?? language);
        light(h.easier);
      } else {
        const plan = await requestPlan(
          mode,
          prefs,
          task.signal,
          shareActivity ? activity : undefined,
        );
        if (!task.signal.aborted) show({ action: next ? "next" : "week", slot, plan, gentle });
      }
    } catch (e) {
      if (!task.signal.aborted)
        say(
          !prefs
            ? "Use one fitness goal with 10, 15 or 20 minutes. For pain, injury or medical concerns, stop and seek qualified guidance."
            : e instanceof PlanError
              ? e.message
              : "No proposal received. Check usage before trying again.",
        );
    } finally {
      if (!task.signal.aborted) {
        abort.current = null;
        loading(false);
        if (ref.current) ref.current.scrollTop = 0;
      }
    }
  }
  function apply() {
    if (!preview || busy || stale || day() !== date || slot !== preview.slot) return;
    const p = preview;
    store.setTranslation(null);
    store.setMinutes("");
    store.choose(null);
    if (lang !== "en" && (mode === "live" || lang === "hi")) store.setLanguage(lang);
    if (p.action === "week") {
      store.update({ plan: p.plan, log: base.log });
      store.setDaily(null);
    } else {
      store.setDaily({
        date,
        kind: p.gentle ? "easier" : "time",
        minutes: p.plan.prefs.minutes,
        override: { slot: p.slot, plan: p.plan, original: base.plan },
      });
      store.choose(p.slot);
    }
    close();
    openPlan();
  }
  const summary = last
    ? `Last log · ${last.date} · ${last.minutes} min`
    : "No workouts recorded. Using only your choices.";
  const label = lang === "bn" || lang === "hi" ? lang : "en";
  return (
    <dialog ref={ref} className="proposal" aria-labelledby="proposal-title" onCancel={cancel}>
      <div className="week-row">
        <span className="eyebrow">Adaptive fitness · {mode === "mock" ? "Sample" : "Live"}</span>
        <button type="button" aria-label="Close proposal" onClick={cancel}>
          <X size={20} />
        </button>
      </div>
      <h2 id="proposal-title" aria-live="polite">
        {preview ? "Your workout" : prefs ? "Check your choices" : "Plan with Coach"}
      </h2>
      {stale ? (
        <p role="alert">The day or planner changed. Close this preview and start again.</p>
      ) : preview ? (
        <div className="proposal-review">
          <p>
            {goals[preview.plan.prefs.goal]} · {preview.plan.prefs.minutes} min ·{" "}
            {gear[preview.plan.prefs.equipment]} · {levels[preview.plan.prefs.level]}
          </p>
          <p lang={label}>{explain(preview, label)}</p>
          {(next
            ? [preview.slot]
            : Array.from({ length: preview.plan.prefs.days }, (_, i) => i)
          ).map((i) => (
            <section key={i}>
              <h3>Workout 0{i + 1}</h3>
              {sessionPair(i).map((idx) => {
                const m = preview.plan.moves[idx];
                return (
                  <div className="proposal-move" key={m}>
                    <MovementArt move={m} />
                    <div>
                      <strong>{names[m]}</strong>
                      <p>{catalog[m]}</p>
                    </div>
                  </div>
                );
              })}
            </section>
          ))}
          <p className="notice">
            {mode === "mock" ? "Sample picks" : "Sarvam 105B picks"} · Local explanation.{" "}
            {next
              ? "Until logged, reload or week end. Weekly plan unchanged."
              : "Replaces the weekly plan and any imported sheet. Past logs stay."}{" "}
            Replaces any daily adjustment. {store.saved && !next ? "Saved on this browser." : ""}
          </p>
          {next && records.some((e) => e.date === date) && (
            <p>Today is logged. Keep this tab open for your next session this week.</p>
          )}
          <button className="primary" type="button" onClick={apply}>
            {next ? "Apply to next workout" : "Replace weekly plan"}
            <ArrowRight size={17} />
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void review();
          }}
        >
          <fieldset disabled={busy}>
            {!prefs ? (
              <>
                <label>
                  Goal or feedback
                  <textarea
                    autoComplete="off"
                    required
                    value={text}
                    maxLength={500}
                    placeholder="I want to build strength in 15 minutes with no equipment."
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                <div className="proposal-samples">
                  <button
                    type="button"
                    onClick={() => edit("I want a 15 minute strength workout with no equipment.")}
                  >
                    Build strength
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      edit(
                        "Yesterday’s workout was too difficult. I have only 15 minutes today, no equipment, and I want something easier. Explain it in Bengali.",
                      )
                    }
                  >
                    Easier · বাংলা
                  </button>
                </div>
                <label className="check-line">
                  <input type="checkbox" checked={next} onChange={(e) => adapt(e.target.checked)} />
                  Adjust my next workout using my preferences and log on this device
                </label>
                {next ? (
                  <p className="notice">
                    {summary}{" "}
                    {slot === undefined
                      ? "Weekly target reached. Create a new week instead."
                      : `Workout 0${slot + 1} is next.`}
                  </p>
                ) : (
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={usePlan}
                      onChange={(e) => allow(e.target.checked)}
                    />
                    Start from my current preferences
                  </label>
                )}
                <p className="notice">
                  RepSense checks this text on its server. No journal, workout log or provider
                  request. Leave out personal details.
                </p>
              </>
            ) : (
              <>
                <div className="proposal-fields">
                  {(["goal", "minutes", "equipment", "level", "days"] as const).map((k) => (
                    <label key={k}>
                      {
                        {
                          goal: "Goal",
                          minutes: "Minutes",
                          equipment: "Equipment",
                          level: "Experience",
                          days: "Days per week",
                        }[k]
                      }
                      <select
                        disabled={next && k === "days"}
                        value={prefs[k]}
                        onChange={(e) =>
                          set({
                            ...prefs,
                            [k]:
                              typeof prefs[k] === "number"
                                ? Number(e.target.value)
                                : e.target.value,
                          })
                        }
                      >
                        {Object.entries(
                          {
                            goal: goals,
                            minutes: { 10: 10, 15: 15, 20: 20 },
                            equipment: gear,
                            level: levels,
                            days: { 2: 2, 3: 3 },
                          }[k],
                        ).map(([v, name]) => (
                          <option key={v} value={v}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={gentle}
                    onChange={(e) => light(e.target.checked)}
                  />
                  Gentle session · one set of four
                </label>
                {gentle && !next && (
                  <p className="notice">
                    Gentle sets apply to one workout.{" "}
                    <button
                      className="text-lime"
                      type="button"
                      onClick={() => {
                        adapt(true);
                        set({ ...prefs, days: base.plan.prefs.days });
                      }}
                    >
                      Use my local log to choose the next slot →
                    </button>
                  </p>
                )}
                {activity && (
                  <label>
                    <input
                      type="checkbox"
                      checked={shareActivity}
                      onChange={(e) => share(e.target.checked)}
                    />
                    Share with 105B for this proposal only · last workout{" "}
                    {activity.lastMoves.map((m) => names[m]).join(" + ")} ({activity.lastMinutes}{" "}
                    min), {activity.completedThisWeek} logged this week, next slot{" "}
                    {activity.nextSlot}. No dates or notes.
                  </label>
                )}
                <p className="notice">
                  {next && (
                    <span>
                      {summary}{" "}
                      {slot === undefined
                        ? "Weekly target reached. Go back to plan a week."
                        : `Workout 0${slot + 1} is next.`}
                      <br />
                    </span>
                  )}
                  {mode === "live"
                    ? shareActivity && activity
                      ? "Sends the five choices and selected activity to Sarvam 105B. One paid request."
                      : "Sends only the five choices above to Sarvam 105B. One paid request."
                    : "Deterministic sample selections. No credits."}{" "}
                  {label === "en"
                    ? "English summary. Other cue languages are available separately in Planner."
                    : `Includes a local summary in ${label === "hi" ? "Hindi." : "Bengali."}`}
                </p>
              </>
            )}
            <button
              type="submit"
              className="primary"
              disabled={
                (!prefs && !text.trim()) || slot === undefined || !!(prefs && gentle && !next)
              }
            >
              {busy
                ? "Checking…"
                : prefs
                  ? mode === "live"
                    ? "Request paid proposal"
                    : "Preview sample workout"
                  : "Review preferences"}
              <ArrowRight size={17} />
            </button>
          </fieldset>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="week-row">
        {prefs && !busy && !stale && (
          <button
            type="button"
            onClick={() => {
              if (preview) show(null);
              else set(null);
              share(false);
              say("");
            }}
          >
            Back
          </button>
        )}
        <button type="button" onClick={cancel}>
          {preview ? "Reject proposal" : busy ? "Stop locally" : "Cancel"}
        </button>
      </div>
    </dialog>
  );
}
