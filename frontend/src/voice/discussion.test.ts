import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Exchange } from "../api";
import { Discussion, initial } from "./discussion";
import { browserAudio, type DiscussionAudio, Endpoint } from "./discussionAudio";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const frame = (n = 0) => new Int16Array(640).fill(n);
const flush = () => vi.advanceTimersByTimeAsync(1);
const clip = new Blob(["unused"]);

test("voice endpoint requires sustained variation and 640 ms of trailing quiet", () => {
  const detector = new Endpoint();
  for (const x of [
    ...Array(30).fill(0),
    3000,
    ...Array(20).fill(0),
    ...Array(20).fill(3300),
    ...Array(20).fill(0),
  ])
    expect(detector.frame(frame(x))).toBeUndefined();
  for (const x of [1200, 3600, 5000, 0, 1250, 5000, ...Array(15).fill(0)])
    expect(detector.frame(frame(x))).toBeUndefined();
  const wav = detector.frame(frame());
  expect(wav?.type).toBe("audio/wav");
  expect(wav?.size).toBe(44 + 1280 * (4 + 6 + 3));
});

test("overlong utterance rejected instead of sending a partial recording", () => {
  const detector = new Endpoint();
  for (let i = 0; i < 150; i++) expect(detector.frame(frame(i % 2 ? 2000 : 9000))).toBeUndefined();
  expect(() => detector.frame(frame(5000))).toThrow("Nothing sent");
});

test("longer consented response tolerates a short pause and keeps a bounded tail", () => {
  const onset = vi.fn();
  const detector = new Endpoint(10, onset);
  for (let i = 0; i < 210; i++)
    expect(detector.frame(frame(i > 80 && i < 100 ? 0 : i % 2 ? 2200 : 7000))).toBeUndefined();
  for (let i = 0; i < 21; i++) expect(detector.frame(frame())).toBeUndefined();
  expect(detector.frame(frame())?.size).toBe(44 + 213 * 1280);
  expect(onset).toHaveBeenCalledOnce();
});

function harness(discussion?: import("./api").Limits) {
  let onset = () => {};
  let view = initial;
  const states: string[] = [];
  const saved: Exchange[] = [];
  let capture: (clip: Blob) => void = () => {};
  let disconnect: () => void = () => {};
  const open = vi.fn<DiscussionAudio["open"]>(async (_, failed) => {
    disconnect = failed;
  });
  const play = vi.fn<DiscussionAudio["play"]>(async (_, __, started) => {
    started();
  });
  const stop = vi.fn(),
    close = vi.fn();
  const config = { mode: "live" as const, model: "test", speaker: "test", discussion };
  const session = new Discussion(
    config,
    "en",
    [],
    {
      show: (v) => {
        view = v;
        states.push(v.state);
      },
      append: (pair) => saved.push(pair),
      remove: () => saved.pop(),
    },
    {
      open,
      play,
      stop,
      close,
      listen: (next, _, __, started) => {
        if (started) onset = started;
        capture = next;
      },
    },
  );
  const calls = vi.fn(async (path: string, _options: RequestInit) => {
    const common = { language: "en", mode: "live" };
    if (path === "/api/voice/transcribe" || path === "/api/voice/discussion")
      return Response.json({ ...common, transcript: "Squat form" });
    if (path === "/api/coach") return Response.json({ ...common, answer: "Move slowly." });
    if (path === "/api/voice/synthesize")
      return new Response(new Uint8Array(90), {
        headers: { "X-RepSense-Mode": "live", "Content-Type": "audio/wav" },
      });
    throw Error("forbidden");
  });
  vi.stubGlobal("fetch", calls);
  return {
    session,
    open,
    play,
    stop,
    close,
    calls,
    states,
    saved,
    get view() {
      return view;
    },
    get onset() {
      return onset;
    },
    get send() {
      return capture;
    },
    get disconnect() {
      return disconnect;
    },
  };
}

