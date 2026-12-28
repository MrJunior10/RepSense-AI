import { ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useMotion } from "../motion";
import { curlExercise, exercises } from "./exercises";
import { sample } from "./poses";
import { render } from "./renderGuide";
import type { ExerciseId, Side } from "./types";
import "./guide.css";

export function SetupExample({ id, arm }: { id: ExerciseId; arm: Side }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const { visible, limited } = useMotion(canvas);
  const position = useRef(0);
  const [playing, play] = useState(true);
  const [step, select] = useState(0);
  const [revision, reset] = useState({ target: 0 });
  const lunge = id === "alternating_side_lunge";
  const exercise = id === "bicep_curl" ? curlExercise(arm) : exercises[id];
  const phases = lunge
    ? ["Center", "Shift", "Shift & bend", "Recenter"]
    : id === "bicep_curl"
      ? ["Arm down", "Curl", "Arm bent", "Lower"]
      : id === "push_up"
        ? ["Top", "Lower", "Low", "Press up"]
        : ["Standing", "Lower", "Sit back", "Rise"];
  useEffect(() => {
    const el = canvas.current;
    if (!el || !visible) return;
    if (limited) position.current = revision.target;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    // Size the drawing buffer once per playback, never per animation frame.
    const width = Math.min(
      960,
      Math.max(
        640,
        8 * Math.ceil((el.clientWidth * Math.min(window.devicePixelRatio || 1, 2)) / 8),
      ),
    );
    if (el.width !== width) {
      el.width = width;
      el.height = (width * 5) / 8;
    }
    ctx.setTransform(width / 640, 0, 0, width / 640, 0, 0);
    let drawn = Number.NaN;
    const duration = lunge ? 8000 : 4200;
    let frame = 0,
      last = 0,
      previous = -1;
    function paint() {
      if (!ctx) return;
      const t = position.current;
      const pose = sample(id, t);
      if (pose.amount !== drawn) {
        render(ctx, id, arm, pose.amount, pose.step === 3);
        drawn = pose.amount;
      }
      if (indicator.current) indicator.current.style.transform = `scaleX(${t})`;
      const index = t >= 1 ? 4 : pose.step;
      if (index !== previous) {
        previous = index;
        select(index);
      }
    }
    function tick(now: number) {
      if (!last) last = now;
      if (now - last >= 30) {
        position.current = Math.min(1, position.current + Math.min(80, now - last) / duration);
        last = now;
        paint();
      }
      if (position.current === 1) {
        play(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    paint();
    if (playing && !limited) frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, visible, limited, revision, id, arm, lunge]);
  function jump(t: number) {
    position.current = t;
    reset({ target: t });
    play(!limited && t === 0);
  }
  const done = step === 4;
  return (
    <div className="motion-guide">
      <canvas
        className="guide-frame"
        ref={canvas}
        width="960"
        height="600"
        role="img"
        aria-label={`${exercise.name} illustration. ${exercise.description} ${exercise.setup}`}
      />
      <div className="guide-controls">
        <div className="guide-progress">
          <span ref={indicator} />
        </div>
        <span>
          <small>{id === "bicep_curl" ? `${arm} arm` : exercise.view}</small>
          <strong>{done ? "Complete" : phases[step]}</strong>
        </span>
        {limited ? (
          <button
            type="button"
            onClick={() => {
              const n = lunge ? 4 : 2;
              jump(
                position.current >= 1 ? 0 : Math.min(1, (Math.floor(position.current * n) + 1) / n),
              );
            }}
          >
            Next pose <ChevronRight size={16} />
          </button>
        ) : (
          !done && (
            <button type="button" onClick={() => play(!playing)}>
              {playing ? <Pause size={16} /> : <Play size={16} />} {playing ? "Pause" : "Play"}
            </button>
          )
        )}
        <button type="button" onClick={() => jump(0)}>
          <RotateCcw size={16} /> Replay
        </button>
      </div>
    </div>
  );
}
