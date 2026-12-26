import type { PoseLandmarker } from "@mediapipe/tasks-vision";
import { afterEach, expect, test, vi } from "vitest";
import { createDetector } from "./detector";
import { pose } from "./fixtures";
import { overlay } from "./geometry";
import * as runtime from "./landmarker";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("unavailable worker and GPU fall back to the local CPU model", async () => {
  vi.stubGlobal("Worker", undefined);
  const model = { close: vi.fn() } as unknown as PoseLandmarker;
  const load = vi
    .spyOn(runtime, "loadLandmarker")
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce(model);
  const detector = await createDetector(new AbortController().signal);
  expect(load.mock.calls).toEqual([
    ["GPU", false],
    ["CPU", false],
  ]);
  expect(detector.runtime).toBe("main CPU");
  detector.close();
  expect(model.close).toHaveBeenCalledOnce();
});

test("explicit CPU recovery skips GPU and releases a stalled worker", async () => {
  vi.useFakeTimers();
  try {
    class TestWorker {
      static current: TestWorker;
      postMessage = vi.fn();
      terminate = vi.fn();
      onmessage = vi.fn();
      constructor() {
        TestWorker.current = this;
      }
    }
    vi.stubGlobal("Worker", TestWorker);
    vi.stubGlobal("OffscreenCanvas", class {});
    vi.stubGlobal("createImageBitmap", vi.fn());
    const ctrl = new AbortController();
    const pending = createDetector(ctrl.signal, true);
    const worker = TestWorker.current;
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "load", delegate: "CPU" });
    worker.onmessage({ data: { type: "ready" } });
    const detector = await pending;
    ctrl.abort();
    detector.close();
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: "close" });
    worker.onmessage({ data: { type: "frame" } });
    await vi.advanceTimersByTimeAsync(301);
    expect(worker.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("an aborted initialization never starts another delegate", async () => {
  vi.stubGlobal("Worker", undefined);
  const ctrl = new AbortController();
  const load = vi.spyOn(runtime, "loadLandmarker").mockImplementation(async () => {
    ctrl.abort();
    throw Error();
  });
  await expect(createDetector(ctrl.signal)).rejects.toThrow();
  expect(load).toHaveBeenCalledOnce();
});

test("VIDEO result drops face, depth and unrelated model data before leaving detector", () => {
  const points = Array(33).fill({ x: 0.3, y: 0.4, z: 0.7, visibility: 0.9, presence: 0.8 });
  const model = { detectForVideo: vi.fn().mockReturnValue({ landmarks: [points] }) };
  const video = document.createElement("video");
  const result = runtime.detect(model as unknown as PoseLandmarker, video, 42);
  expect(model.detectForVideo).toHaveBeenCalledWith(video, 42);
  expect(result.points.slice(0, 11).every((p) => p === undefined)).toBe(true);
  expect(result.points[11]).toEqual({ x: 0.3, y: 0.4, visibility: 0.9, presence: 0.8 });
});

test("overlay shares video pixel dimensions, clears on loss and omits low visibility joints", () => {
  const ctx = {
    beginPath: vi.fn(),
    clearRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
  };
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  const frame = pose(1);
  overlay(canvas, frame);
  expect([canvas.width, canvas.height]).toEqual([960, 540]);
  expect(ctx.lineTo).toHaveBeenCalledWith(420, 480);
  expect(ctx.stroke).toHaveBeenCalledTimes(3);
  if (frame.points[25]) frame.points[25].visibility = 0.1;
  overlay(canvas, frame);
  expect(ctx.stroke).toHaveBeenCalledTimes(4);
  overlay(canvas, { ...frame, points: [] });
  expect(ctx.clearRect).toHaveBeenCalledTimes(3);
  expect(ctx.stroke).toHaveBeenCalledTimes(4);
});
