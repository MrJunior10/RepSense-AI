import {
  Camera,
  CameraOff,
  Dumbbell,
  LockKeyhole,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanLine,
  Square,
  Timer,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Config } from "../voice/api";
import { WorkoutVoice } from "../voice/Voice";
import { openCamera } from "./camera";
import { Diagnostics, describe } from "./Diagnostics";
import { ExercisePicker } from "./ExercisePicker";
import { framingText } from "./framing";
import { overlay } from "./geometry";
import { SetupExample } from "./SetupExample";
import { clock, Summary, type TrainingProps } from "./Summary";
import { Session } from "./session";
import type { ExerciseId, Side, WorkoutSummary } from "./types";

const cues = {
  lost: "Tracking lost. Please reposition.",
  ready: "Ready. Move at a comfortable pace.",
  rep: "Repetition completed.",
  complete: "Set complete.",
  rest: "Take a comfortable rest.",
};

function snapshot(session: Session, now: number) {
  const {
    analyzer: a,
    feedback: { current },
    state,
  } = session;
  const { exercise } = session;
  const messages = { ...cues, ...exercise.cues };
  const cue =
    current && now - current.at < 1800 && current.type !== "lost" ? messages[current.type] : "";
  return {
    ...state,
    movement: a.state,
    quality: a.quality,
    framing: session.framing,
    exercise,
    metrics: exercise.metrics(a.sample, a.lastSide),
    progress: a.progress,
    holding: a.holdingStart ?? a.holdingStandingPose,
    hint: a.sample && "hint" in a.sample ? a.sample.hint : undefined,
    elapsed: session.elapsed(now),
    cue,
  };
}

function guidance(view: ReturnType<typeof snapshot>, armed: boolean) {
  const { exercise } = view;
  const frame = view.framing;
  const issue =
    frame?.missing.length &&
    frame.missing.length < frame.total &&
    (exercise.id === "push_up" || exercise.id === "bicep_curl")
      ? `Move farther back. Keep the ${frame.side} ${frame.missing.join(", ")} in view.`
      : (exercise.issues[view.quality] ?? exercise.landmarks) +
        (frame?.missing.length && frame.missing.length < frame.total
          ? ` Missing ${frame.side === "both" ? "" : `${frame.side} `}${frame.missing.join(", ")}.`
          : "");
  const setup = view.status === "setup";
  if (view.status === "paused") return { label: "Paused", tip: cues.rest };
  if (
    setup &&
    exercise.id === "push_up" &&
    !armed &&
    (view.quality === "visible" || view.quality === "plank") &&
    !view.holding &&
    frame?.missing.length === 0 &&
    view.progress < 1
  ) {
    return {
      label: "Body in view",
      tip: "Check the side view at rest. Press Start workout before lifting into position.",
    };
  }
  if (view.quality !== "visible")
    return {
      label: setup
        ? frame && !frame.missing.length
          ? "Check position"
          : "Searching for body"
        : "Tracking lost",
      tip: setup ? issue : `Tracking lost. Any unfinished rep was discarded. ${issue}`,
    };
  if (view.progress < 1)
    return view.holding
      ? {
          label: "Calibrating",
          tip: "Starting position detected. Hold briefly until the bar fills.",
        }
      : {
          label: "Find starting position",
          tip: view.hint ?? exercise.setup,
        };
  if (setup)
    return {
      label: "Ready",
      tip: armed
        ? "Hold still to start."
        : "Calibration complete. Ready to begin. Press Start workout.",
    };
  const returning =
    view.movement === exercise.phases.returning || view.movement === exercise.phases.peak;
  return {
    label: "Counting reps",
    tip: returning ? exercise.cues.return : view.cue || "Keep your movement controlled.",
  };
}

