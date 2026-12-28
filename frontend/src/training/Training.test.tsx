import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { coachWorkout, type Mode } from "../api";
import { openCamera } from "./camera";
import { curlPose, cycle, lungePose, pose, pushPose } from "./fixtures";
import { Training } from "./Training";

vi.mock("./camera", () => ({ openCamera: vi.fn() }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function setup(connection: Mode = "mock", withVoice = false, makePose = pose) {
  vi.useFakeTimers();
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const release = vi.fn();
  let feed: Parameters<typeof openCamera>[1];
  vi.mocked(openCamera).mockImplementation((_video, handlers) => {
    feed = handlers;
    handlers.status("Camera on");
    return release;
  });
  const app = render(
    <StrictMode>
      <Training
        language="en"
        home={vi.fn()}
        connection={connection}
        reconnect={vi.fn()}
        voice={withVoice ? { mode: connection, model: "mock", speaker: "test-tone" } : null}
      />
    </StrictMode>,
  );
  const frames = (values: number[]) =>
    act(() => {
      for (const bend of values) {
        vi.advanceTimersByTime(65);
        feed.frame(makePose(performance.now(), bend));
      }
      vi.advanceTimersByTime(100);
    });
  function start() {
    click("Start camera");
    click("Start workout");
    expect(screen.getByText("Cancel start")).toBeTruthy();
    frames(Array(24).fill(4));
    expect(screen.getByText("Pause")).toBeTruthy();
  }
  return { app, request, release, frames, start, feed: () => feed };
}

test("opt-in workout commands pause and resume the real session without LLM requests", async () => {
  const s = setup("mock", true);
  let transcript = "pause workout";
  s.request.mockImplementation(async (path: string) =>
    path === "/api/voice/sample"
      ? Response.json({ transcript, language: "en", mode: "mock" })
      : new Response("", { status: 503 }),
  );
  s.start();
  expect(s.request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("switch"));
  await act(async () => {
    click("Run sample");
  });
  expect(screen.getByText("Resume")).toBeTruthy();
  expect(screen.getByText("Workout paused.")).toBeTruthy();
  s.frames(cycle);
  transcript = "pause and resume";
  await act(async () => {
    click("Run sample");
  });
  expect(screen.getByText(/Command not recognized/)).toBeTruthy();
  expect(screen.getByText("Resume")).toBeTruthy();
  transcript = "resume";
  await act(async () => {
    click("Run sample");
  });
  expect(screen.getByText("Pause")).toBeTruthy();
  s.frames(Array(26).fill(4));
  s.frames(cycle);
  transcript = "how many reps left";
  await act(async () => {
    click("Run sample");
  });
  expect(screen.getByText("Reps remaining 9.")).toBeTruthy();
  transcript = "mute coach";
  await act(async () => {
    click("Run sample");
  });
  expect(screen.getByText("Unmute coach")).toBeTruthy();
  click("End");
  expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("1");
  expect(s.request.mock.calls.every(([path]) => path.startsWith("/api/voice/"))).toBe(true);
});

test("a late command cannot resume or modify an ended set", async () => {
  const s = setup("mock", true);
  s.start();
  click("Pause");
  fireEvent.click(screen.getByRole("switch"));
  const pending = Promise.withResolvers<Response>();
  s.request.mockReturnValueOnce(pending.promise);
  click("Run sample");
  click("End");
  expect(s.request.mock.calls[0]?.[1].signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve(Response.json({ transcript: "resume", language: "en", mode: "mock" }));
  });
  expect(screen.getByText("Session ended")).toBeTruthy();
  expect(screen.queryByText("Workout resumed.")).toBeNull();
  expect(s.release).toHaveBeenCalledOnce();
});

test("workout client strips additional media and landmark fields at serialization", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ mode: "mock", language: "en", answer: "Rest." }));
  vi.stubGlobal("fetch", request);
  const workout = {
    exercise: "bodyweight_squat" as const,
    reps: 0,
    target: 4,
    active_ms: 1200,
    interruptions: 1,
    mean_rep_ms: null,
    mean_knee_bend_deg: null,
  };
  const extra = { ...workout, frame: "private", video: "private", landmarks: [pose(0)] };
  await coachWorkout(extra, "en", "mock");
  expect(request).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledWith(
    "/api/coach",
    expect.objectContaining({
      body: JSON.stringify({ workout, language: "en", mode: "mock" }),
    }),
  );
});

