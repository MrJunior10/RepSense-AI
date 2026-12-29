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
import {
  type FormEvent,
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { MovementArt } from "./ActivityArt";
import {
  askCoach,
  CoachingError,
  type Connection,
  checkHealth,
  type Exchange,
  type Features,
  type Language,
  languages,
  type Mode,
  recentContext,
} from "./api";
import { Landing } from "./Landing";
import { Academy, type Lesson, recoveredLesson } from "./planner/Academy";
import { names, useJournal } from "./planner/journal";
import { Planner } from "./planner/Planner";
import { PlanTools } from "./planner/PlanTools";
import { Reflections, useNotes } from "./planner/Reflections";
import tutorials from "./planner/tutorials.json";
import { Shell, Snapshot, useRoute } from "./Shell";
import "./planner/features.css";
import { MovementStrip } from "./training/ExercisePicker";

import type { ExerciseId } from "./training/types";
import { useVoiceConfig } from "./voice/api";
import { Companion } from "./voice/Companion";
import { DiscussionPanel } from "./voice/DiscussionPanel";
import { VoiceInput } from "./voice/Input";
import type { Player } from "./voice/player";
import { Listen } from "./voice/Voice";

import "./shell.css";
import "./conversation.css";

const ProposalDialog = lazy(async () => ({
  default: (await import("./planner/Proposal")).ProposalDialog,
}));
const Training = lazy(async () => ({ default: (await import("./training/Training")).Training }));
const prompts = [
  { icon: Dumbbell, question: "How can I improve my squat form?" },
  { icon: Flame, question: "How should I warm up before a run?" },
  { icon: Wind, question: "How do I cool down after a workout?" },
];

const statusLabels: Record<Connection, string> = {
  mock: "Mock mode",
  live: "Live · Sarvam 105B",
  offline: "Offline",
  checking: "Connecting",
};

function Header({ connection }: { connection: Connection }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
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
          off the camera. Counts can miss real movements. Use Workout Planner to log actual activity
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
          Hands-free discussion automatically sends detected speech to Saaras after consent and
          plays replies. Manual coach and workout clips go only after Send clip. Review your
          transcript before asking the coach. Bulbul reads selected cues or replies. Live requests
          use credits. Mock voice uses English samples and test tones. The separate Fitness
          companion streams live microphone audio to Sarvam after consent and Start conversation.
          End session stops it.
        </p>
        <p>
          Workout Planner works without a camera. Apply preferences locally, log a completed session
          and choose whether to save it in this browser. Live recommendations and translations are
          separate paid actions. Find exercises in Exercise Library. Review changes before applying
          them. Journal saves reflections separately and only Send clip sends journal audio to
          Dictate.
        </p>
        <p>
          AI Coach keeps the last 12 exchanges in memory until cleared or reloaded. Each live
          message shares up to four recent exchanges with Sarvam. Leave out personal details and
          seek professional advice for pain or injuries.
        </p>
      </dialog>
    </>
  );
}

