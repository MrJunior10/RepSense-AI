import { memo, type RefObject, useEffect, useRef } from "react";
import { useMotion } from "../motion";
import type { Discussion, View } from "./discussion";

const phase = (state: View["state"]) => {
  switch (state) {
    case "Listening":
      return "receive";
    case "Playing tone":
    case "Speaking":
      return "emit";
    case "Transcribing":
    case "Preparing audio":
      return "focus";
    case "Thinking":
      return "scan";
    case "Paused":
    case "Correcting":
      return "hold";
    case "Error":
      return "fault";
    default:
      return "rest";
  }
};

// Twisted luminous filaments around a hollow lens. Geometry never changes per frame.
const filaments = Array.from({ length: 32 }, (_, i) => {
  const a = (i * Math.PI) / 16;
  return (
    <ellipse
      key={a}
      cx={128 + 10 * Math.sin(a)}
      cy="128"
      rx={58 + 9 * Math.cos(3 * a)}
      ry={37 + 13 * Math.sin(2 * a)}
      transform={`rotate(${i * 5.625} 128 128)`}
      opacity={0.24 + 0.15 * Math.cos(a)}
    />
  );
});
const dial = (
  <svg aria-hidden="true" viewBox="0 0 256 256" fill="none" stroke="currentColor">
    <circle
      cx="128"
      cy="128"
      r="123"
      strokeWidth="3"
      pathLength="180"
      strokeDasharray=".18 .82"
      opacity=".6"
    />
    <circle cx="128" cy="128" r="115" pathLength="100" strokeDasharray="15 2 5 3" opacity=".36" />
    <path
      d="M123 8h10l-5 6z M123 248h10l-5-6z M8 123v10l6-5z M248 123v10l-6-5z"
      fill="currentColor"
      stroke="none"
    />
    <circle cx="128" cy="128" r="77" opacity=".35" strokeDasharray="1 4" />
  </svg>
);
const orbit = (
  <svg aria-hidden="true" viewBox="0 0 256 256" fill="none" stroke="currentColor" className="rotor">
    <circle
      cx="128"
      cy="128"
      r="106"
      opacity=".65"
      pathLength="120"
      strokeDasharray="15 2 3 20"
      strokeWidth="2.5"
    />
    <circle cx="128" cy="128" r="99" opacity=".25" />
    <circle
      cx="128"
      cy="128"
      r="91"
      strokeWidth="6"
      pathLength="120"
      strokeDasharray=".35 .65"
      opacity=".4"
    />
    <circle cx="128" cy="128" r="87" strokeWidth="2" pathLength="120" strokeDasharray="24 36" />
    <circle cx="227" cy="128" r="3" fill="#fff" />
    <circle cx="29" cy="128" r="3" fill="#fff" />
  </svg>
);
const lens = (
  <svg aria-hidden="true" className="lens" viewBox="0 0 256 256" fill="none" stroke="currentColor">
    {filaments}
    <ellipse cx="128" cy="128" rx="111" ry="42" transform="rotate(-32 128 128)" opacity=".7" />
    <ellipse cx="128" cy="128" rx="111" ry="46" transform="rotate(-32 128 128)" opacity=".28" />
    <circle cx="222" cy="69" r="2.5" fill="white" />
  </svg>
);
export const IntelligenceCore = memo(function IntelligenceCore({
  state,
  session,
}: {
  state: View["state"];
  session: RefObject<Discussion | null>;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const { animate } = useMotion(root);
  const mode = phase(state);
  useEffect(() => {
    const el = light.current;
    if (!el || !animate || (mode !== "receive" && mode !== "emit")) return;
    let handle = 0,
      last = -100;
    function draw(now: number) {
      if (el && now - last >= 40) {
        last = now;
        const level = session.current?.level() ?? 0;
        el.style.transform = `scale(${1 + Math.min(0.75, level * 4)})`;
      }
      handle = requestAnimationFrame(draw);
    }
    handle = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(handle);
      el.style.removeProperty("transform");
    };
  }, [animate, mode, session]);
  return (
    <span
      ref={root}
      className="intelligence"
      data-state={state}
      data-phase={mode}
      data-moving={animate}
      aria-hidden="true"
    >
      {dial}
      {orbit}
      {lens}
      <span className="sweep" />
      <span className="wavefront" />
      <span className="wavefront echo" />
      <span className="nucleus" ref={light} />
    </span>
  );
});
