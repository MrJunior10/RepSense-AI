import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  ChevronDown,
  CircleHelp,
  Dumbbell,
  Flame,
  Globe2,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  PencilLine,
  Plus,
  ShieldCheck,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  askCoach,
  CoachingError,
  type Connection,
  checkHealth,
  type Language,
  languages,
} from "./api";
import { useJournal } from "./planner/journal";
import { Planner } from "./planner/Planner";
import { PlanTools } from "./planner/PlanTools";
import { Reflections, useNotes } from "./planner/Reflections";
import "./planner/features.css";
import { MovementStrip } from "./training/ExercisePicker";
import { Training } from "./training/Training";
import type { ExerciseId } from "./training/types";
import { useVoiceConfig } from "./voice/api";
import { Companion } from "./voice/Companion";
import { VoiceInput } from "./voice/Input";
import { Listen } from "./voice/Voice";

const prompts = [
  { icon: Dumbbell, question: "How can I improve my squat form?" },
  { icon: Flame, question: "How should I warm up before a run?" },
  { icon: Wind, question: "How do I cool down after a workout?" },
];

const pages = ["Home", "My week", "Live Training", "Journal", "AI Coach"] as const;
type Page = (typeof pages)[number];
const statusLabels: Record<Connection, string> = {
  mock: "Mock mode",
  live: "Live · Sarvam 105B",
  offline: "Offline",
  checking: "Connecting",
};