test("consent gates audio, silence times out without any submission", async () => {
  const h = harness();
  await h.session.start(false);
  expect(h.open).not.toHaveBeenCalled();
  await h.session.start(true);
  await h.session.start(true);
  expect(h.open).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(15000);
  expect(h.close).toHaveBeenCalledOnce();
  expect(h.calls).not.toHaveBeenCalled();
  expect(h.view.state).toBe("Error");
});

test("one automatic request per stage, no stale microphone events during playback, resume only on end", async () => {
  const h = harness();
  let finish = () => {};
  h.play.mockImplementationOnce(
    (_, __, start) =>
      new Promise((resolve) => {
        finish = resolve;
        start();
      }),
  );
  await h.session.start(true);
  const stale = h.send;
  stale(clip);
  stale(clip);
  await flush();
  expect(h.states).toEqual([
    "Requesting microphone",
    "Listening",
    "Transcribing",
    "Thinking",
    "Preparing audio",
    "Speaking",
  ]);
  expect(h.calls.mock.calls.map(([p]) => p)).toEqual([
    "/api/voice/transcribe",
    "/api/coach",
    "/api/voice/synthesize",
  ]);
  expect(h.stop).toHaveBeenCalledTimes(2);
  stale(clip);
  finish();
  await flush();
  expect(h.view.state).toBe("Listening");
  stale(clip);
  h.send(clip);
  await flush();
  expect(h.calls).toHaveBeenCalledTimes(6);
  expect(JSON.parse(String(h.calls.mock.calls[4]?.[1].body)).history).toEqual(h.saved.slice(0, 1));
  h.session.end();
});

test("replace a spoken pair and send only corrected context on the next turn", async () => {
  const h = harness();
  await h.session.start(true);
  h.send(clip);
  await flush();
  expect(h.saved).toHaveLength(1);
  h.session.correct();
  h.session.correct();
  expect(h.saved).toHaveLength(0);
  expect(h.view.state).toBe("Correcting");
  h.session.submit("  ");
  h.session.submit("Warm up");
  h.session.submit("Duplicate");
  await flush();
  expect(h.view.state).toBe("Listening");
  expect(h.calls.mock.calls[3]?.[0]).toBe("/api/coach");
  expect(JSON.parse(String(h.calls.mock.calls[3]?.[1].body)).history).toBeUndefined();
  h.send(clip);
  await flush();
  expect(JSON.parse(String(h.calls.mock.calls[6]?.[1].body)).history).toEqual([
    { question: "Warm up", answer: "Move slowly." },
  ]);
  h.session.end();
});

test("correction during thinking aborts and ignores late provider completion", async () => {
  const h = harness();
  let finish = (_: Response) => {};
  h.calls
    .mockResolvedValueOnce(Response.json({ mode: "live", language: "en", transcript: "wrong" }))
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
  await h.session.start(true);
  h.send(clip);
  await flush();
  expect(h.view.question).toBe("wrong");
  h.session.correct();
  expect(h.calls.mock.calls[1]?.[1].signal?.aborted).toBe(true);
  h.session.submit("corrected");
  await flush();
  finish(Response.json({ mode: "live", language: "en", answer: "obsolete" }));
  await flush();
  expect(h.saved).toEqual([{ question: "corrected", answer: "Move slowly." }]);
  expect(h.play).toHaveBeenCalledOnce();
  h.session.end();
});

test("interrupt stops playback, mute discards capture and end is final", async () => {
  const h = harness();
  let finish = () => {};
  h.play.mockImplementationOnce(
    (_, __, start) =>
      new Promise((resolve) => {
        finish = resolve;
        start();
      }),
  );
  await h.session.start(true);
  h.send(clip);
  await flush();
  h.session.pause();
  expect(h.play.mock.calls[0]?.[1].aborted).toBe(true);
  finish();
  await flush();
  expect(h.view.state).toBe("Paused");
  h.session.resume();
  const old = h.send;
  h.session.pause();
  old(clip);
  h.session.resume();
  h.session.end();
  h.send(clip);
  h.session.resume();
  h.session.end();
  expect(h.view.state).toBe("Ended");
  expect(h.close).toHaveBeenCalledOnce();
  expect(h.calls).toHaveBeenCalledTimes(3);
});

