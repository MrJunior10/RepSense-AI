import { MicOff, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Exchange, Language } from "../api";
import type { Config } from "./api";
import { Discussion, initial } from "./discussion";
import { IntelligenceCore } from "./IntelligenceCore";
import "./discussion.css";

type Props = {
  thinking?: boolean;
  config: Config;
  language: Language;
  thread: Exchange[];
  disabled: boolean;
  onActive: (value: boolean) => void;
  append: (turn: Exchange) => void;
  remove: () => void;
  typeInstead: () => void;
};

export function DiscussionPanel({
  config,
  thinking,
  language,
  thread,
  disabled,
  onActive,
  append,
  remove,
  typeInstead,
}: Props) {
  const session = useRef<Discussion | null>(null);
  const [view, show] = useState(initial);
  const [consent, agree] = useState(false);
  const [draft, edit] = useState("");
  const correction = useRef<HTMLTextAreaElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const launch = useRef<HTMLButtonElement>(null);
  const { state, question, remaining, completed, message } = view;
  const limits = config.discussion ?? { phrase: 6, turns: 4, seconds: 120, silence: 15 };
  const mock = config.mode === "mock";
  const active = !["Idle", "Error", "Ended"].includes(state);
  const speaking = state === "Speaking" || state === "Playing tone";
  useEffect(() => {
    function stop() {
      session.current?.end();
      agree(false);
    }
    function hidden() {
      if (document.hidden) stop();
    }
    window.addEventListener("pagehide", stop);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", stop);
      document.removeEventListener("visibilitychange", hidden);
      stop();
    };
  }, []);
  useEffect(() => {
    if (state === "Correcting") correction.current?.focus();
  }, [state]);
  useEffect(() => {
    if (active) primary.current?.focus();
  }, [active]);
  function start() {
    if (!consent || disabled || session.current || document.hidden) return;
    agree(false);
    onActive(true);
    const current = new Discussion(config, language, thread, {
      append,
      remove,
      show(next) {
        if (current !== session.current) return;
        show(next);
        if (next.state === "Ended" || next.state === "Error") {
          session.current = null;
          edit("");
          onActive(false);
        }
      },
    });
    session.current = current;
    void current.start(consent);
  }
  return (
    <section aria-label="Voice discussion" className="discussion">
      <div className="discussion-head">
        <div className="orb-stage">
          <IntelligenceCore state={thinking ? "Thinking" : state} session={session} />
        </div>
        <div>
          <strong role="status">
            {thinking
              ? "Thinking"
              : state === "Error"
                ? "Discussion stopped"
                : active
                  ? state
                  : mock
                    ? "Mock discussion"
                    : "Hands-free discussion"}
          </strong>
          <p className="notice">
            {thinking
              ? "Working on your message"
              : active
                ? `${mock ? "Demo · No mic" : state === "Listening" ? `Mic on · ${limits.phrase} s max` : state === "Requesting microphone" ? "Allow access to begin" : "Mic off"} · ${remaining} turns left`
                : mock
                  ? "English sample in · Test tone out"
                  : "Saaras → Sarvam 105B → Bulbul"}
          </p>
        </div>
      </div>
      {!active ? (
        <>
          {message && <p role={state === "Error" ? "alert" : "status"}>{message}</p>}
          <label className="discussion-consent">
            <input
              type="checkbox"
              checked={consent}
              disabled={disabled}
              onChange={(e) => {
                agree(e.target.checked);
                if (e.target.checked) requestAnimationFrame(() => launch.current?.focus());
              }}
            />
            {mock
              ? "Try the sample discussion without a microphone or credits. Up to 4 turns in 2 minutes."
              : "I agree to automatically send detected speech, up to 4 recent exchanges and replies to Sarvam. Uses credits. Listening resumes after playback. Use a quiet space."}
          </label>

          <button
            type="button"
            className="primary"
            ref={launch}
            disabled={!consent || disabled}
            onClick={start}
          >
            Start discussion
          </button>

          {!mock && (
            <p className="notice">
              Up to {limits.phrase} s per phrase · {limits.turns} turns including edits ·{" "}
              {limits.seconds} s total · Stops after {limits.silence} s of silence. Speech quotas
              apply.
            </p>
          )}
        </>
      ) : (
        <>
          {question && !completed && state !== "Correcting" && <p dir="auto">You · {question}</p>}
          {state === "Correcting" ? (
            <>
              <textarea
                ref={correction}
                aria-label="Correct transcript"
                dir="auto"
                maxLength={500}
                value={draft}
                onChange={(e) => edit(e.target.value)}
              />
              <p className="notice">
                Replaced locally. Earlier requests may be retained or billed. Sending resumes
                discussion after playback.
              </p>
            </>
          ) : (
            question &&
            remaining > 0 && (
              <button
                type="button"
                className="help"
                onClick={() => {
                  edit(question);
                  session.current?.correct();
                }}
              >
                Wrong transcription? Edit message
              </button>
            )
          )}
          <div className="discussion-controls">
            {state === "Correcting" ? (
              <button
                type="button"
                className="primary"
                disabled={!/[\p{L}\p{N}]/u.test(draft)}
                onClick={() => session.current?.submit(draft)}
              >
                Send correction
              </button>
            ) : (
              <>
                {state === "Awaiting sample" && (
                  <button
                    type="button"
                    className="primary"
                    onClick={() => session.current?.sample()}
                  >
                    Use sample utterance
                  </button>
                )}
                <button
                  type="button"
                  ref={primary}
                  disabled={state === "Starting audio" || state === "Requesting microphone"}
                  className="help"
                  onClick={() =>
                    state === "Paused" ? session.current?.resume() : session.current?.pause()
                  }
                >
                  {state === "Paused" ? (
                    "Resume discussion"
                  ) : speaking ? (
                    "Stop speaking"
                  ) : state === "Listening" ? (
                    <>
                      <MicOff size={16} />
                      Mute & pause discussion
                    </>
                  ) : (
                    "Pause discussion"
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              className="help"
              onClick={() => {
                session.current?.end();
                typeInstead();
              }}
            >
              Type instead
            </button>
            <button type="button" className="help" onClick={() => session.current?.end()}>
              <Square size={14} />
              End discussion
            </button>
          </div>
        </>
      )}
    </section>
  );
}