test("setup separates body search, framing, bent stance, measured hold, ready and counting", () => {
  const s = setup();
  click("Start camera");
  expect(screen.getByText("Searching for body")).toBeTruthy();
  const cropped = pose(0);
  cropped.points[25] = undefined;
  act(() => {
    s.feed().frame(cropped);
    vi.advanceTimersByTime(100);
  });
  expect(screen.getByText(/Keep your knees and ankles visible/)).toBeTruthy();
  s.frames(Array(22).fill(85));
  expect(screen.getByText(/Stand naturally to calibrate/)).toBeTruthy();
  expect(screen.getByLabelText("Calibration").getAttribute("value")).toBe("0");
  s.frames(Array(12).fill(0));
  expect(screen.getByText("Calibrating")).toBeTruthy();
  expect(Number(screen.getByLabelText("Calibration").getAttribute("value"))).toBeGreaterThan(0);
  s.frames(Array(20).fill(0));
  expect(screen.getByText(/Calibration complete. Ready to begin/)).toBeTruthy();
  expect(screen.getByText(/Counting off/)).toBeTruthy();
  click("Start workout");
  expect(screen.getByText("Counting reps")).toBeTruthy();
  s.frames(cycle.slice(0, 15));
  expect(screen.getByText(/Return to standing/)).toBeTruthy();
  expect(s.request).not.toHaveBeenCalled();
});

test("GPU error offers a separate user-triggered CPU attempt", () => {
  const s = setup();
  click("Start camera");
  act(() => s.feed().failed("Pose inference stopped (worker GPU).", true));
  expect(s.release).toHaveBeenCalledOnce();
  expect(openCamera).toHaveBeenCalledOnce();
  click("Start camera with CPU");
  expect(s.feed().cpuOnly).toBe(true);
  expect(openCamera).toHaveBeenCalledTimes(2);
  expect(s.request).not.toHaveBeenCalled();
});

test("strict mode waits for permission action and unmount stops the one stream", () => {
  const s = setup();
  expect(openCamera).not.toHaveBeenCalled();
  expect(document.querySelector(".guide-frame")).toBeTruthy();
  click("Start camera");
  expect(document.querySelector(".guide-frame")).toBeNull();
  expect(openCamera).toHaveBeenCalledOnce();
  s.app.unmount();
  expect(s.release).toHaveBeenCalledOnce();
  expect(s.request).not.toHaveBeenCalled();
});

test("auto-end at target, explicit opt-in sends only aggregates and language, restart clears result", async () => {
  const s = setup();
  for (let i = 0; i < 9; i++) click("Decrease target");
  s.start();
  s.frames(cycle);
  expect(screen.getByText("Set complete")).toBeTruthy();
  expect(s.release).toHaveBeenCalledOnce();
  expect(s.request).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Session reply language"), { target: { value: "bn" } });
  s.request.mockResolvedValue(
    Response.json({ mode: "mock", language: "bn", answer: "<b>বিশ্রাম নিন।</b>" }),
  );
  await act(async () => {
    click("Get session coaching");
  });
  expect(s.request).toHaveBeenCalledOnce();
  const [url, init] = s.request.mock.calls[0] ?? [];
  expect(url).toBe("/api/coach");
  expect(JSON.parse(init.body)).toEqual({
    mode: "mock",
    language: "bn",
    workout: {
      exercise: "bodyweight_squat",
      reps: 1,
      target: 1,
      active_ms: expect.any(Number),
      interruptions: 0,
      mean_rep_ms: expect.any(Number),
      mean_knee_bend_deg: expect.any(Number),
    },
  });
  expect(screen.getByText("<b>বিশ্রাম নিন।</b>").children).toHaveLength(0);
  click("Restart");
  expect(screen.getByText("Start camera")).toBeTruthy();
  expect(screen.queryByText("Set complete")).toBeNull();
  expect(openCamera).toHaveBeenCalledOnce();
});

