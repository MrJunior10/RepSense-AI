import { AudioLines } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Connection } from "../api";
import { companion, type Session } from "./agentSession";

export function Companion({
  mode,
  onActive,
  enabled = false,
  setupNotice,
}: {
  enabled?: boolean;
  setupNotice?: string;
  mode: Connection;
  onActive: (on: boolean) => void;
}) {
  const [language, choose] = useState("English");
  const [consent, agree] = useState(false);
  const [status, show] = useState("");
  const [remaining, seconds] = useState(0);
  const [muted, mute] = useState(false);
  const session = useRef<Session | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const active = remaining > 0;
  const mock = mode === "mock";
  useEffect(() => {
    function stop() {
      session.current?.stop();
    }
    function hidden() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", stop);
      stop();
      clearInterval(timer.current);
    };
  }, []);
  function start() {
    if (session.current || !consent || !(mock || (mode === "live" && enabled))) return;
    agree(false);
    mute(false);
    const end = Date.now() + 45000;
    seconds(45);
    onActive(true);
    function finish(message: string) {
      clearInterval(timer.current);
      timer.current = undefined;
      show(message);
      seconds(0);
      mute(false);
      session.current = null;
      onActive(false);
    }
    timer.current = window.setInterval(() => {
      const left = Math.ceil((end - Date.now()) / 1000);
      if (left <= 0) session.current?.stop();
      else seconds(left);
    }, 500);
    if (mock) {
      show("Demo connected · no microphone");
      session.current = { stop: () => finish("Demo ended."), mute: () => {} };
    } else {
      const live = companion(language, show, finish);
      if (timer.current !== undefined) session.current = live;
    }
  }
  return (
    <details
      open
      className="panel job-panel week-review"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          agree(false);
          session.current?.stop();
        }
      }}
    >
      <summary>
        <AudioLines size={18} /> Fitness companion · {mock ? "demo controls" : "Voice Agents"}
      </summary>
      <div className="agent-channel" aria-hidden="true" data-open={active && !muted}>
        <AudioLines size={50} strokeWidth={1.3} />
      </div>
      <p>
        Talk through your schedule, ask about a movement or reflect on your week. Up to 45 seconds.
        No camera, plan changes or saved transcript in RepSense.
      </p>
      <p>
        {mock
          ? "Mock rehearsal only. No microphone, Sarvam connection or generated speech."
          : mode === "live" && !enabled
            ? setupNotice ||
              "Managed voice is disabled. Agent access and backend setup are required."
            : mode === "live"
              ? "Live · Continuous microphone audio goes through RepSense to Sarvam Voice Agents. Sarvam may retain audio and transcripts. A call uses credits (about ₹3.50 per minute, rounded up). Requires separate backend activation."
              : "Backend unavailable."}
      </p>
      {!active && (mock || enabled) && (
        <>
          <label>
            Starting language
            <select
              value={language}
              onChange={(e) => {
                choose(e.target.value);
                agree(false);
              }}
            >
              <option>English</option>
              <option value="Hindi">हिन्दी</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={consent} onChange={(e) => agree(e.target.checked)} />
            {mock
              ? " Rehearse the controls without audio."
              : " I agree to microphone streaming and one paid conversation."}
          </label>
          <button
            type="button"
            className="coach-link"
            disabled={!consent || !(mock || mode === "live")}
            onClick={start}
          >
            {mock ? "Start demo" : "Start conversation"}
          </button>
        </>
      )}
      <p role="status">
        {active &&
          !mock &&
          (status.startsWith("Listening") || status.startsWith("Speaking")) &&
          "Connected · "}
        {active && muted ? (mock ? "Demo muted" : "Microphone muted") : status}
      </p>
      {active && (
        <>
          <progress aria-label="Session seconds remaining" max={45} value={remaining} />
          <strong>{remaining}s remaining</strong>
          {mock && (
            <p>
              Sample opening ·{" "}
              {language === "Hindi"
                ? "इस हफ़्ते आप किन दिनों में समय निकाल सकते हैं?"
                : "Which days could work for you this week?"}
            </p>
          )}
          <div>
            <button
              type="button"
              aria-pressed={muted}
              disabled={!mock && !status.startsWith("Listening") && !status.startsWith("Speaking")}
              onClick={() => {
                session.current?.mute(!muted);
                mute(!muted);
              }}
            >
              {muted ? "Unmute" : "Mute"}
            </button>
            <button type="button" className="coach-link" onClick={() => session.current?.stop()}>
              End session
            </button>
          </div>
        </>
      )}
    </details>
  );
}
