import { AudioLines, Square, Volume2, VolumeX } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type Language, languages } from "../api";
import type { Session } from "../training/session";
import type { CoachingEvent, WorkoutSession } from "../training/types";
import type { Config } from "./api";
import { VoiceInput } from "./Input";
import { type Cue, commands, interpret, phrases } from "./phrases";
import { Player } from "./player";

function usePlayer(config: Config, language: Language) {
  const [playback, setPlayback] = useState({ message: "", busy: false });
  const player = useMemo(
    () => new Player(config, language, (message, busy) => setPlayback({ message, busy })),
    [config, language],
  );
  useEffect(() => {
    function leave() {
      player.stop();
    }
    function hidden() {
      if (document.hidden) leave();
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", leave);
      player.dispose();
    };
  }, [player]);
  return { player, ...playback };
}

export function Listen({
  config,
  language,
  text,
  onPlay,
  disabled = false,
}: {
  onPlay?: (player: Player) => void;
  disabled?: boolean;
  config: Config;
  language: Language;
  text: string;
}) {
  const { player, busy, message } = usePlayer(config, language);
  if (text.length > 800)
    return <p className="notice">Reply exceeds the 800-character audio limit.</p>;
  return (
    <div className="voice-input">
      <button
        type="button"
        className="voice-btn"
        disabled={disabled}
        onClick={() => {
          if (busy) player.stop();
          else {
            onPlay?.(player);
            player.read(text);
          }
        }}
      >
        {busy ? (
          <>
            <Square size={15} />
            Stop audio
          </>
        ) : (
          <>
            <Volume2 size={17} />
            {config.mode === "mock" ? "Play mock tone" : "Listen to response · Bulbul"}
          </>
        )}
      </button>
      <p className="notice" role="status">
        {message ||
          (config.mode === "mock"
            ? "Test tone only. No synthesized speech."
            : "Sends this reply to Sarvam and uses credits.")}
      </p>
    </div>
  );
}

type Observation = Pick<WorkoutSession, "status" | "reps" | "target" | "interruptions"> & {
  calibrated: boolean;
  event: CoachingEvent | null;
};

export function announcement(prev: Observation, next: Observation): Cue | null {
  if (next.status === "ended")
    return prev.status !== "ended" && next.reps === next.target && next.event?.type === "complete"
      ? "complete"
      : null;
  if (next.status === "setup") return next.calibrated && !prev.calibrated ? "ready" : null;
  if (next.status === "paused") return prev.status === "active" ? "pause" : null;
  if (prev.status === "paused") return "resume";
  if (prev.status === "setup") return "start";
  if (next.interruptions > prev.interruptions) return "lost";
  if (next.reps > prev.reps && next.event?.type === "rep") {
    if (next.target - next.reps === 1) return "near";
    if (next.reps === 5) return "five";
  }
  return null;
}

