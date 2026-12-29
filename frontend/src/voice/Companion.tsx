import { AudioLines, Mic, MicOff, PhoneOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type Connection, languages } from "../api";
import { useMotion } from "../motion";
import { type AgentLanguage, agentLanguages, companion, type Session } from "./agentSession";

const sampleOpening: Record<AgentLanguage, string> = {
  English: "Which days could work for you this week?",
  Hindi: "इस हफ़्ते आप किन दिनों में समय निकाल सकते हैं?",
  Bengali: "এই সপ্তাহে কোন কোন দিন আপনি সময় বের করতে পারবেন?",
  Gujarati: "આ અઠવાડિયે તમે કયા દિવસોમાં સમય કાઢી શકશો?",
  Kannada: "ಈ ವಾರ ಯಾವ ದಿನಗಳಲ್ಲಿ ನಿಮಗೆ ಸಮಯ ಸಿಗುತ್ತದೆ?",
  Malayalam: "ഈ ആഴ്ച ഏതൊക്കെ ദിവസങ്ങളിൽ നിങ്ങൾക്ക് സമയം കിട്ടും?",
  Marathi: "या आठवड्यात तुम्ही कोणत्या दिवशी वेळ काढू शकता?",
  Odia: "ଏହି ସପ୍ତାହରେ ଆପଣ କେଉଁ କେଉଁ ଦିନ ସମୟ ବାହାର କରିପାରିବେ?",
  Punjabi: "ਇਸ ਹਫ਼ਤੇ ਤੁਸੀਂ ਕਿਹੜੇ ਦਿਨ ਸਮਾਂ ਕੱਢ ਸਕਦੇ ਹੋ?",
  Tamil: "இந்த வாரம் எந்த நாட்களில் உங்களுக்கு நேரம் கிடைக்கும்?",
  Telugu: "ఈ వారం మీకు ఏయే రోజుల్లో సమయం దొరుకుతుంది?",
};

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
  const [language, choose] = useState<AgentLanguage>("English");
  const [consent, agree] = useState(false);
  const [status, show] = useState("");
  const [remaining, seconds] = useState(0);
  const [muted, mute] = useState(false);
  const session = useRef<Session | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const channel = useRef<HTMLDivElement>(null);
  const { animate } = useMotion(channel);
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
    if (document.hidden || session.current || !consent || !(mock || (mode === "live" && enabled)))
      return;
    agree(false);
    mute(false);
    const end = performance.now() + 45000;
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
      const left = Math.ceil((end - performance.now()) / 1000);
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
      <div
        ref={channel}
        className="companion-dial"
        aria-hidden="true"
        data-moving={animate}
        data-link={
          !active
            ? status
              ? "finished"
              : "ready"
            : muted
              ? "muted"
              : mock
                ? "demo"
                : status.startsWith("Listening")
                  ? "receive"
                  : status.startsWith("Speaking")
                    ? "emit"
                    : "connecting"
        }
      >
        <svg aria-hidden="true" viewBox="0 0 220 220" fill="none" stroke="currentColor">
          <circle
            cx="110"
            cy="110"
            r="106"
            pathLength="90"
            strokeDasharray=".2 .8"
            strokeWidth="4"
            opacity=".55"
          />
          <circle cx="110" cy="110" r="97" strokeWidth="4" opacity=".13" />
          <circle
            className="time-arc"
            cx="110"
            cy="110"
            r="97"
            strokeWidth="4"
            pathLength="45"
            transform="rotate(-90 110 110)"
            strokeDasharray="45"
            strokeDashoffset={45 - remaining}
          />
          <circle cx="110" cy="110" r="76" strokeDasharray="40 12 7 12" opacity=".45" />
        </svg>
        {active && (
          <span className="dial-hand" style={{ transform: `rotate(${(remaining - 45) * 8}deg)` }} />
        )}
        <span className="wavefront" />
        <span className="wavefront echo" />
        <span className="carrier">
          {muted ? (
            <MicOff size={32} />
          ) : (
            [10, 18, 28, 19, 40, 56, 32, 20, 38, 17, 9].map((height, i) => (
              <i key={height} style={{ height: `${height}%`, animationDelay: `${-i * 80}ms` }} />
            ))
          )}
        </span>
        <b>{active ? `00:${String(remaining).padStart(2, "0")}` : status ? "CLOSED" : "45 SEC"}</b>
      </div>
      {!active && (
        <p>
          Talk through your schedule, ask about a movement or reflect on your week. Up to 45
          seconds. No camera, plan changes or saved transcript in RepSense.
        </p>
      )}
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
                agree(false);
                const name = e.currentTarget.value;
                if (Object.hasOwn(agentLanguages, name)) choose(name as AgentLanguage);
              }}
            >
              {Object.entries(agentLanguages).map(([name, code]) => (
                <option key={name} value={name} lang={code}>
                  {languages[code]}
                </option>
              ))}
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
        {active && muted
          ? mock
            ? "Demo muted"
            : status.startsWith("Speaking")
              ? "Speaking · microphone muted"
              : "Microphone muted"
          : status}
      </p>
      {active && (
        <>
          <progress
            className="sr-only"
            aria-label="Session seconds remaining"
            max={45}
            value={remaining}
          />

          {mock && (
            <p>
              Sample opening ·{" "}
              <span lang={agentLanguages[language]}>{sampleOpening[language]}</span>
            </p>
          )}
          <div className="call-controls">
            <button
              type="button"
              aria-pressed={muted}
              disabled={!mock && !status.startsWith("Listening") && !status.startsWith("Speaking")}
              onClick={() => {
                session.current?.mute(!muted);
                mute(!muted);
              }}
            >
              {muted ? <Mic size={17} /> : <MicOff size={17} />}
              {muted ? "Unmute" : "Mute"}
            </button>
            <button type="button" className="coach-link" onClick={() => session.current?.stop()}>
              <PhoneOff size={17} /> End session
            </button>
          </div>
        </>
      )}
    </details>
  );
}
