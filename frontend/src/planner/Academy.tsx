import { GraduationCap, Headphones } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { reviewPrefix } from "../access";
import type { Connection, DubReadiness } from "../api";
import { type Move, names } from "./journal";
import tutorials from "./tutorials.json";
import { useJob } from "./useJob";
import "./jobs.css";

export type Lesson = keyof typeof tutorials;
const localPlayback =
  typeof document !== "undefined" && location.hostname === "127.0.0.1" && !reviewPrefix
    ? document.querySelector<HTMLMetaElement>('meta[name="repsense-local-playback"]')?.content
    : undefined;
export const recoveredLesson = !!localPlayback;
export function lessonFor(move: Move): move is Lesson {
  return Object.hasOwn(tutorials, move);
}
export function AcademyAction({
  lesson,
  open,
}: {
  lesson: Lesson;
  open: (lesson: Lesson) => void;
}) {
  return (
    <button
      type="button"
      className="secondary-action"
      aria-label={`View in Academy: ${names[lesson]}`}
      onClick={() => open(lesson)}
    >
      <GraduationCap size={17} aria-hidden="true" /> View in Academy
    </button>
  );
}

export function Academy({
  mode,
  lesson = "heel",
  onLesson,
  readiness = "off",
  toneOnly = false,
}: {
  mode: Connection;
  readiness?: DubReadiness;
  toneOnly?: boolean;
  lesson?: Lesson;
  onLesson?: (l: Lesson) => void;
}) {
  const tone = mode === "mock" && toneOnly;
  const job = useJob(mode, "dub");
  const allowed =
    !recoveredLesson &&
    (mode === "mock" ||
      (mode === "live" && (readiness === "pinned" || readiness === "sarvam-only")));
  const readinessLabel: Record<DubReadiness, string> = {
    off: "Dubbing is off on this backend. Original lessons remain available.",
    used: "The local dubbing allowance is spent. Check the existing job and charges before any new attempt.",
    invalid:
      "Storage configuration is invalid. Ask the operator to verify the exact host before submitting.",
    "sarvam-only": "Only signed Sarvam links are enabled. External storage links will be blocked.",
    pinned: "One additional storage host is configured. Provider access is unverified.",
  };
  const [target, setTarget] = useState<"hi" | "ta">("hi");
  const [consent, confirm] = useState<Connection | null>(null);
  const [output, setOutput] = useState<string>("");
  const original = useRef<HTMLAudioElement>(null);
  const dubbed = useRef<HTMLAudioElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [failed, fail] = useState(false);
  const title = names[lesson];
  const tutorial = tutorials[lesson];
  const [captions, setCaptions] = useState("");
  useEffect(() => {
    if (!recoveredLesson || lesson !== "press" || mode === "checking") return;
    const abort = new AbortController();
    fetch("/api/jobs/audio", {
      cache: "no-store",
      redirect: "error",
      mode: "same-origin",
      headers: { "X-RepSense-Playback": localPlayback ?? "" },
      signal: abort.signal,
    })
      .then(async (r) => {
        if (!r.ok || r.headers.get("content-type") !== "audio/wav") throw Error();
        const blob = await r.blob();
        if (blob.size < 44 || blob.size > 5_000_000) throw Error();
        if (!abort.signal.aborted) setOutput(URL.createObjectURL(blob));
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => abort.abort();
  }, [lesson, mode]);
  useEffect(() => {
    const cue = `WEBVTT\n\n00:00:00.000 --> 00:00:30.000\n${tutorial.script}\n`;
    const url = URL.createObjectURL(new Blob([cue], { type: "text/vtt" }));
    setCaptions(url);
    return () => URL.revokeObjectURL(url);
  }, [tutorial]);
  useEffect(
    () => () => {
      if (output) URL.revokeObjectURL(output);
    },
    [output],
  );
  function reset() {
    job.cancel();
    confirm(null);
    setOutput("");
    fail(false);
  }
  return (
    <div className="job-panel tutorial-player">
      <fieldset disabled={job.busy}>
        {onLesson && (
          <label>
            Beginner tutorial
            <select
              value={lesson}
              onChange={(e) => {
                reset();
                onLesson(e.target.value as Lesson);
              }}
            >
              {Object.keys(tutorials).map((k) => (
                <option key={k} value={k}>
                  {names[k as Lesson]}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="audio-title">
          <Headphones size={16} aria-hidden="true" /> {title} ·{" "}
          {tone ? "Text preview · test tone only" : "English source · under 8 seconds"}
        </p>
        <blockquote>{tutorial.script}</blockquote>
        <audio
          controls
          preload="metadata"
          ref={original}
          onPlay={() => dubbed.current?.pause()}
          aria-label={tone ? "Sample tone" : "Original English narration"}
          src={`${reviewPrefix}/api/academy/source/${lesson}`}
          onError={() => setUnavailable(true)}
        >
          <track kind="captions" srcLang="en" label="English" src={captions || undefined} />
        </audio>
        {unavailable && <p role="alert">Original narration unavailable. Read the script above.</p>}
        <label>
          Dub language
          <select
            value={target}
            disabled={recoveredLesson}
            onChange={(e) => {
              reset();
              setTarget(e.target.value as "hi" | "ta");
            }}
          >
            <option value="hi">Hindi · हिन्दी</option>
            <option value="ta">Tamil · தமிழ்</option>
          </select>
        </label>
        {recoveredLesson ? (
          <p>
            {lesson === "press"
              ? "Existing Hindi export · Local playback"
              : "Select Wall push-up to play the existing Hindi export."}
          </p>
        ) : mode === "live" ? (
          <p>
            Sarvam receives this synthetic tutorial for one preset voice dub. Cloning off. Estimated
            up to ₹5.34 at ₹40/min before taxes. Check API access, rights, retention and balance
            separately from Studio credits. Each submission counts toward the shared allowance.
            Leaving stops local checks only.
          </p>
        ) : (
          <p>
            Mock preview ·{" "}
            {tone
              ? "Narration pack absent. A test tone accompanies the script"
              : "English synthetic voice"}{" "}
            with an authored sample caption. No translation service or dubbing runs.
          </p>
        )}
        {mode === "live" && <p className="week-muted">{readinessLabel[readiness]}</p>}
        {allowed && !output && (
          <>
            <label>
              <input
                type="checkbox"
                checked={consent === mode}
                onChange={(e) => confirm(e.target.checked ? mode : null)}
              />{" "}
              {mode === "live"
                ? "I have rights to send this lesson and authorize one paid dub."
                : "Run the local lesson demo."}
            </label>
            <button
              type="button"
              className="coach-link"
              disabled={consent !== mode || !(mode === "live" || mode === "mock")}
              onClick={() => {
                if (consent !== mode) return;
                confirm(null);
                void job.start(JSON.stringify({ lesson, target: `${target}-IN` }), (blob) => {
                  if (!(blob instanceof Blob)) throw Error();
                  setOutput(URL.createObjectURL(blob));
                });
              }}
            >
              {mode === "live" ? "Generate dub" : "Generate sample"}
            </button>
          </>
        )}
      </fieldset>
      <p role="status">{job.status}</p>
      {recoveredLesson && failed && !output && <p role="alert">Recovered audio unavailable.</p>}
      {output && (
        <>
          <b>
            {tone
              ? "Test tone · sample caption below"
              : mode === "mock"
                ? "English demo · sample caption below"
                : "Dubbed audio"}
          </b>
          <audio
            controls
            ref={dubbed}
            onEnded={(event) => {
              if (recoveredLesson && event.currentTarget.played.length > 0)
                void fetch("/playback-ended", {
                  mode: "same-origin",
                  redirect: "error",
                  headers: { "X-RepSense-Playback": localPlayback ?? "" },
                }).catch(() => {});
            }}
            onPlay={() => original.current?.pause()}
            aria-label={title}
            src={output}
            onError={() => fail(true)}
          >
            <track
              kind="captions"
              srcLang="en"
              label="Original English script"
              src={captions || undefined}
            />
          </audio>
          {failed && (
            <p role="alert">
              Browser playback failed. Download the existing WAV to check it without submitting
              another job.
            </p>
          )}
          {mode === "mock" && <p lang={target}>{tutorial[target]}</p>}
          <a
            href={output}
            download={
              lesson + (tone ? "-tone.wav" : mode === "mock" ? "-english-demo.wav" : "-dub.wav")
            }
          >
            Download WAV
          </a>{" "}
          <button type="button" onClick={reset}>
            Discard audio
          </button>
        </>
      )}
      {job.busy && (
        <button type="button" onClick={reset}>
          Cancel locally
        </button>
      )}
      <p>Leaving stops local updates. Submitted jobs may still finish and incur charges.</p>
    </div>
  );
}