type PanelProps = { config: Config; initial: Language; session: Session; toggle: () => void };
export function WorkoutVoice({ config, initial, session, toggle }: PanelProps) {
  const [enabled, enable] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [language, choose] = useState(initial);
  const [feedback, show] = useState("");
  const { player, busy, message } = usePlayer(config, language);
  const { status, reps, target, interruptions } = session.state;
  const calibrated = session.analyzer.progress === 1;
  const event = session.feedback.current;
  const text = phrases[language].phrases;
  const previous = useRef<Observation>({ status, reps, target, interruptions, calibrated, event });
  const lastReady = useRef(false);
  const ended = status === "ended";
  const running = status === "active" || status === "paused";

  useEffect(() => {
    player.setVolume(volume / 100);
    player.mute(muted || !enabled);
  }, [player, muted, enabled, volume]);

  useEffect(() => {
    show("");
    lastReady.current = session.analyzer.progress === 1;
    return () => player.stop();
  }, [player, session]);

  useEffect(() => {
    const next = { status, reps, target, interruptions, calibrated, event };
    const prev = previous.current;
    previous.current = next;
    if (!prev.calibrated && calibrated) player.recovered();
    if (status === "ended" || (prev.calibrated && !calibrated) || prev.status !== status)
      player.stop();
    if (!enabled || muted || document.hidden) return;
    const key = announcement(prev, next);
    if (!key || (key === "ready" && lastReady.current)) return;
    if (key === "ready") lastReady.current = true;
    player.cue(key === "start" ? session.exercise.startCue : key);
  }, [
    player,
    enabled,
    muted,
    status,
    reps,
    target,
    interruptions,
    calibrated,
    event,
    session.exercise.startCue,
  ]);

  function mute(value: boolean) {
    player.mute(value);
    setMuted(value);
  }
  function respond(input: string) {
    const state = session.state;
    if (state.status !== "active" && state.status !== "paused") return;
    const command = interpret(input, language);
    if (!command) {
      show("Command not recognized. Use a phrase below or the manual controls.");
      return;
    }
    if (command === "mute") {
      mute(true);
      show("Voice coach muted.");
      return;
    }
    if (command === "pause" || command === "resume") {
      const valid = command === "pause" ? state.status === "active" : state.status === "paused";
      if (valid) toggle();
      show(
        valid
          ? command === "pause"
            ? "Workout paused."
            : "Workout resumed."
          : command === "pause"
            ? "Already paused."
            : "Already active.",
      );
      return;
    }
    const done = `${text.done} ${state.reps}.`;
    const left = `${text.left} ${state.target - state.reps}.`;
    const current =
      state.status === "paused"
        ? text.pause
        : session.analyzer.progress === 1
          ? text.active
          : text.hold;
    const answer =
      command === "done" ? done : command === "left" ? left : `${current} ${done} ${left}`;
    show(answer);
    player.read(answer);
  }
  if (ended && !enabled) return null;
  return (
    <section className="panel voice-panel" aria-labelledby="voice-title">
      <div className="voice-row">
        <h2 id="voice-title">
          <AudioLines />
          Voice coach
        </h2>
        <span className="notice">
          {config.mode === "mock" ? "Mock · Samples and tones" : "Live · Saaras + Bulbul"}
        </span>
        <label className="voice-switch">
          <input
            type="checkbox"
            role="switch"
            aria-checked={enabled}
            checked={enabled}
            onChange={(e) => {
              enable(e.target.checked);
              mute(false);
              show("");
              player.stop();
            }}
          />
          Enable voice coach
        </label>
      </div>
      <p className="notice">
        {config.mode === "live"
          ? "Enabling voice sends short workout cues and requested counts to Sarvam for speech. Uses credits."
          : "Test the controls with samples. Mock audio is a short tone."}{" "}
        Microphone stays off until you choose to record.
      </p>
      {enabled && (
        <>
          <div className="voice-row">
            <select
              aria-label="Voice language"
              disabled={ended}
              value={language}
              onChange={(e) => {
                player.stop();
                choose(e.target.value as Language);
              }}
            >
              {Object.entries(languages).map(([code, name]) => (
                <option key={code} value={code} lang={code}>
                  {name}
                </option>
              ))}
            </select>
            <button className="voice-btn" type="button" onClick={() => mute(!muted)}>
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              {muted ? "Unmute coach" : "Mute coach"}
            </button>
            <label className="voice-level">
              Volume
              <input
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
              />
            </label>
            {busy && (
              <button type="button" className="voice-btn" onClick={() => player.stop()}>
                Stop audio
              </button>
            )}
          </div>
          {running ? (
            <VoiceInput
              key={`${language}-${status}`}
              language={language}
              config={config}
              player={player}
              onText={respond}
            />
          ) : (
            !ended && <p className="notice">Commands become available after your workout starts.</p>
          )}
          <div role="status">
            {message && <p>{message}</p>}
            {feedback && <p dir="auto">{feedback}</p>}
          </div>
          {!ended && (
            <details>
              <summary>Supported commands</summary>
              <ul lang={language}>
                {commands.map((cmd) => (
                  <li key={cmd}>{phrases[language].commands[cmd]}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