export function Training(
  props: TrainingProps & {
    voice?: Config | null;
    voiceNotice?: string;
    recheckVoice?: () => void;
    initialExercise?: ExerciseId;
    manual?: () => void;
    leaveGuard?: { current: (() => boolean) | null };
  },
) {
  const [session, setSession] = useState(() => new Session(10, props.initialExercise));
  const [stopped, setStopped] = useState("");
  const { exercise } = session;
  const { leaveGuard } = props;
  const canDiscard = useCallback(
    () =>
      session.state.reps === 0 ||
      session.state.status === "ended" ||
      window.confirm(
        `Discard this ${exercise.name} workout with ${session.state.reps} recorded reps?`,
      ),
    [session, exercise],
  );
  useEffect(() => {
    if (!leaveGuard) return;
    leaveGuard.current = canDiscard;
    return () => {
      leaveGuard.current = null;
    };
  }, [leaveGuard, canDiscard]);
  const generation = useRef(0);
  const [view, setView] = useState(() => snapshot(session, 0));
  const [camera, setCamera] = useState("");
  const [notice, setNotice] = useState("");
  const [cpuOnly, setCpuOnly] = useState(false);
  const [summary, setSummary] = useState<WorkoutSummary | null>(null);
  const [armed, setArmed] = useState(false);
  const waiting = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const on = camera === "Camera on";
  const setup = view.status === "setup";
  const paused = view.status === "paused";
  const guide = guidance(view, armed);
  const counting = !setup && !paused && view.progress === 1;

  const finish = useCallback(
    (message = "", discard = false, next?: ExerciseId, arm: Side = session.arm) => {
      setStopped(!discard ? describe(session) : "");
      generation.current++;
      stop.current?.();
      stop.current = null;
      if (canvas.current) canvas.current.width = 0;
      setCamera("");
      setNotice(message);
      waiting.current = false;
      setArmed(false);
      if (!discard && (session.state.status === "active" || session.state.status === "paused")) {
        setSummary(session.end(performance.now()));
      } else {
        session.state.status = "ended";
        const clean = next ? new Session(session.state.target, next, arm) : session.reset();
        setSession(clean);
        setView(snapshot(clean, 0));
        setSummary(null);
      }
    },
    [session],
  );

  useEffect(() => {
    function leave() {
      if (stop.current) finish("Camera stopped because the page was hidden.");
    }
    function visibility() {
      if (document.hidden) leave();
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
      generation.current++;
      stop.current?.();
      stop.current = null;
    };
  }, [finish]);

  useEffect(() => {
    if (!on || paused) return;
    const timer = setInterval(() => setView(snapshot(session, performance.now())), 100);
    return () => clearInterval(timer);
  }, [session, on, paused]);

  function connect() {
    if (!video.current || stop.current) return;
    setNotice("");
    setStopped("");
    // Install a cancellation guard before a browser can report missing camera support.
    stop.current = () => {};
    const token = ++generation.current;
    const stale = () => generation.current !== token;
    const release = openCamera(video.current, {
      cpuOnly,
      paused: () => session.state.status === "paused",
      status: (message) => {
        if (!stale()) setCamera(message);
      },
      failed: (message, offerCpu) => {
        if (stale()) return;
        if (offerCpu) setCpuOnly(true);
        if (session.state.status === "active") session.lost(performance.now());
        finish(message);
      },
      interrupted: () => {
        if (stale()) return;
        session.lost(performance.now());
        if (canvas.current) canvas.current.width = 0;
      },
      frame: (frame) => {
        if (stale()) return;
        if (session.state.status === "paused" || session.state.status === "ended") return;
        if (canvas.current) overlay(canvas.current, frame);
        session.frame(frame);
        if (waiting.current && session.start(performance.now())) {
          waiting.current = false;
          setArmed(false);
          setView(snapshot(session, performance.now()));
        }
        if (session.state.reps >= session.state.target) finish();
      },
    });
    if (stop.current) stop.current = release;
    else release();
  }

  function begin() {
    waiting.current = !waiting.current && !session.start(performance.now());
    if (waiting.current || session.state.status === "active")
      video.current?.closest(".stage")?.scrollIntoView?.({ block: "nearest" });
    setArmed(waiting.current);
    setView(snapshot(session, performance.now()));
  }
  function pauseOrResume() {
    const at = performance.now();
    if (session.state.status === "paused") session.resume(at);
    else if (session.state.status === "active") session.pause(at);
    else return;
    if (canvas.current) canvas.current.width = 0;
    setView(snapshot(session, at));
  }
  function target(amount: number) {
    session.state.target = Math.min(50, Math.max(1, session.state.target + amount));
    setView(snapshot(session, performance.now()));
  }
  return (
    <>
      {summary ? (
        <Summary
          arm={session.arm}
          {...props}
          summary={summary}
          reset={() => finish("", true)}
          notice={notice}
        />
      ) : (
        <div
          data-capturing={!!camera}
          className={`wrap training ${setup ? "preparing" : "in-set"}`}
        >
          <div className="section-title">
            <h1>
              Live <span>Training</span>
            </h1>
            <span role="status" className={`mode ${on ? "live" : ""}`}>
              {camera || "Camera off"}
            </span>
          </div>
          <ol className="workout-steps" aria-label="Workout stage">
            {["Exercise", "Camera", "Calibrate", "Train"].map((label, i) => (
              <li
                key={label}
                aria-current={
                  i ===
                  (!setup
                    ? 3
                    : !camera
                      ? 0
                      : !on || !view.framing || view.framing.missing.length
                        ? 1
                        : 2)
                    ? "step"
                    : undefined
                }
              >
                {i + 1} {label}
              </li>
            ))}
          </ol>
          <ExercisePicker
            selected={exercise.id}
            choose={(id) => {
              if (id !== exercise.id && canDiscard()) finish("", true, id);
            }}
          />
          <div className="training-layout">
            <section aria-label="Camera preview" className="stage">
              <div className="viewport">
                <video
                  muted
                  playsInline
                  hidden={!camera}
                  ref={video}
                  aria-label="Mirrored local camera preview"
                />
                <canvas ref={canvas} hidden={!on || paused} aria-label="Estimated body joints" />
                {!camera && (
                  <SetupExample
                    key={exercise.id + session.arm}
                    id={exercise.id}
                    arm={session.arm}
                  />
                )}
                <span className="view-label" key={on ? guide.label : exercise.id}>
                  <ScanLine size={17} />
                  {!camera ? "Motion guide" : on ? guide.label : "Starting camera"}
                </span>
                {on && !setup && (
                  <div className="live-count" aria-live="polite" key={view.reps}>
                    {view.reps}
                    <span> / {view.target}</span>
                  </div>
                )}
              </div>
              {on && !paused && !counting && (
                <progress
                  aria-label={setup ? "Calibration" : `${exercise.calibration} recalibration`}
                  max={1}
                  value={view.progress}
                />
              )}
              <div className="stage-note" role="status" data-counting={counting}>
                {camera ? (
                  <>
                    <ScanLine />
                    <div>
                      {on && (
                        <strong className={counting ? "text-lime" : "text-amber-200"}>
                          {counting ? "Counting reps" : "Counting off"} ·{" "}
                        </strong>
                      )}
                      {on && view.framing && !paused && (
                        <span className="frame-readout">
                          {view.framing.total - view.framing.missing.length}/{view.framing.total}{" "}
                          required points in view ·{" "}
                        </span>
                      )}
                      {on ? guide.tip : camera}
                    </div>
                  </>
                ) : (
                  <>
                    <LockKeyhole />
                    Camera video stays on this device. Camera access never turns on the mic.
                  </>
                )}
              </div>
              {on && setup && props.manual && (
                <button
                  type="button"
                  onClick={() => {
                    finish("", true);
                    props.manual?.();
                  }}
                >
                  Stop camera and log manually
                </button>
              )}
              {!camera && props.manual && (
                <div className="tracking-info">
                  <strong>Before you start</strong>
                  <p>
                    Match the view above and keep the required joints visible. Hold the starting
                    pose until Counting reps appears. Low confidence can pause counting. Check for
                    missed reps.
                  </p>
                  <button type="button" onClick={props.manual}>
                    Log a workout manually →
                  </button>
                </div>
              )}
            </section>
            <section className="panel controls">
              {setup ? (
                <>
                  <h2>
                    <Dumbbell />
                    Set up your workout
                  </h2>
                  {exercise.id === "bicep_curl" && (
                    <fieldset className="arm-picker">
                      <legend>Working arm · your own side</legend>
                      {(["left", "right"] as const).map((side) => (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={side === session.arm}
                          onClick={() => {
                            if (session.arm !== side) finish("", true, exercise.id, side);
                          }}
                        >
                          {side === "left" ? "Left arm" : "Right arm"}
                        </button>
                      ))}
                    </fieldset>
                  )}
                  <div className="exercise-detail" key={exercise.id + session.arm}>
                    <span>
                      {exercise.view} · {exercise.difficulty}
                    </span>
                    <p>{exercise.description}</p>
                  </div>
                  <div className="target">
                    <span>Target reps</span>
                    <div>
                      <button
                        type="button"
                        aria-label="Decrease target"
                        disabled={armed || view.target === 1}
                        onClick={() => target(-1)}
                      >
                        <Minus size={18} />
                      </button>
                      <output aria-label="Target reps">{view.target}</output>
                      <button
                        type="button"
                        aria-label="Increase target"
                        disabled={armed || view.target === 50}
                        onClick={() => target(1)}
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                  </div>
                  {!on ? (
                    <ol className="instructions">
                      <li>{exercise.camera}</li>
                      <li>{exercise.landmarks}</li>
                      <li>
                        {exercise.id === "push_up"
                          ? "Check framing while resting. Press Start workout before moving to the top on hands and toes."
                          : exercise.setup}
                      </li>
                    </ol>
                  ) : (
                    <div className="calibration">
                      <b>{view.progress === 1 ? "Calibration complete" : "Camera check"}</b>
                      <p className="joint-check" data-ready={view.framing?.missing.length === 0}>
                        {framingText(view.framing)}
                      </p>
                      <p className="notice">
                        {armed
                          ? `${exercise.setup} Wait for “Counting reps”.`
                          : "Press Start workout when ready. The timer waits for calibration."}
                      </p>
                      {exercise.id === "push_up" && (
                        <p className="notice">
                          You can rest during setup. Cancel if the top position isn’t detected
                          promptly.
                        </p>
                      )}
                    </div>
                  )}
                  {notice && (
                    <p role="alert" className="alert">
                      {notice}
                    </p>
                  )}
                  {!camera ? (
                    <button type="button" className="primary w-full" onClick={connect}>
                      <Camera size={19} />
                      {cpuOnly ? "Start camera with CPU" : notice ? "Retry camera" : "Start camera"}
                    </button>
                  ) : (
                    on && (
                      <button type="button" className="primary w-full" onClick={begin}>
                        <Play size={17} />
                        {armed ? "Cancel start" : "Start workout"}
                      </button>
                    )
                  )}
                </>
              ) : (
                <>
                  <h2>
                    <Dumbbell />
                    {exercise.name}
                    {exercise.id === "bicep_curl" ? ` · ${session.arm}` : ""}
                  </h2>
                  <div className="stats">
                    <div>
                      <span>Reps / target</span>
                      <strong>
                        {view.reps} <small>/ {view.target}</small>
                      </strong>
                    </div>
                    <div>
                      <span>
                        <Timer size={16} /> Active time
                      </span>
                      <strong>{clock(view.elapsed)}</strong>
                    </div>
                  </div>
                  <progress aria-label="Target completion" max={view.target} value={view.reps} />
                  <dl className="my-4">
                    <div>
                      <dt>Movement</dt>
                      <dd>{counting ? view.movement : guide.label}</dd>
                    </div>
                    {view.metrics.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="notice mb-4">
                    Camera estimates only. Stay within a comfortable range.
                  </p>
                  <div className="flex gap-3">
                    <button className="primary grow" type="button" onClick={pauseOrResume}>
                      {paused ? <Play size={17} /> : <Pause size={17} />}
                      {paused ? "Resume" : "Pause"}
                    </button>
                    <button type="button" className="secondary grow" onClick={() => finish()}>
                      <Square size={15} />
                      End
                    </button>
                  </div>
                </>
              )}
              {camera && (
                <div className="flex items-center justify-between mt-3 gap-3">
                  <button
                    type="button"
                    className="help flex gap-2 items-center"
                    onClick={() => finish()}
                  >
                    <CameraOff size={17} />
                    Stop camera
                  </button>
                  {!setup && (
                    <button
                      type="button"
                      className="help flex gap-2 items-center"
                      onClick={() => {
                        if (canDiscard()) finish("", true);
                      }}
                    >
                      <RotateCcw size={16} />
                      Reset
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
      <div className="wrap">
        {props.voice ? (
          <WorkoutVoice
            key={exercise.id + session.arm}
            config={props.voice}
            initial={props.language}
            session={session}
            toggle={pauseOrResume}
          />
        ) : (
          !summary && (
            <p className="notice mt-4">
              {props.voiceNotice ?? "Voice is off."} Manual controls remain available.{" "}
              {props.recheckVoice && (
                <button type="button" className="recheck" onClick={props.recheckVoice}>
                  Check voice again
                </button>
              )}
            </p>
          )
        )}
        <Diagnostics
          key={`debug-${exercise.id}-${session.arm}-${!!camera}-${!!stopped}`}
          session={session}
          stopped={stopped}
        />
        {!summary && (
          <p className="safety">
            Stop if you feel pain, dizziness or unusual discomfort. Leaving training clears this
            session.
          </p>
        )}
      </div>
    </>
  );
}
