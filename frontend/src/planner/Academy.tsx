import { Headphones } from "lucide-react";
import { useEffect, useState } from "react";
import type { Connection } from "../api";
import { type Move, names } from "./journal";
import tutorials from "./tutorials.json";
import { useJob } from "./useJob";
import "./jobs.css";

export type Lesson = keyof typeof tutorials;
export function lessonFor(move: Move): move is Lesson {
  return Object.hasOwn(tutorials, move);
}
export function Academy({
  mode,
  lesson = "heel",
  onLesson,
}: {
  mode: Connection;
  lesson?: Lesson;
  onLesson?: (l: Lesson) => void;
}) {
  const job = useJob(mode, "dub");
  const [target, setTarget] = useState<"hi" | "ta">("hi");
  const [consent, confirm] = useState<Connection | null>(null);
  const [output, setOutput] = useState<string>("");
  const [failed, fail] = useState(false);
  const title = names[lesson];
  const tutorial = tutorials[lesson];
  const [captions, setCaptions] = useState("");
  useEffect(() => {
    if (!output) return;
    const cue = `WEBVTT\n\n00:00:00.000 --> 00:00:30.000\n${tutorial.script}\n`;
    const url = URL.createObjectURL(new Blob([cue], { type: "text/vtt" }));
    setCaptions(url);
    return () => URL.revokeObjectURL(url);
  }, [output, tutorial]);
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
    <div className="job-panel">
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
        <p>
          <Headphones size={16} aria-hidden="true" /> {title} · English source · under 8 seconds
        </p>
        <blockquote>{tutorial.script}</blockquote>
        <label>
          Dub language
          <select
            value={target}
            onChange={(e) => {
              reset();
              setTarget(e.target.value as "hi" | "ta");
            }}
          >
            <option value="hi">Hindi · हिन्दी</option>
            <option value="ta">Tamil · தமிழ்</option>
          </select>
        </label>
        {mode === "live" ? (
          <p>
            Sarvam receives this synthetic tutorial for one preset voice dub. Cloning off. Estimated
            up to ₹5.34 at ₹40/min before taxes. Check API access, rights, retention and balance
            separately from Studio credits.
          </p>
        ) : (
          <p>
            Mock preview · English synthetic voice with an authored sample caption. No translation
            service or dubbing runs.
          </p>
        )}
        {!output && (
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
      {output && (
        <>
          <b>{mode === "mock" ? "English demo · sample caption below" : "Dubbed audio"}</b>
          <audio controls aria-label={title} src={output} onError={() => fail(true)}>
            <track
              kind="captions"
              srcLang="en"
              label="Original English script"
              src={captions || undefined}
            />
          </audio>
          {failed && <p role="alert">Playback unavailable. Download the WAV to check it.</p>}
          {mode === "mock" && <p lang={target}>{tutorial[target]}</p>}
          <a href={output} download={lesson + (mode === "mock" ? "-english-demo.wav" : "-dub.wav")}>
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
