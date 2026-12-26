import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Config } from "./api";
import { VoiceInput } from "./Input";
import { record } from "./microphone";

const config: Config = { mode: "live", model: "bulbul:v4-flash", speaker: "shubh_enhi_ads" };
function mic() {
  const track = Object.assign(new EventTarget(), { stop: vi.fn(), readyState: "live" });
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  const close = vi.fn().mockResolvedValue(undefined);
  const port = {
    onmessage: null as ((event: { data: Float32Array }) => void) | null,
    close: vi.fn(),
  };
  const module = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 16000;
      resume = vi.fn().mockResolvedValue(undefined);
      close = close;
      audioWorklet = { addModule: module };
      createMediaStreamSource = () => ({ connect: vi.fn(), disconnect: vi.fn() });
    },
  );
  vi.stubGlobal(
    "AudioWorkletNode",
    class extends EventTarget {
      port = port;
      connect = vi.fn();
      disconnect = vi.fn();
    },
  );
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  const output = vi.fn();
  const events = { time: vi.fn(), ready: vi.fn(), failed: vi.fn() };
  const feed = (length = 6000) => port.onmessage?.({ data: new Float32Array(length) });
  return { track, stream, getUserMedia, close, port, module, events, request, output, feed };
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "mediaDevices");
});
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("Dictate needs explicit capture and submission and discards cancelled audio", async () => {
  const s = mic();
  render(<VoiceInput journal config={config} language="ta" onText={s.output} />);
  expect(s.getUserMedia).not.toHaveBeenCalled();
  await act(async () => {
    click("Record reflection");
  });
  s.feed();
  click("Cancel");
  expect(s.track.stop).toHaveBeenCalledOnce();
  expect(s.request).not.toHaveBeenCalled();
  await act(async () => {
    click("Record reflection");
  });
  s.feed();
  click("Stop recording");
  expect(s.request).not.toHaveBeenCalled();
  s.request.mockResolvedValue(
    Response.json({ mode: "live", language: "ta", text: "இன்று பயிற்சி செய்தேன்" }),
  );
  await act(async () => {
    click("Send clip");
  });
  expect(s.request).toHaveBeenCalledOnce();
  expect(s.request.mock.calls[0]?.[0]).toBe("/api/journal/dictate");
  expect(s.output).toHaveBeenCalledWith("இன்று பயிற்சி செய்தேன்");
});

test("explicit record, time display, bounded PCM clip and separate Send clip", async () => {
  const s = mic();
  render(<VoiceInput config={config} language="hi" onText={s.output} />);
  expect(s.getUserMedia).not.toHaveBeenCalled();
  expect(screen.getByText(/needs microphone permission/)).toBeTruthy();
  await act(async () => {
    click("Record question");
  });
  expect(s.getUserMedia).toHaveBeenCalledWith({
    audio: { channelCount: 1, echoCancellation: true },
    video: false,
  });
  expect(s.module).toHaveBeenCalledWith("/voice-capture.js");
  expect(screen.getByRole("status").textContent).toMatch(/Recording 0\.0 \/ 6 s/);
  s.feed();
  click("Stop recording");
  expect(s.track.stop).toHaveBeenCalledOnce();
  expect(s.close).toHaveBeenCalledOnce();
  expect(s.request).not.toHaveBeenCalled();
  s.request.mockResolvedValue(
    Response.json({ mode: "live", language: "hi", transcript: "मदद करें" }),
  );
  await act(async () => {
    click("Send clip");
  });
  expect(s.request).toHaveBeenCalledOnce();
  const [path, init] = s.request.mock.calls[0] ?? [];
  expect(path).toBe("/api/voice/transcribe");
  expect(init.headers["X-RepSense-Language"]).toBe("hi");
  expect(init.body.type).toBe("audio/wav");
  expect(init.body.size).toBe(12044);
  expect(s.output).toHaveBeenCalledWith("मदद करें");
});

test.each(["cancel", "unmount", "pagehide", "discard"])(
  "%s clears clip without sending",
  async (action) => {
    const s = mic();
    const app = render(<VoiceInput config={config} language="en" onText={s.output} />);
    await act(async () => {
      click("Record question");
    });
    s.feed();
    if (action === "discard") click("Stop recording");
    if (action === "unmount") app.unmount();
    else if (action === "pagehide")
      act(() => {
        window.dispatchEvent(new Event("pagehide"));
      });
    else click("Cancel");
    expect(s.track.stop).toHaveBeenCalledOnce();
    expect(s.port.close).toHaveBeenCalledOnce();
    expect(s.request).not.toHaveBeenCalled();
    expect(s.output).not.toHaveBeenCalled();
  },
);

test("cancellation after send rejects a late result", async () => {
  const s = mic();
  const pending = Promise.withResolvers<Response>();
  s.request.mockReturnValue(pending.promise);
  render(<VoiceInput config={config} language="en" onText={s.output} />);
  await act(async () => {
    click("Record question");
  });
  s.feed();
  click("Stop recording");
  click("Send clip");
  click("Ignore result");
  await act(async () => {
    pending.resolve(Response.json({ mode: "live", language: "en", transcript: "pause" }));
  });
  expect(s.output).not.toHaveBeenCalled();
  expect(s.request).toHaveBeenCalledOnce();
});

test("six second timer cuts off a slow stream and the frame cap bounds a fast stream", async () => {
  vi.useFakeTimers();
  const s = mic();
  record(s.events);
  await vi.advanceTimersByTimeAsync(0);
  s.feed();
  await vi.advanceTimersByTimeAsync(6000);
  expect(s.track.stop).toHaveBeenCalledOnce();
  expect(s.events.ready).toHaveBeenCalledOnce();
  const quick = mic();
  record(quick.events);
  await vi.advanceTimersByTimeAsync(0);
  quick.feed(110000);
  expect(quick.events.ready.mock.calls[0]?.[0].size).toBe(192044);
  expect(quick.track.stop).toHaveBeenCalledOnce();
});

test.each(["NotAllowedError", "NotFoundError", "NotReadableError"])(
  "permission failure %s is sanitized",
  async (name) => {
    const s = mic();
    s.getUserMedia.mockRejectedValue(new DOMException("private", name));
    record(s.events);
    await vi.waitFor(() => expect(s.events.failed).toHaveBeenCalledOnce());
    expect(s.events.failed.mock.calls[0]?.[0]).not.toContain("private");
    expect(s.close).toHaveBeenCalledOnce();
    expect(s.request).not.toHaveBeenCalled();
  },
);

test("a permission grant after cancellation releases the late stream", async () => {
  const s = mic();
  const pending = Promise.withResolvers<typeof s.stream>();
  s.getUserMedia.mockReturnValue(pending.promise);
  const capture = record(s.events);
  await vi.waitFor(() => expect(s.getUserMedia).toHaveBeenCalledOnce());
  capture.cancel();
  pending.resolve(s.stream);
  await vi.waitFor(() => expect(s.track.stop).toHaveBeenCalledOnce());
  expect(s.events.time).not.toHaveBeenCalled();
});
