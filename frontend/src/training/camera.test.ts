import { afterEach, expect, test, vi } from "vitest";
import { openCamera } from "./camera";

function setup() {
  const track = Object.assign(new EventTarget(), { readyState: "live", stop: vi.fn() });
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const video = document.createElement("video");
  Object.defineProperties(video, {
    videoWidth: { value: 960 },
    videoHeight: { value: 540, writable: true },
    readyState: { value: 4 },
  });
  video.play = vi.fn().mockResolvedValue(undefined);
  let next: VideoFrameRequestCallback;
  video.requestVideoFrameCallback = vi.fn((cb) => {
    next = cb;
    return 1;
  });
  video.cancelVideoFrameCallback = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  const detector = { infer: vi.fn().mockResolvedValue({ points: [] }), close: vi.fn() };
  const load = vi.fn().mockResolvedValue(detector);
  const events = {
    status: vi.fn(),
    frame: vi.fn(),
    interrupted: vi.fn(),
    failed: vi.fn(),
    paused: vi.fn(() => false),
  };
  return {
    start: () => openCamera(video, events, load),
    video,
    getUserMedia,
    events,
    load,
    track,
    detector,
    stream,
    step: (mediaTime: number) => next(0, { mediaTime } as VideoFrameCallbackMetadata),
  };
}
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

test("one video-only request, new frames only, cleanup is idempotent", async () => {
  vi.useFakeTimers();
  const s = setup();
  expect(s.getUserMedia).not.toHaveBeenCalled();
  const stop = s.start();
  await vi.advanceTimersByTimeAsync(10);
  expect(s.getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
  expect(s.video.srcObject).toBe(s.stream);
  s.step(1);
  await vi.advanceTimersByTimeAsync(90);
  s.step(1);
  s.step(2);
  await vi.advanceTimersByTimeAsync(10);
  expect(s.detector.infer).toHaveBeenCalledTimes(2);
  expect(s.events.frame).toHaveBeenCalledTimes(2);
  stop();
  stop();
  expect(s.track.stop).toHaveBeenCalledTimes(1);
  expect(s.detector.close).toHaveBeenCalledTimes(1);
  expect(s.video.cancelVideoFrameCallback).toHaveBeenCalled();
  expect(s.video.srcObject).toBeNull();
});

test("waits for both video dimensions and discards an in-flight resize", async () => {
  vi.useFakeTimers();
  const s = setup();
  const stop = s.start();
  await vi.advanceTimersByTimeAsync(55);
  Object.assign(s.video, { videoHeight: 0 });
  s.step(1);
  expect(s.detector.infer).not.toHaveBeenCalled();
  Object.assign(s.video, { videoHeight: 540 });
  s.step(2);
  Object.assign(s.video, { videoHeight: 720 });
  await vi.advanceTimersByTimeAsync(100);
  expect(s.events.frame).not.toHaveBeenCalled();
  expect(s.events.interrupted).toHaveBeenCalledOnce();
  s.step(3);
  await vi.advanceTimersByTimeAsync(5);
  expect(s.events.frame).toHaveBeenCalledOnce();
  stop();
});

test("first inference error is sanitized and releases resources without automatic retries", async () => {
  vi.useFakeTimers();
  const s = setup();
  Object.assign(s.detector, { runtime: "worker GPU" });
  s.detector.infer.mockRejectedValueOnce(new Error("private internals"));
  s.start();
  await vi.advanceTimersByTimeAsync(60);
  s.step(1);
  await vi.advanceTimersByTimeAsync(6000);
  expect(s.events.failed).toHaveBeenCalledWith(expect.stringContaining("worker GPU"), true);
  expect(s.events.failed.mock.calls[0]?.[0]).not.toContain("private");
  expect(s.track.stop).toHaveBeenCalledOnce();
  expect(s.detector.close).toHaveBeenCalledOnce();
  expect(s.getUserMedia).toHaveBeenCalledOnce();
  expect(s.load).toHaveBeenCalledOnce();
});

test("pending permission is cleaned up after navigation", async () => {
  const s = setup();
  const stop = s.start();
  stop();
  await vi.waitFor(() => expect(s.track.stop).toHaveBeenCalledOnce());
  expect(s.load).not.toHaveBeenCalled();
});

test("a muted camera invalidates pending output and stalled playback releases the camera", async () => {
  vi.useFakeTimers();
  const s = setup();
  const pending = Promise.withResolvers<unknown>();
  s.detector.infer.mockReturnValueOnce(pending.promise);
  s.start();
  await vi.advanceTimersByTimeAsync(50);
  s.step(1);
  s.track.dispatchEvent(new Event("mute"));
  pending.resolve({ points: [] });
  await vi.advanceTimersByTimeAsync(10);
  expect(s.events.frame).not.toHaveBeenCalled();
  expect(s.events.interrupted).toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5400);
  expect(s.events.failed).toHaveBeenCalledOnce();
  expect(s.detector.close).toHaveBeenCalledOnce();
  expect(s.track.stop).toHaveBeenCalledOnce();
});

