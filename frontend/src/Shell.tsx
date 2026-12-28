import {
  Activity,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Dumbbell,
  GraduationCap,
  LayoutGrid,
  Menu,
  MessageSquareText,
  PanelLeft,
  Settings,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { GoalRing } from "./ActivityArt";
import { day, goals, monday, names, type useJournal } from "./planner/journal";
import type { useNotes } from "./planner/Reflections";
import { sessionPair } from "./planner/Review";

const groups = {
  Workspace: {
    Overview: LayoutGrid,
    "Workout Planner": CalendarDays,
    "Live Training": Activity,
    "Exercise Library": Dumbbell,
    "Exercise Academy": GraduationCap,
  },
  Intelligence: {
    "AI Coach": MessageSquareText,
    "Voice Companion": AudioLines,
    "Fitness Journal": BookOpen,
    "Progress & Insights": ChartNoAxesCombined,
  },
  System: { "Settings & Privacy": Settings },
};
type Pages<T> = T extends unknown ? keyof T : never;
export type Page = "Welcome" | Pages<(typeof groups)[keyof typeof groups]>;
const slug = (p: string) => `#${p.toLowerCase().replaceAll(" & ", " ").replaceAll(" ", "-")}`;
function current(home: Page) {
  if (!location.hash) return home;
  if (location.hash === "#welcome") return "Welcome";
  const pages = Object.values(groups).flatMap(Object.keys) as Page[];
  return pages.find((p) => slug(p) === location.hash) ?? "Overview";
}
export function useRoute(home: Page) {
  const [page, set] = useState(() => current(home));
  const leaveGuard = useRef<(() => boolean) | null>(null);
  function navigate(next: Page) {
    if (next === page || leaveGuard.current?.() === false) return;
    history.pushState(null, "", slug(next));
    set(next);
  }
  useEffect(() => {
    function sync() {
      const next = current(home);
      if (next !== page && leaveGuard.current?.() === false)
        history.replaceState(null, "", slug(page));
      else set(next);
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [page, home]);
  return { page, navigate, leaveGuard };
}

type Nav = { page: Page; navigate: (next: Page) => void };
export function Shell({
  page,
  navigate,
  children,
  tools,
}: Nav & { children: ReactNode; tools: ReactNode }) {
  const [compact, toggle] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const wide = window.matchMedia?.("(min-width: 1000px)");
    function dismiss() {
      if (wide?.matches) drawer.current?.close();
    }
    wide?.addEventListener("change", dismiss);
    return () => wide?.removeEventListener("change", dismiss);
  }, []);
  const links = (
    <nav aria-label="Main">
      {Object.entries(groups).map(([heading, items]) => (
        <div key={heading}>
          <p>{heading}</p>
          {Object.entries(items).map(([name, Icon]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              title={name}
              aria-current={name === page ? "page" : undefined}
              onClick={() => {
                if (drawer.current?.open) drawer.current.close();
                navigate(name as Page);
              }}
            >
              <Icon size={19} />
              <span>{name}</span>
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
  const brand = (
    <button
      type="button"
      aria-label="RepSense home"
      className="brand flex items-center"
      onClick={() => navigate("Welcome")}
    >
      <img src="/mark.svg" alt="" width="35" height="30" />
      <span>
        RepSense <em>AI</em>
      </span>
    </button>
  );
  return (
    <div className={compact ? "shell compact" : "shell"}>
      <aside className="rail">
        {brand}
        {links}
        <button
          className="fold"
          type="button"
          aria-expanded={!compact}
          aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => toggle(!compact)}
        >
          <PanelLeft size={18} />
          <span>Collapse sidebar</span>
        </button>
      </aside>
      <dialog className="drawer" ref={drawer} aria-label="Navigation">
        <div className="week-row">
          {brand}
          <button
            className="close"
            type="button"
            aria-label="Close menu"
            onClick={() => drawer.current?.close()}
          >
            <X />
          </button>
        </div>
        {links}
      </dialog>
      <header className="bar">
        <div className="wrap flex h-full items-center gap-3">
          <button
            type="button"
            className="menu"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            onClick={() => drawer.current?.showModal()}
          >
            <Menu />
          </button>
          <strong>{page}</strong>
          <span className="workspace-date">
            {new Date().toLocaleDateString("en-IN", {
              month: "short",
              day: "numeric",
              weekday: "short",
            })}
          </span>
          <div className="ml-auto flex items-center gap-4">{tools}</div>
        </div>
      </header>
      {children}
    </div>
  );
}
export function Snapshot({
  store,
  notes,
  navigate,
}: {
  store: ReturnType<typeof useJournal>;
  notes: ReturnType<typeof useNotes>;
  navigate: Nav["navigate"];
}) {
  const { plan, log } = store.data;
  const { prefs } = plan;
  const now = new Date();
  const start = monday(now);
  const today = day(now);
  const week = log.filter((e) => e.date >= start && e.date <= today);
  const next = Array.from({ length: prefs.days }, (_, i) => i).find(
    (i) => !week.some((e) => e.slot === i),
  );
  const daily = store.daily?.override
    ? store.daily.date >= start && store.daily.override.slot === next
      ? store.daily
      : null
    : store.daily?.date === today
      ? store.daily
      : null;
  const moves = daily?.override?.plan.moves ?? plan.moves;
  const pair: [0 | 1 | 2, 1 | 3] = daily?.kind === "upper" ? [1, 3] : sessionPair(next ?? 0);
  return (
    <div className="snapshot">
      <section className="panel">
        <div className="week-row">
          <h2>
            <Activity />
            This week
          </h2>
          <button
            className="jump"
            aria-label="View activity"
            type="button"
            onClick={() => navigate("Progress & Insights")}
          >
            <ArrowUpRight />
          </button>
        </div>
        <div className="stat">
          <GoalRing done={week.length} target={prefs.days} />
          <b>
            {week.length} / {prefs.days}
          </b>{" "}
          workouts <b>{week.reduce((a, e) => a + e.minutes, 0)}</b> min
        </div>
        <div className="dots">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => {
            const date = day(new Date(`${start}T12:00`), i);
            const entry = week.find((e) => e.date === date);
            return (
              <div
                key={label}
                aria-current={date === today ? "date" : undefined}
                className={entry ? "logged" : ""}
              >
                {label}
                <span>{entry ? `${entry.minutes} min` : "–"}</span>
              </div>
            );
          })}
        </div>
        <p>{week.length ? goals[prefs.goal] : "Log a workout in Planner to see activity."}</p>
      </section>
      <section className="panel">
        <div className="week-row">
          <h2>
            <CalendarDays />
            Up next
          </h2>
          <button
            className="jump"
            type="button"
            aria-label="Plan your week"
            onClick={() => navigate("Workout Planner")}
          >
            <ArrowUpRight />
          </button>
        </div>
        <h3>
          {week.length >= prefs.days || next === undefined
            ? "Weekly target reached"
            : daily?.kind === "rest"
              ? "Recovery day"
              : pair.map((i) => names[moves[i]]).join(" + ")}
        </h3>
        <p>
          {daily?.kind === "rest"
            ? "Today’s session is paused."
            : week.length >= prefs.days
              ? "Review your sessions in Progress."
              : `${daily?.minutes ?? prefs.minutes} min available · ${goals[daily?.override?.plan.prefs.goal ?? prefs.goal]}`}
        </p>
        <button type="button" className="text-lime" onClick={() => navigate("Workout Planner")}>
          Open planner →
        </button>
      </section>
      <section className="panel field-notes">
        <div className="week-row">
          <h2>
            <BookOpen />
            Reflections
          </h2>
          <button
            className="jump"
            type="button"
            aria-label="Open reflections"
            onClick={() => navigate("Fitness Journal")}
          >
            <ArrowUpRight />
          </button>
        </div>
        {notes.notes.length ? (
          notes.notes.slice(0, 2).map((n) => (
            <p key={n.id}>
              {n.date} ·{" "}
              <bdi>
                {n.text.slice(0, 48)}
                {n.text.length > 48 ? "…" : ""}
              </bdi>
            </p>
          ))
        ) : (
          <p className="empty-note">
            No reflections yet. Record what felt good and what you’d change.
          </p>
        )}
        <button type="button" className="text-lime" onClick={() => navigate("Fitness Journal")}>
          Write a reflection →
        </button>
      </section>
    </div>
  );
}
