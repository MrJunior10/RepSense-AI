import { useEffect, useState } from "react";
import { apiFetch, hosted, limitMessage } from "../access";
import type { Language, Mode } from "../api";
import library from "./library.json";

export type Move = keyof typeof library;
export const names = Object.fromEntries(
  Object.entries(library).map(([id, m]) => [id, m.name]),
) as Record<Move, string>;
export function eligible(m: Move, p: Prefs) {
  return (
    (library[m].equipment === "none" || p.equipment === "dumbbells") &&
    (library[m].level === "beginner" || p.level === "regular")
  );
}
export type Daily = {
  override?: { slot: number; plan: Plan; original: Plan };
  date: string;
  kind: "rest" | "easier" | "upper" | "time";
  minutes?: 10 | 15 | 20;
};
export const goals = {
  habit: "Build a routine",
  strength: "Build strength",
  mobility: "Move more easily",
};
export const levels = { beginner: "Beginner", regular: "Regular" };
export const gear = { none: "No equipment", dumbbells: "Light dumbbells" };
export type Prefs = {
  goal: keyof typeof goals;
  level: keyof typeof levels;
  equipment: keyof typeof gear;
  minutes: 10 | 15 | 20;
  days: 2 | 3;
};
type Selection = [Move, Move, Move, Move];
export type Prescription = {
  day: string;
  exercise: string;
  sets: number | null;
  reps: number | null;
  rest: number | null;
  minutes: number | null;
  equipment: string;
  note: string;
};
export const daysOfWeek = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export type Plan = {
  prefs: Prefs;
  moves: Selection;
  source: Mode | "local";
  sheet?: Prescription[];
};
export function plainCue(v: unknown): v is string {
  return typeof v === "string" && v.length <= 160 && !/[<>\p{Cc}\p{Cf}]/u.test(v);
}
export function sheetPlan(rows: Prescription[], prefs: Prefs): Plan | null {
  if (
    !Array.isArray(rows) ||
    rows.length !== 4 ||
    !rows.every(
      (r) =>
        shape(r, "day equipment exercise minutes note reps rest sets") &&
        plainCue(r.note) &&
        daysOfWeek.includes(r.day),
    )
  )
    return null;
  const moves = rows.map((r) => r.exercise);
  if (!validMoves(moves, 4)) return null;
  const a = daysOfWeek.indexOf(rows[0]?.day ?? ""),
    b = daysOfWeek.indexOf(rows[2]?.day ?? "");
  if (b - a < 2 || b - a > 5) return null;
  const minutes = rows[0]?.minutes;
  if (minutes !== 10 && minutes !== 15 && minutes !== 20) return null;
  const between = (n: number | null, min: number, max: number) =>
    n !== null && Number.isInteger(n) && n >= min && n <= max;
  if (
    !rows.every((r, i) => {
      const m = moves[i];
      return (
        m &&
        r.day === rows[i < 2 ? 0 : 2]?.day &&
        r.minutes === minutes &&
        eligible(m, prefs) &&
        library[m].equipment === r.equipment &&
        between(r.sets, 1, 3) &&
        between(r.reps, 1, 12) &&
        between(r.rest, 15, 180)
      );
    })
  )
    return null;
  return { moves, prefs: { ...prefs, days: 2, minutes }, sheet: rows, source: "local" };
}
export type Entry = { date: string; slot: number; minutes: number; moves: Move[] };
export type Journal = { plan: Plan; log: Entry[] };
export const key = "repsense.week.v1";