function Header({
  connection,
  page,
  navigate,
}: {
  connection: Connection;
  page: Page;
  navigate: (page: Page) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <header>
      <div className="wrap flex h-full flex-wrap items-center justify-between">
        <div className="brand flex items-center">
          <img src="/mark.svg" alt="" width="39" height="32" />
          <span>
            RepSense <em>AI</em>
          </span>
        </div>
        <nav aria-label="Main">
          {pages.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={name === page ? "page" : undefined}
              onClick={() => navigate(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-4 sm:gap-6">
          <span role="status" className={`mode ${connection}`}>
            {statusLabels[connection]}
          </span>
          <span className="hidden h-5 w-px bg-white/15 sm:block" />
          <button
            className="help flex items-center gap-2"
            type="button"
            aria-label="How it works"
            onClick={() => dialog.current?.showModal()}
          >
            <CircleHelp size={19} />
            <span className="hidden sm:inline">How it works</span>
          </button>
        </div>
      </div>
      <dialog aria-labelledby="help-title" ref={dialog}>
        <div className="flex items-center justify-between">
          <h2 id="help-title">How it works</h2>
          <button
            type="button"
            aria-label="Close"
            className="close"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <p>
          In Live Training, choose a movement and follow its camera guide. Check framing at rest.
          Start the camera, press Start workout and hold the starting position until you see
          Counting reps. Video stays on this device. Switching exercises clears the set and turns
          off the camera. Counts can miss real movements. Use My week to log actual activity
          manually.
        </p>
        <p>
          Type a fitness question or choose a quick prompt. Select one of 11 reply languages, then
          press <strong>Get coaching</strong> or Ctrl + Enter.
        </p>
        <p>
          <strong>Mock mode</strong> uses local sample replies for squat form, warm-ups and
          cool-downs. Other questions may get a general tip. It uses no Sarvam credits.
        </p>
        <p>
          <strong>Live mode</strong> sends your question or requested session summary and reply
          language to Sarvam 105B and uses credits. Only the backend operator can enable it.
        </p>
        <p>
          Voice is optional. Coach and workout clips go to Saaras only after Send clip. Review your
          transcript before asking the coach. Bulbul reads selected cues or replies. Live requests
          use credits. Mock voice uses English samples and test tones. The separate Fitness
          companion streams live microphone audio to Sarvam after consent and Start conversation.
          End session stops it.
        </p>
        <p>
          My week works without a camera. Apply preferences locally, log a completed session and
          choose whether to save it in this browser. Live recommendations and translations are
          separate paid actions. Find exercises from My week or AI Coach. Review changes before
          applying them. Journal saves reflections separately and only Send clip sends journal audio
          to Dictate.
        </p>
        <p>
          Each question stands alone. RepSense saves no chat history. Leave out personal details and
          seek professional advice for pain or injuries.
        </p>
      </dialog>
    </header>
  );
}

function App() {
  const journal = useJournal();
  const notes = useNotes();
  const [page, navigate] = useState<Page>("Home");
  const [selection, select] = useState<ExerciseId>("bodyweight_squat");
  const main = useRef<HTMLElement>(null);
  function train(id: ExerciseId) {
    select(id);
    navigate("Live Training");
  }
  useEffect(() => {
    if (page !== "Home" || document.activeElement === document.body) {
      main.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [page]);
  const leaveGuard = useRef<(() => boolean) | null>(null);
  const [connection, setConnection] = useState<Connection>("checking");
  const [language, setLanguage] = useState<Language>("en");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const reply = useRef<HTMLHeadingElement>(null);
  const valid = /[\p{L}\p{N}]/u.test(question);
  const connected = connection === "mock" || connection === "live";
  const discovery = useVoiceConfig(
    connection,
    page === "AI Coach" || page === "Live Training" || page === "Journal",
  );
  const voice = discovery.config;
  const [talking, setTalking] = useState(false);
  const [features, setFeatures] = useState({ review: false, companion: false });

  useEffect(() => {
    if (connection !== "checking") return;
    const controller = new AbortController();
    checkHealth(controller.signal, setFeatures)
      .then((mode) => {
        if (!controller.signal.aborted) setConnection(mode);
      })
      .catch(() => {
        if (!controller.signal.aborted) setConnection("offline");
      });
    return () => controller.abort();
  }, [connection]);

  useEffect(() => {
    if (answer) reply.current?.focus();
  }, [answer]);

  function edit(text: string) {
    setQuestion(text);
    setAnswer("");
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connected || busy) return;
    if (!valid) {
      setError("Type a fitness question or choose a quick prompt.");
      editor.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      setAnswer(await askCoach(question.trim(), language, connection));
    } catch (exception) {
      setError(
        exception instanceof CoachingError
          ? exception.message
          : "Couldn’t reach the coach. Check your connection before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Header
        connection={connection}
        page={page}
        navigate={(next) => {
          if (next !== page && (leaveGuard.current?.() ?? true)) navigate(next);
        }}
      />
      <main className="route" key={page} tabIndex={-1} ref={main}>
        {page === "Journal" ? (
          <Reflections notes={notes} store={journal} voice={voice} message={discovery.message} />
        ) : page === "My week" ? (
          <Planner
            reviewEnabled={features.review}
            store={journal}
            connection={connection}
            openJournal={() => navigate("Journal")}
            entries={notes.notes.length}
          />
        ) : page === "Live Training" ? (
          <Training
            leaveGuard={leaveGuard}
            voice={voice}
            voiceNotice={discovery.message}
            recheckVoice={discovery.retry ? discovery.recheck : undefined}
            initialExercise={selection}
            connection={connection}
            language={language}
            reconnect={() => setConnection("checking")}
            home={() => navigate("Home")}
          />
        ) : page === "Home" ? (
          <>
            <div className="hero">
              <div className="wrap relative flex h-full flex-col justify-center">
                <p className="eyebrow flex items-center gap-3">Multilingual fitness coach</p>
                <h1>
                  Your body.
                  <br />
                  Your language.
                  <br />
                  <span>Your AI trainer.</span>
                </h1>
                <div className="home-actions">
                  <button
                    type="button"
                    className="primary"
                    onClick={() => train("bodyweight_squat")}
                  >
                    <Camera size={19} /> Start workout <ArrowRight size={18} />
                  </button>
                  <button type="button" className="coach-link" onClick={() => navigate("AI Coach")}>
                    <MessageSquareText size={18} /> Talk to AI coach
                  </button>
                </div>
              </div>
            </div>
            <section className="wrap home-moves" aria-labelledby="moves-heading">
              <div className="moves-header">
                <h2 id="moves-heading">Choose your movement</h2>
                <span>
                  <LockKeyhole size={15} /> Camera stays on this device
                </span>
              </div>
              <MovementStrip choose={train} />
              <p className="home-note">
                Prefer to train without a camera?{" "}
                <button
                  type="button"
                  className="text-lime underline"
                  onClick={() => navigate("My week")}
                >
                  Plan your week and log workouts
                </button>
              </p>
            </section>
          </>
        ) : (
          <div className="wrap coach-layout">
            <div className="section-title coach-intro">
              <div>
                <h1>
                  AI <span>Coach</span>
                </h1>
                <p>
                  Ask one fitness question at a time. Choose your reply language and review your
                  draft before sending.
                </p>
              </div>
            </div>
            <Companion
              enabled={features.companion}
              mode={connection}
              key={connection}
              onActive={setTalking}
            />
            <PlanTools connection={connection} store={journal} coach disabled={talking} />
            <div className="workspace grid items-start gap-5">
              <section className="panel coach" aria-labelledby="coach-title">
                {answer ? (
                  <div className="reply">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 id="coach-title" ref={reply} tabIndex={-1}>
                        <MessageSquareText />
                        Coach’s reply
                      </h2>
                      <span className="text-sm text-muted">
                        {connection === "mock" ? "Sample" : "Sarvam 105B"} ·{" "}
                        <span lang={language}>{languages[language]}</span>
                      </span>
                    </div>
                    <p className="asked" dir="auto">
                      {question.trim()}
                    </p>
                    <p className="answer" dir="auto" lang={language}>
                      {answer}
                    </p>
                    {voice && !talking && (
                      <Listen config={voice} language={language} text={answer} />
                    )}
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        className="help flex items-center gap-2"
                        onClick={() => edit(question)}
                      >
                        <PencilLine size={17} />
                        Edit question
                      </button>
                      <button type="button" className="primary" onClick={() => edit("")}>
                        New question <Plus size={19} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={submit} aria-busy={busy}>
                    <div className="form-heading flex items-center justify-between gap-2">
                      <h2 id="coach-title">
                        <MessageSquareText />
                        Ask your coach
                      </h2>
                      <label className="language">
                        <Globe2 size={17} />
                        <select
                          aria-label="Reply language"
                          value={language}
                          disabled={busy}
                          onChange={(e) => setLanguage(e.target.value as Language)}
                        >
                          {Object.entries(languages).map(([code, name]) => (
                            <option key={code} value={code} lang={code}>
                              {name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown size={15} />
                      </label>
                    </div>
                    <div className="editor">
                      <textarea
                        aria-label="Fitness question"
                        ref={editor}
                        dir="auto"
                        maxLength={500}
                        placeholder="Ask about exercise form, warm-ups, recovery..."
                        value={question}
                        readOnly={busy}
                        onChange={(e) => {
                          setQuestion(e.target.value);
                          setError("");
                        }}
                        onKeyDown={(e) => {
                          if (
                            e.key === "Enter" &&
                            (e.ctrlKey || e.metaKey) &&
                            !e.nativeEvent.isComposing
                          ) {
                            e.preventDefault();
                            e.currentTarget.form?.requestSubmit();
                          }
                        }}
                      />
                      <span className="counter">{question.length} / 500</span>
                    </div>
                    {!busy &&
                      !talking &&
                      (voice ? (
                        <div className="voice-editor">
                          <p className="font-semibold">
                            {voice.mode === "live" ? "Live voice · Saaras" : "Mock voice"} ·{" "}
                            {languages[language]}
                          </p>
                          <VoiceInput
                            key={language}
                            config={voice}
                            language={language}
                            onText={(text) => edit(text)}
                          />
                          <p className="notice">
                            Review the editable transcript before sending. It replaces your draft.
                          </p>
                        </div>
                      ) : (
                        <p className="notice mb-4">
                          {discovery.message} You can type your question.{" "}
                          {discovery.retry && (
                            <button type="button" className="recheck" onClick={discovery.recheck}>
                              Check voice again
                            </button>
                          )}
                        </p>
                      ))}
                    {connection === "offline" && (
                      <p className="alert" role="alert">
                        Coach offline. Start the backend, then{" "}
                        <button
                          className="underline"
                          type="button"
                          onClick={() => {
                            setConnection("checking");
                          }}
                        >
                          reconnect
                        </button>
                        .
                      </p>
                    )}
                    {error && (
                      <p className="alert" role="alert">
                        {error}
                      </p>
                    )}
                    <div className="actions flex items-center justify-between gap-3">
                      <p className="notice flex items-center gap-2">
                        <LockKeyhole size={15} />
                        {connection === "live"
                          ? "Sends to Sarvam · Uses credits"
                          : "No history saved"}
                      </p>
                      <button type="submit" className="primary" disabled={!connected || busy}>
                        {busy ? (
                          <>
                            Coaching… <LoaderCircle className="animate-spin" size={18} />
                          </>
                        ) : (
                          <>
                            Get coaching <ArrowRight size={19} strokeWidth={2.4} />
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </section>
              <section className="panel prompts" aria-labelledby="prompts-title">
                <div className="coach-art" aria-hidden="true" />
                <h2 id="prompts-title">
                  <Zap />
                  Quick prompts
                </h2>
                <div className="flex flex-col gap-3">
                  {prompts.map(({ icon: Icon, question: text }) => (
                    <button
                      type="button"
                      key={text}
                      className="prompt"
                      onClick={() => edit(text)}
                      disabled={busy}
                    >
                      <Icon size={21} />
                      <span>{text}</span>
                      <ArrowUpRight size={18} />
                    </button>
                  ))}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>
      <footer className="wrap flex items-center justify-center gap-2 text-center">
        <ShieldCheck size={16} />
        <p>
          {connection === "mock" && "Mock mode uses sample replies. "}General fitness guidance only.
        </p>
      </footer>
    </>
  );
}

export default App;
