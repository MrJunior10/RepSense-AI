import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { companion } from "../voice/agentSession";
import { Companion } from "../voice/Companion";
import { initial } from "./journal";
import { Review, reviewPayload, WeeklyExport } from "./Review";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("Gemma reviews only on demand with the displayed schedule and no sheet text", async () => {
  const plan = initial.plan;
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      mode: "live",
      strengths: ["Even mix"],
      issues: ["Repeat"],
      suggestions: ["Consider a swap"],
    }),
  );
  vi.stubGlobal("fetch", fetch);
  render(<Review mode="live" enabled plan={plan} days={[0, 2, 4]} disabled={false} />);
  fireEvent.click(screen.getByText("Independent plan review"));
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Review plan"));
  await screen.findByText("Consider a swap");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[0]).toBe("/api/plan/review");
  const payload = JSON.parse(fetch.mock.calls[0]?.[1].body);
  expect(payload.sessions[2].moves.map((m: { exercise: string }) => m.exercise)).toEqual([
    plan.moves[2],
    plan.moves[1],
  ]);
  const sheet = plan.moves.map((exercise) => ({
    exercise,
    sets: 2,
    reps: 9,
    rest: 60,
    note: "Private note",
    equipment: "none",
    day: "Monday",
    minutes: 15,
  }));
  const request = reviewPayload({ ...plan, sheet }, [0, 3]);
  expect(JSON.stringify(request)).not.toContain("Private");
  expect(request.sessions[0]?.moves[0]).toMatchObject({
    sets: 2,
    reps: 9,
    rest: 60,
    sheetCue: true,
  });
});
test("untrusted response cannot create an action", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        mode: "mock",
        strengths: [],
        issues: [],
        suggestions: ["<script>"],
        apply: true,
      }),
    ),
  );
  render(<Review mode="mock" plan={initial.plan} days={[0, 2, 4]} disabled={false} />);
  fireEvent.click(screen.getByText("Independent plan review"));
  fireEvent.click(screen.getByText("Review plan"));
  await screen.findByRole("alert");
  expect(screen.queryByText("<script>")).toBeNull();
});
test("local weekly draft never reads journal or serializes dates and movements", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const reads = vi.spyOn(Storage.prototype, "getItem");
  const ui = render(
    <WeeklyExport
      log={[{ date: "2026-12-24", minutes: 11, moves: ["squat", "roll"], slot: 1 }]}
      planned={3}
    />,
  );
  fireEvent.click(screen.getByText("Weekly review for Cowork"));
  const data = () => JSON.parse(ui.container.querySelector("pre")?.textContent ?? "{}");
  expect(data()).toEqual({
    schema: "repsense.week.v1",
    fictional: false,
    currentPlannedSessions: 3,
    loggedSessions: 1,
    loggedMinutes: 11,
  });
  fireEvent.change(screen.getByLabelText("Optional reflection"), {
    target: { value: "Fictional" },
  });
  fireEvent.click(screen.getByLabelText("Include logged minutes"));
  expect(data().reflection).toBe("Fictional");
  expect(data().loggedMinutes).toBeUndefined();
  fireEvent.click(screen.getByText("Clear draft"));
  expect(data().reflection).toBeUndefined();
  expect(fetch).not.toHaveBeenCalled();
  expect(reads).not.toHaveBeenCalled();
});
test("mock rehearsal never requests audio or a session and ends on navigation", () => {
  const fetch = vi.fn(),
    onActive = vi.fn(),
    getUserMedia = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const ui = render(<Companion mode="mock" onActive={onActive} />);
  expect(screen.getByLabelText("Starting language").querySelectorAll("option")).toHaveLength(2);
  fireEvent.click(screen.getByLabelText(/Rehearse/));
  fireEvent.click(screen.getByText("Start demo"));
  fireEvent.click(screen.getByText("Mute"));
  expect(screen.getByText("Demo muted")).toBeTruthy();
  ui.unmount();
  expect(onActive).toHaveBeenLastCalledWith(false);
  expect(fetch).not.toHaveBeenCalled();
  expect(getUserMedia).not.toHaveBeenCalled();
});

