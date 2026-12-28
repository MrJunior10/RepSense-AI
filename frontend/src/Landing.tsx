import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  CalendarDays,
  Check,
  LockKeyhole,
  ScanLine,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoachOrb } from "./CoachOrb";
import tutorials from "./planner/tutorials.json";
import type { Page } from "./Shell";

const samples = {
  en: ["English", tutorials.roll.script],
  hi: ["हिन्दी", tutorials.roll.hi],
  ta: ["தமிழ்", tutorials.roll.ta],
};
const tours = [
  {
    title: "Plan around your day",
    icon: CalendarDays,
    page: "Workout Planner",
    text: "Choose your goal, available time and equipment. Adjust your week when plans change and log a session without a camera.",
  },
  {
    title: "Train with local vision",
    icon: ScanLine,
    page: "Live Training",
    text: "Frame your whole body, check your starting position and track supported movements. Video stays on this device. Review the count before you log it.",
  },
  {
    title: "Ask in your language",
    icon: AudioLines,
    page: "AI Coach",
    text: "Talk through a routine or type a follow-up. Choose from 11 reply languages. Live discussion sends speech and recent context to Sarvam only with consent.",
  },
] as const;
export function Landing({ go, status }: { go: (p: Page) => void; status: string }) {
  const [lang, change] = useState<keyof typeof samples>("en");
  const [tour, choose] = useState(1);
  const root = useRef<HTMLElement>(null);
  const hero = useRef<HTMLDivElement>(null);
  const explore = useRef<HTMLElement>(null);
  const privacy = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add("revealed");
            observer.unobserve(entry.target);
          }
      },
      { threshold: 0.06 },
    );
    for (const section of el.querySelectorAll("section")) observer.observe(section);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const target = hero.current;
    const light = target?.querySelector<HTMLElement>(".pool");
    if (!target || !light || !window.matchMedia) return;
    const media = matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)");
    let frame = 0;
    let last = 0;
    function move(e: PointerEvent) {
      if (!light || frame || !media.matches || document.hidden || e.timeStamp - last < 32) return;
      last = e.timeStamp;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!document.hidden)
          light.style.transform = `translate3d(${Math.round(e.clientX)}px,${Math.round(e.pageY)}px,0)`;
      });
    }
    if (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4) return;
    target.addEventListener("pointermove", move, { passive: true });
    return () => {
      target.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);
  function jump(section: HTMLElement | null) {
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth",
    });
  }
  const current = tours[tour] ?? tours[1];
  return (
    <main ref={root} className="launch">
      <div className="spotlight" ref={hero}>
        <div className="athlete" />
        <div className="pool" />
        <div className="track-marks" aria-hidden="true" />
        <nav aria-label="RepSense" className="mast">
          <div className="brand flex items-center">
            <img src="/mark.svg" alt="" width="37" height="32" />
            <span>
              RepSense <em>AI</em>
            </span>
          </div>
          <button type="button" onClick={() => jump(explore.current)}>
            How it works
          </button>
          <button type="button" onClick={() => jump(privacy.current)}>
            Privacy
          </button>
          <button type="button" className="enter" onClick={() => go("Overview")}>
            Workspace <ArrowUpRight size={17} />
          </button>
        </nav>
        <div className="lead">
          <p className="signal">Multilingual AI fitness coach</p>
          <h1>
            Every rep.
            <br />
            <span>Your voice.</span>
          </h1>
          <p>Plan your week. Track reps on your device. Talk to your AI coach in 11 languages.</p>
          <div className="launch-actions">
            <button className="primary" type="button" onClick={() => go("Overview")}>
              Get started <ArrowRight size={20} />
            </button>
            <button type="button" onClick={() => go("AI Coach")}>
              <AudioLines size={20} /> Meet AI Coach
            </button>
          </div>
          <small>
            {status} <span>·</span> Powered by Sarvam
          </small>
        </div>
        <aside className="cue" aria-label="Language preview">
          <CoachOrb />
          <div>
            <div className="signal">
              Sample cue <span> / Shoulder roll</span>
            </div>
            <p aria-live="polite" lang={lang}>
              {samples[lang][1]}
            </p>
            <div className="pills">
              {Object.entries(samples).map(([code, [label]]) => (
                <button
                  key={code}
                  lang={code}
                  type="button"
                  aria-pressed={lang === code}
                  onClick={() => change(code as keyof typeof samples)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>
        <button className="explore" type="button" onClick={() => jump(explore.current)}>
          <ArrowDown size={17} /> Explore RepSense
        </button>
      </div>
      <div className="ecosystem">
        <strong>Sarvam AI</strong>
        <span>
          105B <small>Coaching</small>
        </span>
        <span>
          Saaras <small>Listening</small>
        </span>
        <span>
          Bulbul <small>Voice</small>
        </span>
        <span>
          Prism <small>Adaptation</small>
        </span>
      </div>
      <section ref={explore} tabIndex={-1} className="tour">
        <div>
          <p className="signal">Inside RepSense</p>
          <h2>
            One routine.
            <br />
            Your rhythm.
          </h2>
          {tours.map(({ icon: Icon, title, text }, i) => (
            <div className="chapter" key={title}>
              <button type="button" aria-expanded={i === tour} onClick={() => choose(i)}>
                <Icon size={21} />
                {title}
                <ArrowRight size={17} />
              </button>
              {i === tour && <p>{text}</p>}
            </div>
          ))}
        </div>
        <div className="scene" key={current.page}>
          <span className="signal">Preview · {current.page}</span>
          {tour === 0 ? (
            <div className="example-plan">
              <b>Sample week</b>
              {["Monday / Lower body", "Wednesday / Mobility", "Friday / Upper body"].map((s) => (
                <p key={s}>
                  <CalendarDays size={20} />
                  {s}
                </p>
              ))}
            </div>
          ) : tour === 1 ? (
            <div className="frame-guide">
              <span>Squat · Side view</span>
            </div>
          ) : (
            <CoachOrb />
          )}
          <button type="button" className="primary" onClick={() => go(current.page)}>
            Open {current.page} <ArrowUpRight size={18} />
          </button>
        </div>
      </section>
      <section ref={privacy} tabIndex={-1} className="local-first">
        <p className="signal">
          <LockKeyhole size={16} /> Privacy by choice
        </p>
        <h2>You control what you share.</h2>
        <p>
          <Check /> Camera and microphone access are separate choices. Your camera feed stays in
          your browser.
        </p>
        <p>
          <Check /> Explore with sample replies in mock mode. Live coaching uses Sarvam 105B, with
          Saaras for speech recognition and Bulbul for playback.
        </p>
        <button type="button" className="enter" onClick={() => go("Settings & Privacy")}>
          Settings & privacy <ArrowUpRight size={18} />
        </button>
      </section>
    </main>
  );
}
