import { BookOpen, Check, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { hosted } from "../access";
import { type Language, languages } from "../api";
import type { Config } from "../voice/api";
import { VoiceInput } from "../voice/Input";
import { day, names, type useJournal } from "./journal";

export const notesKey = "repsense.reflections.v1";
type Note = { id: string; date: string; text: string };
const valid = (text: unknown): text is string =>
  typeof text === "string" &&
  text.length <= 1200 &&
  /[\p{L}\p{N}]/u.test(text) &&
  !/[\p{Cc}]/u.test(text.replace(/[\r\n\t]/g, ""));
function load() {
  try {
    const raw = hosted ? null : localStorage.getItem(notesKey);
    if (raw === null) return { notes: [] as Note[], saved: false, error: "" };
    if (raw.length > 600000) throw Error();
    const notes = JSON.parse(raw);
    if (
      !Array.isArray(notes) ||
      notes.length > 100 ||
      !notes.every(
        (n) =>
          n &&
          Object.keys(n).sort().join() === "date,id,text" &&
          typeof n.id === "string" &&
          /^[0-9a-f-]{36}$/.test(n.id) &&
          typeof n.date === "string" &&
          /^\d{4}-\d\d-\d\d$/.test(n.date) &&
          n.date === day(new Date(`${n.date}T12:00`)) &&
          valid(n.text),
      )
    )
      throw Error();
    return { notes: notes as Note[], saved: true, error: "" };
  } catch {
    return {
      notes: [] as Note[],
      saved: false,
      error: "Could not open saved reflections. Clear journal to remove the browser copy.",
    };
  }
}
export function useNotes() {
  const [state, set] = useState(load);
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === notesKey || e.key === null) set((prev) => (prev.saved ? load() : prev));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function commit(notes: Note[], saved = state.saved, remove = false) {
    try {
      if (hosted) {
        saved = false;
        remove = false;
      }
      if (saved) localStorage.setItem(notesKey, JSON.stringify(notes));
      else if (remove) localStorage.removeItem(notesKey);
      set({ notes, saved, error: remove || saved ? "" : state.error });
      return true;
    } catch {
      set({
        ...state,
        error: "Change failed. Check storage permissions or clear the browser's site data.",
      });
      return false;
    }
  }
  const [draft, edit] = useState("");
  return { ...state, commit, draft, edit };
}
type Action = "save" | "clear" | "stop" | Note | null;
export function Reflections({
  store,
  notes,
  voice,
  message,
}: {
  store: ReturnType<typeof useJournal>;
  notes: ReturnType<typeof useNotes>;
  voice: Config | null;
  message: string;
}) {
  const { draft, edit } = notes;
  const [language, select] = useState<Language>("en");
  const [suggestion, suggest] = useState("");
  const [action, ask] = useState<Action>(null);
  const [notice, say] = useState("");
  const [revision, bump] = useState(0);
  const today = day();
  const session = store.data.log.find((n) => n.date === today);
  function reset() {
    edit("");
    suggest("");
    ask(null);
    bump((i) => i + 1);
  }
  function confirm() {
    if (!action) return;
    if (action === "save") {
      if (!valid(draft) || notes.notes.length >= 100) return;
      if (
        !notes.commit([
          { id: crypto.randomUUID(), text: draft.trim(), date: today },
          ...notes.notes,
        ])
      )
        return;
      reset();
      say("Reflection saved. Activity totals are unchanged.");
    } else if (action === "clear") {
      if (!notes.commit([], false, true)) return;
      reset();
      say("Journal cleared. Browser saving is off.");
    } else if (action === "stop") {
      if (!notes.commit(notes.notes, false, true)) return;
      say("Browser copy removed. This tab keeps your entries.");
    } else {
      if (!notes.commit(notes.notes.filter((n) => n !== action))) return;
      say("Entry removed.");
    }
    ask(null);
  }
  return (
    <div className="wrap week reflections">
      <div className="week-title">
        <div>
          <p className="eyebrow flex items-center gap-3">Training notes</p>
          <h1>
            Fitness <span>journal</span>
          </h1>
        </div>
      </div>
      <div className="week-grid">
        <div className="week-stack">
          <section className="panel writing">
            <div className="note-date">
              <time dateTime={today}>
                {new Date().toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </time>
              <span>{notes.saved ? "Saved on device" : "Private · This tab"}</span>
            </div>
            <h2>
              <BookOpen />
              Today's reflection
            </h2>
            <p className="week-muted">
              {session
                ? `Logged today · ${session.minutes} min · ${session.moves.map((m) => names[m]).join(" + ")}`
                : "No workout logged today. You can still write a reflection."}
            </p>
            <label>
              Workout notes
              <textarea
                dir="auto"
                rows={5}
                maxLength={1200}
                value={draft}
                placeholder="What felt different today? What would you repeat?"
                onChange={(e) => {
                  edit(e.target.value);
                  ask(null);
                  say("");
                }}
              />
            </label>
            <p className="ink-count">{draft.length} / 1200</p>
            <p className="week-muted">
              Typed notes stay local. Saving a note never records reps or minutes. Drafts stay in
              this tab until reload.
            </p>
            <div className="week-translation">
              <strong>
                {voice?.mode === "mock"
                  ? "Mock journal · English sample"
                  : "Voice journal · Dictate"}
              </strong>
              {voice ? (
                <>
                  {voice.mode === "live" && (
                    <label>
                      Spoken language
                      <select
                        value={language}
                        onChange={(e) => {
                          select(e.target.value as Language);
                          suggest("");
                          ask(null);
                        }}
                      >
                        {Object.entries(languages).map(([k, n]) => (
                          <option key={k} value={k}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <VoiceInput
                    key={`${language}-${revision}`}
                    journal
                    config={voice}
                    language={language}
                    onText={(text) => {
                      suggest(text);
                      ask(null);
                      say("");
                    }}
                  />
                </>
              ) : (
                <p className="week-muted">{message} You can type instead.</p>
              )}
              {suggestion && (
                <div className="tool-preview">
                  <strong>Review proposed text</strong>
                  <p dir="auto">{suggestion}</p>
                  <div className="week-actions">
                    <button
                      className="coach-link"
                      type="button"
                      disabled={draft.length + suggestion.length + (draft ? 1 : 0) > 1200}
                      onClick={() => {
                        edit(draft ? `${draft}\n${suggestion}` : suggestion);
                        suggest("");
                        ask(null);
                      }}
                    >
                      Add to draft
                    </button>
                    <button type="button" className="coach-link" onClick={() => suggest("")}>
                      Discard suggestion
                    </button>
                  </div>
                </div>
              )}
            </div>
            <button
              className="primary"
              type="button"
              disabled={!valid(draft) || notes.notes.length >= 100}
              onClick={() => {
                say("");
                ask("save");
              }}
            >
              Review entry
            </button>
            {notes.notes.length >= 100 && (
              <p className="week-muted">
                The journal holds 100 entries. Delete an entry to make room.
              </p>
            )}
            {action === "save" && (
              <div className="tool-preview">
                <p dir="auto">{draft}</p>
                <p>
                  Verify the wording and any numbers. Save{" "}
                  {notes.saved ? "on this browser" : "in this tab"}?
                </p>
                <div className="week-actions">
                  <button className="primary" type="button" onClick={confirm}>
                    <Check size={16} />
                    Confirm save
                  </button>
                  <button className="coach-link" type="button" onClick={() => ask(null)}>
                    Keep editing
                  </button>
                </div>
              </div>
            )}
          </section>
          <section className="panel week-history">
            <h2>Journal history · {notes.notes.length}</h2>
            {!notes.notes.length && (
              <p className="week-muted empty-note">
                Saved reflections will appear here, newest first.
              </p>
            )}
            {notes.notes.map((n, i) => (
              <article key={n.id}>
                <div className="week-row">
                  <strong>{n.date}</strong>
                  <button
                    type="button"
                    aria-label={`Delete reflection ${notes.notes.length - i}`}
                    onClick={() => {
                      say("");
                      ask(n);
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
                <p dir="auto">{n.text}</p>
                {action === n && (
                  <div className="week-actions">
                    <button className="coach-link" type="button" onClick={confirm}>
                      Confirm deletion
                    </button>
                    <button type="button" onClick={() => ask(null)}>
                      Cancel deletion
                    </button>
                  </div>
                )}
              </article>
            ))}
          </section>
        </div>
        <section className="panel week-data">
          <h2>Journal privacy</h2>
          <p className="week-muted">
            {notes.saved
              ? "Saved on this browser. Anyone using this profile can read your notes."
              : "Tab only. Reloading removes these reflections."}{" "}
            Journal storage is separate from Workout Planner. No audio is saved.
          </p>
          {!hosted && (
            <button
              className="coach-link"
              type="button"
              disabled={!!notes.error && !notes.saved}
              onClick={() => {
                ask(null);
                say("");
                if (notes.saved) ask("stop");
                else notes.commit(notes.notes, true);
              }}
            >
              {notes.saved ? "Stop saving journal" : "Save journal on this browser"}
            </button>
          )}
          <button
            type="button"
            className="week-clear"
            onClick={() => {
              say("");
              ask("clear");
            }}
          >
            <Trash2 size={16} />
            Clear journal
          </button>
          {(action === "clear" || action === "stop") && (
            <div className="tool-preview">
              <p>
                {action === "clear"
                  ? "Delete all reflections, the current draft and any browser copy?"
                  : "Remove the saved copy and keep notes in this tab?"}
              </p>
              <div className="week-actions">
                <button type="button" className="coach-link" onClick={confirm}>
                  Confirm removal
                </button>
                <button type="button" onClick={() => ask(null)}>
                  Cancel removal
                </button>
              </div>
            </div>
          )}
          {notes.error && (
            <p className="alert" role="alert">
              {notes.error}
            </p>
          )}
          <p className="week-notice" role="status">
            {notice}
          </p>
        </section>
      </div>
    </div>
  );
}