test("paused preview skips inference and resumes without a watchdog failure", async () => {
  vi.useFakeTimers();
  const s = setup();
  s.events.paused.mockReturnValue(true);
  const stop = s.start();
  await vi.advanceTimersByTimeAsync(6000);
  s.step(1);
  expect(s.detector.infer).not.toHaveBeenCalled();
  expect(s.events.failed).not.toHaveBeenCalled();
  s.events.paused.mockReturnValue(false);
  s.step(2);
  await vi.advanceTimersByTimeAsync(10);
  expect(s.events.frame).toHaveBeenCalledOnce();
  stop();
});

test("hung model initialization times out and a late resolution is closed", async () => {
  vi.useFakeTimers();
  const s = setup();
  const pending = Promise.withResolvers<typeof s.detector>();
  s.load.mockReturnValueOnce(pending.promise);
  s.start();
  await vi.advanceTimersByTimeAsync(46000);
  expect(s.track.stop).toHaveBeenCalledOnce();
  pending.resolve(s.detector);
  await vi.advanceTimersByTimeAsync(1);
  expect(s.detector.close).toHaveBeenCalledOnce();
  expect(s.events.failed).toHaveBeenCalledOnce();
});

test("pending initialization closes a late detector", async () => {
  const s = setup();
  const pending = Promise.withResolvers<typeof s.detector>();
  s.load.mockReturnValue(pending.promise);
  const stop = s.start();
  await vi.waitFor(() => expect(s.load).toHaveBeenCalledOnce());
  stop();
  pending.resolve(s.detector);
  await vi.waitFor(() => expect(s.detector.close).toHaveBeenCalledOnce());
  expect(s.video.requestVideoFrameCallback).not.toHaveBeenCalled();
});

test.each([
  ["NotAllowedError", "permission denied"],
  ["NotFoundError", "No camera"],
  ["NotReadableError", "busy"],
])("camera fault %s", async (name, text) => {
  const s = setup();
  s.getUserMedia.mockRejectedValue(Object.assign(new Error(), { name }));
  s.start();
  await vi.waitFor(() =>
    expect(s.events.failed).toHaveBeenCalledWith(expect.stringContaining(text)),
  );
  expect(s.load).not.toHaveBeenCalled();
});

test("a failed model unloads the camera", async () => {
  const s = setup();
  s.load.mockRejectedValue(new Error());
  s.start();
  await vi.waitFor(() => expect(s.events.failed).toHaveBeenCalledOnce());
  expect(s.track.stop).toHaveBeenCalledOnce();
});
test("no concurrent scheduling and no late result after disconnect", async () => {
  const s = setup();
  const wait = Promise.withResolvers<unknown>();
  s.detector.infer.mockReturnValue(wait.promise);
  s.start();
  await vi.waitFor(() => expect(s.video.requestVideoFrameCallback).toHaveBeenCalledOnce());
  s.step(1);
  expect(s.video.requestVideoFrameCallback).toHaveBeenCalledOnce();
  s.track.dispatchEvent(new Event("ended"));
  wait.resolve({ points: [] });
  await Promise.resolve();
  expect(s.events.frame).not.toHaveBeenCalled();
  expect(s.events.failed).toHaveBeenCalledOnce();
  expect(s.detector.close).toHaveBeenCalledOnce();
});