test("bounded requests include edits", async () => {
  const h = harness();
  await h.session.start(true);
  h.send(clip);
  await flush();
  h.session.correct();
  h.session.submit("Warm up");
  await flush();
  for (let i = 0; i < 4; i++) {
    h.send(clip);
    await flush();
  }
  expect(h.saved).toHaveLength(3);
  expect(h.calls).toHaveBeenCalledTimes(11);
  expect(h.view.state).toBe("Ended");
  expect(h.close).toHaveBeenCalledOnce();
});

test("session deadline applies even while paused", async () => {
  const h = harness();
  await h.session.start(true);
  h.session.pause();
  await vi.advanceTimersByTimeAsync(120000);
  expect(h.view.state).toBe("Ended");
  expect(h.close).toHaveBeenCalledOnce();
});

test.each(["denied", "disconnect", "empty", "network", "timeout", "playback"])(
  "fail closed without retry on %s",
  async (fault) => {
    const h = harness();
    if (fault === "denied")
      h.open.mockRejectedValueOnce(new DOMException("private", "NotAllowedError"));
    if (fault === "empty")
      h.calls.mockResolvedValueOnce(
        Response.json({ mode: "live", language: "en", transcript: "..." }),
      );
    if (fault === "network") h.calls.mockRejectedValueOnce(Error("private"));
    if (fault === "timeout") h.calls.mockImplementationOnce(() => new Promise(() => {}));
    if (fault === "playback") h.play.mockRejectedValueOnce(Error("private"));
    await h.session.start(true);
    if (fault === "disconnect") h.disconnect();
    else h.send(clip);
    await vi.advanceTimersByTimeAsync(21000);
    expect(h.view.state).toBe("Error");
    expect(h.view.message).not.toContain("private");
    expect(h.close).toHaveBeenCalledOnce();
    expect(h.calls).toHaveBeenCalledTimes(
      fault === "denied" || fault === "disconnect" ? 0 : fault === "playback" ? 3 : 1,
    );
  },
);

test("late microphone grant after teardown stops every track", async () => {
  const audio = browserAudio();
  const stop = vi.fn(),
    close = vi.fn(async () => {});
  let grant = () => {};
  const getUserMedia = vi.fn(
    () =>
      new Promise((resolve) => {
        grant = () => resolve({ getTracks: () => [{ stop }] });
      }),
  );
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      sampleRate = 16000;
      audioWorklet = { addModule: async () => {} };
      resume = async () => {};
      close = close;
    },
  );
  const opening = audio.open(true, vi.fn());
  await flush();
  audio.close();
  grant();
  await opening;
  expect(stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

test("a full six seconds after a quiet lead-in fits the WAV contract", () => {
  const endpoint = new Endpoint();
  for (let i = 0; i < 10; i++) endpoint.frame(frame());
  for (let i = 0; i < 150; i++) endpoint.frame(frame(i % 2 ? 2100 : 4500));
  for (let i = 0; i < 15; i++) endpoint.frame(frame());
  expect(endpoint.frame(frame())?.size).toBe(192044);
});

test("late speech gets its phrase budget and a configured single turn stops after playback", async () => {
  const h = harness({ phrase: 10, silence: 25, seconds: 300, turns: 1 });
  await h.session.start(true);
  await vi.advanceTimersByTimeAsync(24000);
  h.onset();
  await vi.advanceTimersByTimeAsync(8000);
  expect(h.view.state).toBe("Listening");
  h.send(clip);
  await flush();
  expect(h.calls.mock.calls[0]?.[0]).toBe("/api/voice/discussion");
  expect(h.calls).toHaveBeenCalledTimes(3);
  expect(h.view.state).toBe("Ended");
  expect(h.close).toHaveBeenCalledOnce();
});