function fakeDevices() {
  const sound = { start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
  const input = { connect: vi.fn(), disconnect: vi.fn() };
  const track = { enabled: true, stop: vi.fn() };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const send = vi.fn(),
    close = vi.fn();
  const port = {
    close: vi.fn(),
    onmessage: undefined as undefined | ((e: { data: ArrayBuffer }) => void),
  };
  class Socket {
    readyState = 1;
    bufferedAmount = 0;
    send = send;
    close = close;
    onopen?: () => void;
    onmessage?: (e: { data: string | ArrayBuffer }) => void;
    onclose?: () => void;
    constructor() {
      sockets.push(this);
    }
  }
  const sockets: Socket[] = [];
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = port;
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 16000;
      audioWorklet = { addModule: vi.fn() };
      resume = vi.fn();
      close = vi.fn().mockResolvedValue(null);
      currentTime = 0;
      createBuffer = () => ({ duration: 0.1, getChannelData: () => new Float32Array(1600) });
      createBufferSource = () => sound;
      createMediaStreamSource = () => input;
    },
  );
  const fetch = vi.fn().mockResolvedValue(Response.json({ ticket: "a".repeat(64), seconds: 45 }));
  vi.stubGlobal("fetch", fetch);
  return { input, sound, sockets, getUserMedia, track, fetch, stream, send, close, port };
}
test("gateway refusal never opens the microphone", async () => {
  const { getUserMedia, fetch } = fakeDevices();
  fetch.mockResolvedValue(Response.json({}, { status: 503 }));
  const done = vi.fn();
  companion("English", vi.fn(), done);
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(getUserMedia).not.toHaveBeenCalled();
});
test("synthetic live transport mutes PCM, stops on disconnect, and does not reconnect", async () => {
  const { sockets, fetch, track, send, close, port } = fakeDevices();
  const done = vi.fn();
  const session = companion("Hindi", vi.fn(), done);
  await waitFor(() => expect(sockets).toHaveLength(1));
  const ws = sockets[0];
  ws?.onopen?.();
  expect(send).toHaveBeenCalledWith("a".repeat(64));
  ws?.onmessage?.({ data: "listening" });
  session.mute(true);
  expect(track.enabled).toBe(false);
  port.onmessage?.({ data: new Uint8Array(1280).fill(1).buffer });
  expect(new Uint8Array(send.mock.calls[1]?.[0]).some(Boolean)).toBe(false);
  session.mute(false);
  expect(track.enabled).toBe(true);
  ws?.onclose?.();
  session.stop();
  expect(close).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(port.close).toHaveBeenCalledOnce();
  expect(done).toHaveBeenCalledOnce();
  expect(fetch).toHaveBeenCalledOnce();
});
test("late microphone permission after stop releases the stream", async () => {
  const { sockets, stream, getUserMedia, track } = fakeDevices();
  const pending = Promise.withResolvers<typeof stream>();
  getUserMedia.mockReturnValueOnce(pending.promise);
  const session = companion("English", vi.fn(), vi.fn());
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  session.stop();
  pending.resolve(stream);
  await waitFor(() => expect(track.stop).toHaveBeenCalledOnce());
  expect(sockets).toHaveLength(0);
});
test("session deadline releases microphone and transport", async () => {
  vi.useFakeTimers();
  const { sockets, track, close } = fakeDevices();
  companion("English", vi.fn(), vi.fn());
  await vi.advanceTimersByTimeAsync(10);
  sockets[0]?.onmessage?.({ data: "listening" });
  await vi.advanceTimersByTimeAsync(45000);
  expect(track.stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
});

test("agent interruption and end release queued playback and input", async () => {
  const { sockets, sound, input, track } = fakeDevices();
  const done = vi.fn();
  companion("English", vi.fn(), done);
  await waitFor(() => expect(sockets).toHaveLength(1));
  const send = (data: string | ArrayBuffer) => sockets[0]?.onmessage?.({ data });
  send("listening");
  send(new ArrayBuffer(3200));
  send("interrupt");
  expect(sound.stop).toHaveBeenCalledOnce();
  send(new ArrayBuffer(3200));
  send("ended");
  expect(sound.stop).toHaveBeenCalledTimes(2);
  expect(sound.disconnect).toHaveBeenCalledTimes(2);
  expect(input.disconnect).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(done).toHaveBeenCalledWith("Agent ended the session.");
});