test("interruption, pause, recalibration and manual end retain only full cycles", () => {
  const s = setup();
  s.start();
  s.frames(cycle.slice(0, 15));
  act(() => {
    s.feed().interrupted();
    vi.advanceTimersByTime(150);
  });
  expect(screen.getByText(/Tracking lost\./)).toBeTruthy();
  click("Pause");
  s.frames(cycle);
  click("Resume");
  s.frames(Array(28).fill(4));
  s.frames(cycle);
  click("End");
  expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("1");
  expect(screen.getByText("Tracking interruptions").nextSibling?.textContent).toBe("1");
  expect(s.release).toHaveBeenCalledOnce();
  expect(s.request).not.toHaveBeenCalled();
});

test("failed live coaching keeps summary and never retries or leaks provider details", async () => {
  const s = setup("live");
  s.start();
  click("Stop camera");
  expect(screen.getByText(/No complete reps/)).toBeTruthy();
  s.request.mockResolvedValue(Response.json({ detail: "upstream information" }, { status: 502 }));
  await act(async () => {
    click("Get session coaching");
  });
  act(() => vi.advanceTimersByTime(60000));
  expect(screen.getByRole("alert").textContent).toContain("Coaching failed");
  expect(screen.queryByText(/upstream information/)).toBeNull();
  expect(s.request).toHaveBeenCalledOnce();
});

test("failure permits a fresh start, reset and background release camera", () => {
  const s = setup();
  click("Start camera");
  act(() => s.feed().failed("Camera disconnected."));
  click("Retry camera");
  click("Start workout");
  s.frames(Array(26).fill(4));
  click("Reset");
  expect(screen.queryByText("Session ended")).toBeNull();
  s.start();
  act(() => window.dispatchEvent(new Event("pagehide")));
  expect(s.release).toHaveBeenCalledTimes(3);
  expect(screen.getByText("Session ended")).toBeTruthy();
  expect(s.request).not.toHaveBeenCalled();
});

const exercises = [
  ["Push-up", "push_up", pushPose, "mean_elbow_bend_deg", "Elbow angle"],
  ["Bicep curl", "bicep_curl", curlPose, "mean_elbow_bend_deg", "Elbow angle"],
  [
    "Alternating side lunge",
    "alternating_side_lunge",
    lungePose,
    "mean_hip_shift_pct",
    "Hip offset",
  ],
] as const;