function App({ home = "Overview" }: { home?: "Welcome" | "Overview" } = {}) {
  const journal = useJournal();
  const [proposal, propose] = useState<string | null>(null);
  function planWithCoach() {
    propose("");
  }

  const notes = useNotes();
  const { page, navigate, leaveGuard } = useRoute(home);
  const proposalPage = useRef(page);
  useEffect(() => {
    if (proposalPage.current !== page) {
      proposalPage.current = page;
      propose(null);
    }
  }, [page]);
  const [lesson, selectLesson] = useState<Lesson>(recoveredLesson ? "press" : "heel");
  function openLesson(id: Lesson) {
    selectLesson(id);
    navigate("Exercise Academy");
  }
  const [selection, select] = useState<ExerciseId>("bodyweight_squat");
  const main = useRef<HTMLElement>(null);
  function train(id: ExerciseId) {
    select(id);
    navigate("Live Training");
  }
  useEffect(() => {
    if (page !== "Overview" || document.activeElement === document.body) {
      main.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [page]);

  const [connection, setConnection] = useState<Connection>("checking");
  const [language, setLanguage] = useState<Language>("en");
  const [question, setQuestion] = useState("");
  type Turn = Exchange & {
    local?: boolean;
    spoken?: boolean;
    id: number;
    language: Language;
    mode: Mode;
  };
  const [thread, setThread] = useState<Turn[]>([]);
  const [revision, resetVoice] = useState(0);
  const [expanded, expand] = useState(true);
  const [discussing, discuss] = useState(false);
  const [capturing, capture] = useState(false);
  const playback = useRef<Player | null>(null);
  const onCapture = useCallback((active: boolean) => {
    if (active) playback.current?.stop();
    capture(active);
  }, []);
  const pending = useRef<AbortController | null>(null);
  const counter = useRef(0);
  const last = thread.at(-1);
  const context =
    connection === "live"
      ? recentContext(
          thread.filter((t) => t.mode === connection),
          question.trim(),
          language,
          connection,
        )
      : [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const valid = /[\p{L}\p{N}]/u.test(question);
  const connected = connection === "mock" || connection === "live";
  const discovery = useVoiceConfig(
    connection,
    page === "AI Coach" || page === "Live Training" || page === "Fitness Journal",
  );
  const voice = discovery.config;
  const [talking, setTalking] = useState(false);
  const [features, setFeatures] = useState<Features>({
    review: false,
    companion: false,
    companionNotice: "",
    dubbing: "off",
  });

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

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (page === "AI Coach" && last && transcript.current) {
      const log = transcript.current;
      log.scrollTop = log.scrollHeight;
      if (voice) {
        const frame = requestAnimationFrame(() => {
          log.scrollTop = log.scrollHeight;
        });
        return () => cancelAnimationFrame(frame);
      }
    }
  }, [last, page, voice]);
  function edit(text: string) {
    if (pending.current) return;
    expand(true);
    setQuestion(text);
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }
  function resetConversation(clearDraft: boolean) {
    pending.current?.abort();
    pending.current = null;
    playback.current?.stop();
    setBusy(false);
    setThread([]);
    resetVoice((v) => v + 1);
    edit(clearDraft ? "" : question);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!connected || pending.current || capturing || discussing) return;
    if (!valid || question.length > 500) {
      setError("Type a fitness question or choose a quick prompt.");
      editor.current?.focus();
      return;
    }
    playback.current?.stop();
    const task = new AbortController();
    pending.current = task;
    const prompt = question.trim();
    setBusy(true);
    setError("");
    try {
      const result = await askCoach(prompt, language, connection, context, task.signal);
      if (task.signal.aborted || pending.current !== task) return;
      const turn = {
        id: ++counter.current,
        question: prompt,
        ...result,
        language,
        mode: connection,
      };
      setThread((prev) => [...prev, turn].slice(-12));
      setQuestion("");
      requestAnimationFrame(() => {
        if (!task.signal.aborted) editor.current?.focus({ preventScroll: true });
      });
    } catch (exception) {
      if (!task.signal.aborted)
        setError(
          exception instanceof CoachingError
            ? exception.message
            : "Couldn’t reach the coach. Your draft is here. Check usage before trying again.",
        );
    } finally {
      if (pending.current === task) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  // Keep the same keyed nodes when a typed conversation brings its composer
  // above the voice controls. An active discussion must never be remounted.
  const discussion = page === "AI Coach" && (
    <Fragment key="discussion">
      {voice && !talking && (
        <DiscussionPanel
          key={`${revision}-${language}-${voice.mode}`}
          config={voice}
          thinking={busy}
          language={language}
          thread={thread.filter((turn) => turn.mode === voice.mode)}
          disabled={busy || capturing}
          onActive={(active) => {
            if (active) {
              setQuestion("");
              expand(false);
              playback.current?.stop();
              setError("");
            }
            discuss(active);
          }}
          append={(pair) => {
            const turn = {
              ...pair,
              spoken: true,
              id: ++counter.current,
              language,
              mode: voice.mode,
            };
            setThread((prev) => [...prev, turn].slice(-12));
          }}
          remove={() => setThread((prev) => prev.slice(0, -1))}
          typeInstead={() => edit("")}
        />
      )}
    </Fragment>
  );
  const manual = page === "AI Coach" && (
    <Fragment key="manual">
      {!discussing && voice && (
        <button
          type="button"
          className="help composer-toggle"
          aria-expanded={expanded}
          aria-controls="coach-compose"
          disabled={busy || capturing}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "Hide text & manual voice" : "Show text & manual voice"}{" "}
          <ChevronDown size={15} />
        </button>
      )}
      {!discussing && (
        <form id="coach-compose" hidden={!!voice && !expanded} onSubmit={submit} aria-busy={busy}>
          <div className="editor">
            <textarea
              aria-label="Fitness question"
              ref={editor}
              dir="auto"
              maxLength={500}
              placeholder={
                last
                  ? "Reply or ask a follow-up…"
                  : "Ask about exercise form, warm-ups, recovery..."
              }
              value={question}
              readOnly={busy || capturing}
              onChange={(e) => {
                setQuestion(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            {question && !busy && !last && (
              <button
                type="button"
                className="erase"
                aria-label="Clear conversation"
                onClick={() => resetConversation(true)}
              >
                <X size={16} />
              </button>
            )}
            <span className="counter">{question.length} / 500</span>
          </div>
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
                ? `Sends your message and ${context.length} recent exchanges (up to 4) to Sarvam · Uses credits`
                : connection === "mock"
                  ? "Sample replies only · No conversational reasoning"
                  : "Coach unavailable"}
            </p>
            <button type="submit" className="primary" disabled={!connected || busy || capturing}>
              {busy ? (
                <>
                  Coaching… <LoaderCircle className="animate-spin" size={18} />
                </>
              ) : (
                <>
                  {last ? "Send reply" : "Get coaching"} <ArrowRight size={19} strokeWidth={2.4} />
                </>
              )}
            </button>
          </div>
          <div className="chat-voice">
            {!busy &&
              !talking &&
              (voice ? (
                <div className="voice-editor">
                  <p className="font-semibold">
                    {voice.mode === "live" ? "Live voice · Saaras" : "Mock voice"} ·{" "}
                    {languages[language]}
                  </p>
                  <VoiceInput
                    key={`${revision}-${language}`}
                    onCapture={onCapture}
                    config={voice}
                    language={language}
                    onText={(text) => {
                      if (text.length > 500)
                        setError("Transcript exceeds 500 characters. Try a shorter clip.");
                      else edit(text);
                    }}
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
          </div>
        </form>
      )}
    </Fragment>
  );
  if (page === "Welcome") return <Landing go={navigate} status={statusLabels[connection]} />;
  return (
    <Shell page={page} navigate={navigate} tools={<Header connection={connection} />}>
      <main className="route" data-page={page} key={page} tabIndex={-1} ref={main}>
        {page === "Fitness Journal" ? (
          <Reflections notes={notes} store={journal} voice={voice} message={discovery.message} />
        ) : page === "Exercise Library" ? (
          <div className="wrap week">
            <div className="week-title">
              <div>
                <p className="eyebrow flex items-center gap-3">Movement guide</p>
                <h1>
                  Exercise <span>Library</span>
                </h1>
              </div>
              <button
                type="button"
                className="coach-link"
                onClick={() => navigate("Workout Planner")}
              >
                Back to workout
              </button>
            </div>
            <PlanTools connection={connection} store={journal} browse openLesson={openLesson} />
          </div>
        ) : page === "Exercise Academy" ? (
          <div className="wrap week studio">
            <p className="eyebrow flex items-center gap-3">Guided lessons</p>
            <h1>
              Exercise <span>Academy</span>
            </h1>
            <div className="lesson-stage">
              <div className="lessons">
                {(Object.keys(tutorials) as Lesson[]).map((id, i) => (
                  <button
                    className="panel"
                    key={id}
                    type="button"
                    onClick={() => selectLesson(id)}
                    aria-pressed={lesson === id}
                  >
                    <MovementArt move={id} />
                    <span>Lesson 0{i + 1}</span>
                    {names[id]}
                  </button>
                ))}
              </div>
              <section className="panel listening-room">
                <div className="lesson-art" key={lesson} aria-hidden="true">
                  <MovementArt move={lesson} />
                </div>
                <Academy
                  readiness={features.dubbing}
                  toneOnly={features.tone}
                  mode={connection}
                  lesson={lesson}
                  key={lesson + connection}
                />
              </section>
            </div>
          </div>
        ) : page === "Voice Companion" ? (
          <div className="wrap week companion">
            <h1>
              Voice <span>Companion</span>
            </h1>
            <p className="companion-tag">Separate from AI Coach · Managed conversations</p>
            <Companion
              mode={connection}
              enabled={features.companion}
              setupNotice={features.companionNotice}
              key={connection}
              onActive={setTalking}
            />
          </div>
        ) : page === "Workout Planner" ||
          page === "Settings & Privacy" ||
          page === "Progress & Insights" ? (
          <Planner
            view={page}
            planWithCoach={connected ? planWithCoach : undefined}
            trainCurl={() => train("bicep_curl")}
            openLesson={openLesson}
            notes={notes}
            languagePreference={language}
            prefer={setLanguage}
            companionEnabled={features.companion}
            reviewEnabled={features.review}
            store={journal}
            connection={connection}
            openJournal={() => navigate("Fitness Journal")}
            entries={notes.notes.length}
          />
        ) : page === "Live Training" ? (
          <Suspense
            fallback={
              <p role="status" className="wrap tracking-info">
                Loading training controls…
              </p>
            }
          >
            <Training
              leaveGuard={leaveGuard}
              voice={voice}
              voiceNotice={discovery.message}
              recheckVoice={discovery.retry ? discovery.recheck : undefined}
              initialExercise={selection}
              connection={connection}
              language={language}
              reconnect={() => setConnection("checking")}
              manual={() => navigate("Workout Planner")}
              home={() => navigate("Overview")}
            />
          </Suspense>
        ) : page === "Overview" ? (
          <>
            <div className="command">
              <div className="wrap hero">
                <div className="wrap relative flex h-full flex-col justify-center">
                  <p className="eyebrow flex items-center gap-3">
                    {new Date().toLocaleDateString("en-IN", {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                  <h1>
                    Your week.
                    <br />
                    <span>Your pace.</span>
                  </h1>
                  <div className="home-actions">
                    {connected && (
                      <button type="button" className="primary" onClick={planWithCoach}>
                        Plan with Coach <ArrowRight size={18} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="coach-link"
                      onClick={() => train("bodyweight_squat")}
                    >
                      <Camera size={19} /> Start workout <ArrowRight size={18} />
                    </button>
                    <button
                      type="button"
                      className="coach-link"
                      onClick={() => navigate("AI Coach")}
                    >
                      <MessageSquareText size={18} /> Talk to AI coach
                    </button>
                  </div>
                </div>
              </div>
              <Snapshot store={journal} notes={notes} navigate={navigate} />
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
                  className="secondary-action"
                  onClick={() => navigate("Workout Planner")}
                >
                  Plan your week and log workouts <ArrowRight size={15} aria-hidden="true" />
                </button>
              </p>
            </section>
          </>
        ) : (
          <div className={last ? "wrap coach-layout conversation" : "wrap coach-layout"}>
            <div className="section-title coach-intro">
              <div>
                <h1>
                  AI <span>Coach</span>
                </h1>
                <p>
                  Ask about your routine, then follow up by text or voice. Keep personal details out
                  of the chat.
                </p>
              </div>
            </div>
            {!discussing && connected && (
              <button
                className="loop-link coach-loop"
                type="button"
                disabled={capturing || busy || talking}
                onClick={() => {
                  playback.current?.stop();
                  propose(question.trim() || last?.question || "");
                }}
              >
                {question.trim() || last ? "Plan from this message" : "Plan with Coach"}{" "}
                <ArrowUpRight size={17} />
              </button>
            )}
            <div className="workspace grid items-start gap-5" data-discussing={discussing}>
              <section className="panel coach" aria-labelledby="coach-title">
                {!discussing && (last || busy) && (
                  <>
                    <div className="thread-head">
                      <span className="eyebrow">This tab only</span>
                      <button
                        className="help"
                        type="button"
                        title="Start over and keep your draft"
                        disabled={discussing}
                        onClick={() => resetConversation(false)}
                      >
                        New conversation
                      </button>
                      <button
                        className="help"
                        type="button"
                        title="Remove all messages and draft"
                        disabled={discussing}
                        onClick={() => resetConversation(true)}
                      >
                        Clear conversation
                      </button>
                    </div>
                    <p className="notice">
                      This tab keeps 12 exchanges until reload. New keeps your draft. Clear removes
                      everything. {busy && "Stopping locally cannot cancel provider charges."}
                    </p>
                  </>
                )}
                {last && (
                  <>
                    <div
                      ref={transcript}
                      className="chat-log"
                      role="log"
                      aria-label="Fitness conversation"
                      aria-relevant="additions"
                      // biome-ignore lint/a11y/noNoninteractiveTabindex: Scroll history by keyboard even when voice controls are unavailable.
                      tabIndex={0}
                    >
                      {thread.map((turn) => (
                        <article key={turn.id}>
                          <div className="bubble">
                            <span>You</span>
                            <p dir="auto">{turn.question}</p>
                          </div>
                          <div className="coach-message">
                            <span>
                              <MessageSquareText size={16} />
                              {turn.local
                                ? "RepSense guidance"
                                : turn.mode === "mock"
                                  ? "Sample"
                                  : "Sarvam 105B"}{" "}
                              · {languages[turn.language]}
                            </span>
                            <p dir="auto" lang={turn.language}>
                              {turn.answer}
                            </p>
                            {voice && voice.mode === turn.mode && !talking && !discussing && (
                              <Listen
                                config={voice}
                                language={turn.language}
                                text={turn.answer}
                                disabled={capturing || busy}
                                onPlay={(player) => {
                                  if (playback.current !== player) playback.current?.stop();
                                  playback.current = player;
                                }}
                              />
                            )}
                          </div>
                        </article>
                      ))}
                    </div>
                    {!discussing && (
                      <div className="thread-tools">
                        <button
                          type="button"
                          className="help"
                          disabled={busy || capturing || discussing}
                          onClick={() => {
                            if (last.spoken) setThread((prev) => prev.slice(0, -1));
                            edit(last.question);
                          }}
                        >
                          <PencilLine size={15} />
                          {last.spoken ? "Replace voice turn" : "Edit question"}
                        </button>
                        <button
                          type="button"
                          className="help"
                          disabled={busy || capturing || discussing}
                          onClick={() => edit("")}
                        >
                          <Plus size={16} />
                          New question
                        </button>
                      </div>
                    )}
                  </>
                )}

                <div className="form-heading flex items-center justify-between gap-2">
                  <h2 id="coach-title">
                    <MessageSquareText />
                    {discussing ? "Voice discussion" : last ? "Your reply" : "Ask your coach"}
                  </h2>
                  <label className="language">
                    <Globe2 size={17} />
                    <select
                      aria-label="Reply language"
                      value={language}
                      disabled={busy || capturing || discussing}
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
                {last && expanded ? [manual, discussion] : [discussion, manual]}
              </section>
              {!discussing && (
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
                        disabled={busy || capturing || discussing}
                      >
                        <Icon size={21} />
                        <span>{text}</span>
                        <ArrowUpRight size={18} />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}
        {proposal !== null && connected && (
          <Suspense fallback={<p role="status">Opening planner…</p>}>
            <ProposalDialog
              store={journal}
              mode={connection}
              language={language}
              initialText={proposal}
              close={() => propose(null)}
              openPlan={() => {
                navigate("Workout Planner");
                document.documentElement.scrollTop = 0;
              }}
            />
          </Suspense>
        )}
      </main>
      <footer className="wrap flex items-center justify-center gap-2 text-center">
        <ShieldCheck size={16} />
        <p>
          {connection === "mock" && "Mock mode uses sample replies. "}General fitness guidance only.
        </p>
      </footer>
    </Shell>
  );
}

export default App;
