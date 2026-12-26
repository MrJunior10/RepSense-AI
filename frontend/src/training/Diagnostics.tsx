import { useState } from "react";
import { framingText } from "./framing";
import type { Session } from "./session";

// Explicit allowlist of locally derived scalars and application-owned labels only.
export function describe(session: Session) {
  const { analyzer: a, exercise, state } = session;
  const c = a.config;
  const angular = c.exercise !== "alternating_side_lunge";
  const thresholds =
    c.exercise === "bodyweight_squat"
      ? `Knee change ${c.depthDegrees}° · drop ${Math.round(100 * c.minDrop)}% of leg · return ${c.standingDegrees}°`
      : `Change ${c.peakChange}${angular ? "°" : " pp"} · travel ${(100 * c.peakTravel).toFixed(1)}% · return ${c.returnChange}${angular ? "°" : " pp"}`;
  const metrics = exercise
    .metrics(a.sample, a.lastSide)
    .map(([name, value]) => `${name} ${value}`)
    .join(" · ");
  const rows = [
    `RepSense 4.1 | ${exercise.name}${exercise.id === "bicep_curl" ? ` · ${session.arm} arm` : ""}`,
    `Session ${state.status} · ${state.reps}/${state.target} · interruptions ${state.interruptions}`,
    `Visibility ${framingText(session.framing)}`,
    `Calibration ${Math.round(a.progress * 100)}% · ${a.quality} · ${a.state}`,
    metrics,
    thresholds,
    `Hold ${c.calibrationMs} ms · recovery ${c.recoveryMs} ms · dwell ${c.dwellMs} ms · min rep ${c.minRepMs} ms`,
    `Last transition — ${session.lastTransition}`,
    `Last rejection — ${session.lastRejection || "None"}`,
    `Last tracking issue — ${session.lastIssue || "None"}`,
  ];
  if (a.progress === 1 && a.change !== undefined && a.travel !== undefined)
    rows.splice(
      5,
      0,
      `Current change ${Math.round(a.change)}${angular ? "°" : " pp"} · travel ${Math.round(100 * a.travel)}%`,
    );
  return rows.join("\n");
}

export function Diagnostics({ session, stopped }: { session: Session; stopped: string }) {
  const [open, show] = useState(false);
  const [report, setReport] = useState("");
  const [status, setStatus] = useState("");
  const snapshot = open ? stopped || describe(session) : "";
  async function copy() {
    setReport(snapshot);
    try {
      await navigator.clipboard.writeText(snapshot);
      setStatus("Snapshot copied.");
    } catch {
      setStatus("Select the snapshot below and copy it manually.");
    }
  }
  return (
    <details className="diagnostics" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Local diagnostics</summary>
      {open && (
        <div>
          <p>
            Detection settings are for debugging. Never force the range shown. No media or
            coordinates are included.
          </p>
          {stopped && <p>Last sample before camera stop</p>}
          <pre>{snapshot}</pre>
          <button type="button" className="voice-btn" onClick={copy}>
            Copy diagnostic snapshot
          </button>
          <p role="status">{status}</p>
          {report && (
            <textarea
              aria-label="Diagnostic snapshot"
              readOnly
              value={report}
              onFocus={(e) => e.currentTarget.select()}
            />
          )}
        </div>
      )}
    </details>
  );
}