test.each(exercises)(
  "%s has a separate hold, safe pause, recovery and explicit aggregate coaching",
  async (name, id, makePose, metric, live) => {
    const s = setup("mock", true, makePose);
    click(name);
    expect(openCamera).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("true");
    s.start();
    expect(screen.getByText(live)).toBeTruthy();
    s.frames(cycle.slice(0, 14));
    click("Pause");
    click("Resume");
    expect(screen.getByText(/Counting off/)).toBeTruthy();
    s.frames(cycle.slice(14));
    s.frames(Array(25).fill(4));
    s.frames(cycle.slice(0, 14));
    act(() => {
      s.feed().interrupted();
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByText(live).nextSibling?.textContent).toBe("—");
    s.frames(cycle.slice(14));
    s.frames(Array(25).fill(4));
    expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("0");
    s.frames(cycle);
    expect(s.request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("switch"));
    s.request.mockImplementation(async (url: string) =>
      url === "/api/voice/sample"
        ? Response.json({ mode: "mock", language: "en", transcript: "how many reps left" })
        : new Response("", { status: 503 }),
    );
    await act(async () => {
      click("Run sample");
    });
    expect(screen.getByText("Reps remaining 9.")).toBeTruthy();
    click("End");
    expect(s.release).toHaveBeenCalledOnce();
    expect(screen.getByText(new RegExp(`${name} ·`))).toBeTruthy();
    expect(s.request.mock.calls.every(([url]) => url.startsWith("/api/voice/"))).toBe(true);
    s.request.mockResolvedValueOnce(
      Response.json({ mode: "mock", language: "en", answer: "Take a break." }),
    );
    await act(async () => {
      click("Get session coaching");
    });
    const [url, init] = s.request.mock.calls.at(-1) ?? [];
    expect(url).toBe("/api/coach");
    expect(JSON.parse(init.body)).toEqual({
      mode: "mock",
      language: "en",
      workout: {
        exercise: id,
        reps: 1,
        target: 10,
        active_ms: expect.any(Number),
        interruptions: 1,
        mean_rep_ms: expect.any(Number),
        [metric]: expect.any(Number),
      },
    });
    click("Restart");
    expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Start camera")).toBeTruthy();
  },
);
test("switching with reps requires consent and cancels pending commands and old camera callbacks", async () => {
  const s = setup("mock", true);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  s.start();
  s.frames(cycle);
  const old = s.feed();
  click("Push-up");
  expect(confirm).toHaveBeenCalledOnce();
  expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("1");
  click("Pause");
  click("Reset");
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(s.release).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("switch"));
  const pending = Promise.withResolvers<Response>();
  s.request.mockReturnValueOnce(pending.promise);
  click("Run sample");
  confirm.mockReturnValue(true);
  click("Bicep curl");
  expect(s.request.mock.calls[0]?.[1].signal.aborted).toBe(true);
  expect(s.release).toHaveBeenCalledOnce();
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  click("Start camera");
  click("Start workout");
  await act(async () => {
    pending.resolve(Response.json({ mode: "mock", language: "en", transcript: "resume" }));
    old.status("old camera");
    old.failed("old failure");
    old.interrupted();
    for (let i = 0; i < 30; i++) old.frame(pose(i * 100));
    vi.advanceTimersByTime(200);
  });
  expect(screen.queryByText(/old failure|old camera|Workout resumed/)).toBeNull();
  expect(screen.getByText("Cancel start")).toBeTruthy();
  expect(screen.getByLabelText("Calibration").getAttribute("value")).toBe("0");
  expect(s.release).toHaveBeenCalledOnce();
});

test("an armed switch clears start intent, a late coaching reply cannot affect a new set", async () => {
  const s = setup();
  click("Start camera");
  click("Start workout");
  click("Push-up");
  expect(s.release).toHaveBeenCalledOnce();
  click("Bodyweight squat");
  click("Start camera");
  s.frames(Array(24).fill(4));
  expect(screen.getByText("Start workout")).toBeTruthy();
  click("Start workout");
  click("End");
  const pending = Promise.withResolvers<Response>();
  s.request.mockReturnValueOnce(pending.promise);
  click("Get session coaching");
  click("Restart");
  click("Bicep curl");
  expect(s.request.mock.calls[0]?.[1].signal.aborted).toBe(true);
  await act(async () => {
    pending.resolve(Response.json({ mode: "mock", language: "en", answer: "Old set" }));
  });
  expect(screen.queryByText("Old set")).toBeNull();
  expect(screen.getByText("Start camera")).toBeTruthy();
});

test("the next lunge side survives pause and repeated returns do not count", () => {
  const s = setup("mock", false, lungePose);
  click("Alternating side lunge");
  s.start();
  s.frames(cycle);
  expect(screen.getByText("Right")).toBeTruthy();
  click("Pause");
  click("Resume");
  s.frames(Array(25).fill(4));
  s.frames(cycle);
  expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("1");
  s.frames(cycle.map((b) => -b));
  expect(screen.getByLabelText("Target completion").getAttribute("value")).toBe("2");
  expect(screen.getByText("Left")).toBeTruthy();
});