export function localPlan(prefs: Prefs): Plan {
  const { equipment, goal } = prefs;
  const lower: [Move, Move] =
    goal === "strength"
      ? ["squat", "heel"]
      : goal === "mobility"
        ? ["step", "heel"]
        : ["march", "step"];
  const other = equipment === "dumbbells" ? "curl" : "roll";
  const moves: Selection =
    goal === "strength"
      ? [lower[0], "press", lower[1], other]
      : [lower[0], other, lower[1], "press"];
  return { prefs, moves, source: "local" };
}
export const initial: Journal = {
  plan: localPlan({ goal: "habit", level: "beginner", equipment: "none", minutes: 10, days: 3 }),
  log: [],
};
export function day(date = new Date(), offset = 0) {
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12);
  return [
    local.getFullYear(),
    String(local.getMonth() + 1).padStart(2, "0"),
    String(local.getDate()).padStart(2, "0"),
  ].join("-");
}
export function monday(date = new Date(), weeks = 0) {
  return day(date, weeks * 7 - ((date.getDay() + 6) % 7));
}
function validMoves(value: unknown, size: 4): value is Selection;
function validMoves(value: unknown, size: 2): value is [Move, Move];
function validMoves(value: unknown, size: number): value is Move[] {
  return (
    Array.isArray(value) &&
    value.length === size &&
    new Set(value).size === size &&
    value.every(
      (m, i) =>
        typeof m === "string" &&
        Object.hasOwn(names, m) &&
        (size === 2 || (library[m as Move].region === "upper") === (i % 2 === 1)),
    )
  );
}
function shape(obj: unknown, fields: string) {
  return (
    !!obj &&
    typeof obj === "object" &&
    !Array.isArray(obj) &&
    Object.keys(obj).sort().join(" ") === fields
  );
}
function parse(raw: string): Journal {
  if (raw.length > 65000) throw Error();
  const j = JSON.parse(raw) as Journal;
  const { plan, log } = j;
  const p = plan.prefs;
  if (
    !shape(j, "log plan") ||
    !shape(plan, plan.sheet ? "moves prefs sheet source" : "moves prefs source") ||
    !["mock", "live", "local"].includes(plan.source) ||
    !shape(p, "days equipment goal level minutes") ||
    typeof p.goal !== "string" ||
    typeof p.level !== "string" ||
    typeof p.equipment !== "string" ||
    !Object.hasOwn(goals, p.goal) ||
    !Object.hasOwn(levels, p.level) ||
    !Object.hasOwn(gear, p.equipment) ||
    ![10, 15, 20].includes(p.minutes) ||
    ![2, 3].includes(p.days) ||
    !validMoves(plan.moves, 4) ||
    !plan.moves.every((m) => eligible(m, p)) ||
    (plan.sheet &&
      (plan.source !== "local" ||
        p.days !== 2 ||
        p.minutes !== plan.sheet[0]?.minutes ||
        sheetPlan(plan.sheet, p)?.moves.join() !== plan.moves.join())) ||
    !Array.isArray(log) ||
    log.length > 365 ||
    !log.every(
      (e, i) =>
        shape(e, "date minutes moves slot") &&
        validMoves(e.moves, 2) &&
        [0, 1, 2].includes(e.slot) &&
        Number.isInteger(e.minutes) &&
        e.minutes > 0 &&
        e.minutes <= 180 &&
        typeof e.date === "string" &&
        e.date <= day() &&
        /^\d{4}-\d\d-\d\d$/.test(e.date) &&
        e.date === day(new Date(`${e.date}T12:00`)) &&
        (!i || e.date < (log[i - 1]?.date ?? "")),
    )
  )
    throw Error();
  return j;
}
function load() {
  try {
    if (hosted) return { data: initial, saved: false, warning: "" };
    const raw = localStorage.getItem(key);
    if (raw !== null) return { data: parse(raw), saved: true, warning: "" };
    return { data: initial, saved: false, warning: "" };
  } catch {
    return {
      data: initial,
      saved: false,
      warning: "Saved data could not be read. Use this tab or clear local data.",
    };
  }
}
export function useJournal() {
  const [state, set] = useState(load);
  const [daily, setDaily] = useState<Daily | null>(null);
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === null) set((current) => (current.saved ? load() : current));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function update(data: Journal, saved = state.saved) {
    if (hosted) saved = false;
    if (saved) {
      try {
        localStorage.setItem(key, JSON.stringify(data));
      } catch {
        set({
          data,
          saved: false,
          warning: "Save failed. Changes are in this tab only. A previous browser copy may remain.",
        });
        return;
      }
    }
    set({ data, saved, warning: saved ? "" : state.warning });
  }
  function erase(all: boolean) {
    if (all) setDaily(null);
    const data = all ? initial : state.data;
    try {
      if (!hosted) localStorage.removeItem(key);
      set({ data, saved: false, warning: "" });
    } catch {
      set({
        data,
        saved: false,
        warning: "Could not erase the browser copy. Clear site data in browser settings.",
      });
    }
  }
  const [language, setLanguage] = useState<Language>("hi");
  const [translation, setTranslation] = useState<string[] | null>(null);
  const [chosen, choose] = useState<number | null>(null);
  const [minutes, setMinutes] = useState("");
  const plan = state.data.plan;
  const adjustment = daily?.override;
  const validDaily =
    adjustment &&
    (adjustment.original !== plan ||
      state.data.log.some((e) => e.slot === adjustment.slot && e.date >= monday(new Date())))
      ? null
      : daily;
  useEffect(() => {
    if (plan) {
      setTranslation(null);
      choose(null);
      setMinutes("");
    }
  }, [plan]);
  return {
    ...state,
    update,
    erase,
    daily: validDaily,
    setDaily,
    language,
    setLanguage,
    translation,
    setTranslation,
    chosen,
    choose,
    minutes,
    setMinutes,
  };
}

export class PlanError extends Error {}
export async function requestPlan(
  mode: Mode,
  prefs: Prefs,
  signal: AbortSignal,
  activity?: {
    lastMoves: Move[];
    lastMinutes: number;
    nextSlot: number;
    completedThisWeek: number;
  },
) {
  const data = await post("/api/plan", { ...prefs, mode, activity }, signal);
  if (
    !shape(data, "mode moves") ||
    data?.mode !== mode ||
    !validMoves(data.moves, 4) ||
    !data.moves.every((m: Move) => eligible(m, prefs))
  )
    throw new PlanError("Invalid selection. Your plan is unchanged.");
  return { prefs, moves: data.moves, source: mode };
}
export async function translate(
  mode: Mode,
  moves: Move[],
  language: Language,
  signal: AbortSignal,
): Promise<string[]> {
  const data = await post("/api/plan/translate", { mode, moves, language }, signal);
  if (
    data?.mode !== mode ||
    data.language !== language ||
    !validMoves(data.moves, 4) ||
    moves.some((m, i) => m !== data.moves[i]) ||
    !Array.isArray(data.lines) ||
    data.lines.length !== 6 ||
    !data.lines.every(
      (s: unknown) =>
        typeof s === "string" && s.trim() && s.length <= 450 && !/[\p{N}\p{Cc}<>[\]]/u.test(s),
    )
  )
    throw new PlanError("Translation could not be verified. English is available.");
  return data.lines;
}
export async function post(path: string, body: object, signal: AbortSignal) {
  const r = await apiFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    redirect: "error",
    cache: "no-store",
  });
  const messages: Record<number, string> = {
    409: "Provider changed. Reload before continuing.",
    422: "Check preferences and language.",
    429: "Request limit reached. Check the service allowance before trying again.",
    502: "Could not verify the response. Your English plan is unchanged.",
    503: "Check backend access and available Sarvam credits.",
    504: "Request timed out. Check usage before trying again.",
  };
  if (!r.ok)
    throw new PlanError(
      limitMessage(r) ?? messages[r.status] ?? "Request failed. Check the backend.",
    );
  return await r.json();
}
