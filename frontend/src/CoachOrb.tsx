import { memo, useEffect, useRef } from "react";
import type { View } from "./voice/discussion";

// Geometry is constant. Only the session state drives color and motion.
const strands = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * Math.PI * 2;
  const x = 42 + Math.sin(a) * 29;
  const y = 62 + Math.cos(a) * 18;
  return (
    <ellipse
      key={a}
      cx={96 + 9 * Math.cos(a)}
      cy="96"
      rx={x}
      ry={y}
      transform={`rotate(${i * 10} 96 96)`}
    />
  );
});
export const CoachOrb = memo(function CoachOrb({ state = "Idle" }: { state?: View["state"] }) {
  const host = useRef<HTMLSpanElement>(null);
  const animated = [
    "Listening",
    "Transcribing",
    "Thinking",
    "Preparing audio",
    "Speaking",
    "Playing tone",
  ].includes(state);
  useEffect(() => {
    const el = host.current;
    if (!el || !animated || !("IntersectionObserver" in window)) return;
    let visible = false;
    const sync = () => {
      el.dataset.visible = String(!document.hidden && visible);
    };
    const watcher = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    });
    watcher.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", sync);
      delete el.dataset.visible;
    };
  }, [animated]);
  return (
    <span ref={host} className="coach-orb" data-state={state} aria-hidden="true">
      <svg
        aria-hidden="true"
        viewBox="0 0 192 192"
        stroke="currentColor"
        strokeWidth=".85"
        fill="none"
      >
        <circle cx="96" cy="96" r="94" strokeDasharray="1 5.15" opacity=".55" />
        <circle cx="96" cy="96" r="88" opacity=".23" />
        <g>{strands}</g>
        <g opacity=".65" strokeWidth=".6">
          {strands}
        </g>
      </svg>
      <i />
    </span>
  );
});