test.each(exercises)(
  "%s ends at the selected target even if speech is unavailable",
  async (name, _id, makePose) => {
    const s = setup("mock", true, makePose);
    click(name);
    for (let i = 0; i < 9; i++) click("Decrease target");
    s.request.mockResolvedValue(new Response("", { status: 503 }));
    fireEvent.click(screen.getByRole("switch"));
    s.start();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    s.frames(cycle);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(s.release).toHaveBeenCalledOnce();
    expect(screen.getByText("Set complete")).toBeTruthy();
    expect(s.request.mock.calls.map(([url]) => url)).toEqual([
      "/api/voice/synthesize",
      "/api/voice/synthesize",
    ]);
    expect(JSON.parse(s.request.mock.calls[1]?.[1].body).text).toBe(
      "Set complete. Take a comfortable rest.",
    );
  },
);

test.each(exercises)(
  "%s speaks a single specific start cue, cancels it on switch",
  (name, _id, makePose) => {
    const s = setup("mock", true, makePose);
    click(name);
    const pending = Promise.withResolvers<Response>();
    s.request.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("switch"));
    s.start();
    s.frames(cycle.slice(0, 14));
    expect(s.request).toHaveBeenCalledOnce();
    const [path, init] = s.request.mock.calls[0] ?? [];
    expect(path).toBe("/api/voice/synthesize");
    expect(JSON.parse(init.body).text).toContain(
      {
        "Push-up": "the top",
        "Bicep curl": "selected arm",
        "Alternating side lunge": "Alternate sides",
      }[name],
    );
    click("Bodyweight squat");
    expect(init.signal.aborted).toBe(true);
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  },
);

test("framing is separate from the push-up hold and stopped setup diagnostics are local", async () => {
  const s = setup("mock", false, pushPose);
  click("Push-up");
  click("Start camera");
  s.frames(Array(6).fill(85));
  expect(screen.getByText(/Check the side view at rest/)).toBeTruthy();
  expect(screen.getByText(/6\/6 visible/)).toBeTruthy();
  expect(screen.getByLabelText("Calibration").getAttribute("value")).toBe("0");
  click("Start workout");
  s.frames(Array(4).fill(4));
  expect(screen.getByText(/Counting off/)).toBeTruthy();
  const lost = pushPose(performance.now());
  lost.points[15] = undefined;
  act(() => {
    s.feed().frame(lost);
    vi.advanceTimersByTime(120);
  });
  expect(screen.getByText(/Move farther back.*wrist/)).toBeTruthy();
  click("Stop camera");
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  fireEvent.click(screen.getByText("Local diagnostics"));
  fireEvent(
    screen.getByText("Local diagnostics").parentElement as HTMLElement,
    new Event("toggle"),
  );
  await act(async () => {
    click("Copy diagnostic snapshot");
  });
  const output = writeText.mock.calls[0]?.[0];
  expect(output).toContain("missing wrist");
  expect(output).toContain("Push-up");
  expect(output).not.toMatch(/visibility":|points|audio|video|url|credential|\d{4,}\.\d+/i);
  expect(s.request).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Diagnostic snapshot")).toBeTruthy();
  click("Start camera");
  expect(screen.queryByLabelText("Diagnostic snapshot")).toBeNull();
  expect(screen.queryByText(/Snapshot copied/)).toBeNull();
});

test("right arm uses only its own landmarks and keeps the selected side local", async () => {
  const s = setup("mock", false, (at, b) => {
    const f = curlPose(at, b);
    for (const i of [11, 13, 15]) {
      f.points[i + 1] = f.points[i];
      f.points[i] = undefined;
    }
    return f;
  });
  click("Bicep curl");
  click("Right arm");
  expect(screen.getByText(/Curl and lower your right arm/, { selector: "p" })).toBeTruthy();
  s.start();
  s.frames(cycle);
  expect(screen.getByText("right")).toBeTruthy();
  click("End");
  s.request.mockResolvedValue(Response.json({ answer: "Rest.", mode: "mock", language: "en" }));
  await act(async () => {
    click("Get session coaching");
  });
  const body = s.request.mock.calls[0]?.[1].body;
  expect(JSON.parse(body).workout).toMatchObject({ reps: 1, exercise: "bicep_curl" });
  expect(body).not.toMatch(/right|left|arm|diagnostic|landmark/i);
});
