import { Mic, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "../api";
import { type Config, dictate, problem, transcribe } from "./api";
import { type Recording, record } from "./microphone";
import { commands, phrases } from "./phrases";
import type { Player } from "./player";

type Props = {
  config: Config;
  language: Language;
  player?: Player;
  journal?: boolean;
  onCapture?: (active: boolean) => void;
  onText: (text: string) => void;
};
type State = "idle" | "permission" | "recording" | "review" | "transcribing";

export function VoiceInput({
  config,
  language,
  onText,
  player,
  onCapture,
  journal = false,
}: Props) {
  const [state, setState] = useState<State>("idle");
  const [ms, time] = useState(0);
  const [sample, setSample] = useState("pause");
  const [error, setError] = useState("");
  const recording = useRef<Recording | null>(null);
  const pending = useRef<AbortController | null>(null);
  const audio = useRef<Blob | null>(null);
  const current = useRef(onText);
  useEffect(() => {
    current.current = onText;
  }, [onText]);
  const cancel = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    recording.current?.cancel();
    recording.current = null;
    audio.current = null;
    player?.listen(false);
    setState("idle");
    setError("");
  }, [player]);
  useEffect(() => {
    function hidden() {
      if (document.hidden) cancel();
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", cancel);
      cancel();
    };
  }, [cancel]);
  useEffect(() => {
    onCapture?.(state !== "idle");
    return () => onCapture?.(false);
  }, [state, onCapture]);
  const mock = config.mode === "mock";
  function begin() {
    if (mock || state !== "idle" || document.hidden) return;
    setError("");
    player?.listen(true);
    setState("permission");
    recording.current = record({
      time: (elapsed) => {
        time(elapsed);
        setState("recording");
      },
      ready: (clip) => {
        recording.current = null;
        audio.current = clip;
        setState("review");
      },
      failed: (message) => {
        cancel();
        setError(message);
      },
    });
  }
  async function send() {
    if (pending.current || document.hidden) return;
    const input = mock ? (player ? sample : "question") : audio.current;
    if (!input) return;
    audio.current = null;
    const task = new AbortController();
    pending.current = task;
    setError("");
    player?.listen(true);
    setState("transcribing");
    try {
      const text = await (journal ? dictate : transcribe)(config, language, input, task.signal);
      if (task.signal.aborted || document.hidden) return;
      player?.listen(false);
      current.current(text);
    } catch (e) {
      if (!task.signal.aborted) setError(problem(e));
    } finally {
      if (!task.signal.aborted) {
        player?.listen(false);
        pending.current = null;
        setState("idle");
      }
    }
  }
  return (
    <div className="voice-input">
      <p className="notice">
        {mock
          ? "Mock input · English sample only. No microphone."
          : journal
            ? "Up to 6 seconds. Only Send clip shares audio, language and a fixed fitness vocabulary with Sarvam Dictate. Uses credits. No recording saved."
            : "Recording needs microphone permission. Up to 6 seconds. Only Send clip shares audio with Sarvam Saaras and uses credits. RepSense keeps no recording."}
      </p>
      <div className="voice-row">
        {state === "idle" &&
          (mock ? (
            <>
              {player && (
                <select
                  aria-label="Sample command"
                  value={sample}
                  onChange={(e) => setSample(e.target.value)}
                >
                  {commands.map((cmd) => (
                    <option key={cmd} value={cmd}>
                      {phrases.en.commands[cmd]}
                    </option>
                  ))}
                </select>
              )}
              <button className="voice-btn" type="button" onClick={send}>
                <Mic size={16} />
                {journal
                  ? "Try sample reflection"
                  : player
                    ? "Run sample"
                    : "Try sample transcript"}
              </button>
            </>
          ) : (
            <button className="voice-btn" type="button" onClick={begin}>
              <Mic size={16} />
              {journal ? "Record reflection" : player ? "Record command" : "Record question"}
            </button>
          ))}
        {state === "permission" && <span role="status">Waiting for microphone…</span>}
        {state === "recording" && (
          <>
            <span className="recording" role="status">
              ● Recording {(ms / 1000).toFixed(1)} / 6 s
            </span>
            <button type="button" className="voice-btn" onClick={() => recording.current?.stop()}>
              <Square size={14} />
              Stop recording
            </button>
          </>
        )}
        {state === "review" && (
          <>
            <span role="status">Mic off · Clip ready</span>
            <button type="button" className="voice-btn" onClick={send}>
              Send clip
            </button>
          </>
        )}
        {state === "transcribing" && (
          <span role="status">{mock ? "Loading sample…" : "Mic off · Transcribing…"}</span>
        )}
        {state !== "idle" && (
          <button type="button" className="voice-btn" onClick={cancel}>
            <X size={15} />
            {state === "transcribing" ? "Ignore result" : "Cancel"}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
