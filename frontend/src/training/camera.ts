import { createDetector, type Detector } from "./detector";
import type { PoseFrame } from "./types";

type Handlers = {
  cpuOnly?: boolean;
  paused?: () => boolean;
  status: (message: string) => void;
  frame: (frame: PoseFrame) => void;
  interrupted: () => void;
  failed: (message: string, offerCpu?: boolean) => void;
};

export function openCamera(video: HTMLVideoElement, events: Handlers, load = createDetector) {
  const controller = new AbortController();
  const { signal } = controller;
  let stream: MediaStream | undefined;
  let detector: Detector | undefined;
  let ticket: number | undefined;
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let initialization: ReturnType<typeof setTimeout> | undefined;
  let stalledAt = -Infinity;
  let lastMedia = -1,
    lastStart = -Infinity,
    lastResult = 0,
    interval = 50;
  const nativeFrames = typeof video.requestVideoFrameCallback === "function";
  function stop() {
    if (signal.aborted) return;
    controller.abort();
    if (ticket !== undefined) {
      if (nativeFrames) video.cancelVideoFrameCallback(ticket);
      else cancelAnimationFrame(ticket);
    }
    clearInterval(watchdog);
    clearTimeout(initialization);
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (video.srcObject === stream) video.srcObject = null;
    detector?.close();
  }
  function fail(message: string, offerCpu = false) {
    if (signal.aborted) return;
    stop();
    if (offerCpu) events.failed(message, true);
    else events.failed(message);
  }
  function schedule() {
    if (signal.aborted) return;
    ticket = nativeFrames
      ? video.requestVideoFrameCallback((_, meta) => step(meta.mediaTime))
      : requestAnimationFrame(() => step(video.currentTime));
  }
  async function step(media: number) {
    if (signal.aborted || !detector) return;
    const at = performance.now();
    if (
      !events.paused?.() &&
      !stream?.getVideoTracks()[0]?.muted &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      !video.seeking &&
      media > lastMedia &&
      at - lastStart >= interval
    ) {
      lastMedia = media;
      lastStart = at;
      const width = video.videoWidth,
        height = video.videoHeight;
      let result: PoseFrame;
      try {
        result = await detector.infer(video, at);
      } catch {
        const runtime = detector.runtime ?? "local model";
        const gpu = runtime.endsWith("GPU");
        fail(
          `Pose inference stopped (${runtime}). Camera off. ${gpu ? "Retry using CPU processing." : "Check browser graphics support and retry."}`,
          gpu,
        );
        return;
      }
      if (signal.aborted) return;
      lastResult = performance.now();
      const elapsed = lastResult - at;
      interval = Math.min(200, Math.max(50, elapsed * 1.35));
      if (
        elapsed > 450 ||
        at <= stalledAt ||
        width !== video.videoWidth ||
        height !== video.videoHeight ||
        video.readyState < 2
      ) {
        events.interrupted();
      } else if (!events.paused?.()) {
        try {
          events.frame(result);
        } catch {
          fail(
            "Couldn’t display or analyze the pose. Camera off. Restart the camera to try again.",
          );
          return;
        }
      }
    }
    schedule();
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      fail("Camera unavailable. Use a modern browser on localhost or HTTPS.");
      return;
    }
    events.status("Waiting for camera permission…");
    try {
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "user" },
          width: { ideal: 960 },
          height: { ideal: 540 },
          frameRate: { ideal: 30 },
        },
      });
      if (signal.aborted) {
        for (const track of acquired.getTracks()) track.stop();
        return;
      }
      stream = acquired;
      initialization = setTimeout(
        () => fail("Camera or pose model took too long to start. Check the camera and retry."),
        45000,
      );
      const [track] = stream.getVideoTracks();
      if (!track || track.readyState === "ended") {
        fail("No camera found. Connect a camera and retry.");
        return;
      }
      track.addEventListener("ended", () => fail("Camera disconnected. Reconnect it and retry."), {
        signal,
      });
      track.addEventListener(
        "mute",
        () => {
          stalledAt = performance.now();
          events.interrupted();
        },
        { signal },
      );
      video.srcObject = stream;
      events.status("Starting camera preview…");
      await video.play();
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      fail(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Camera permission denied. Allow camera access in site settings, then retry."
          : name === "NotFoundError"
            ? "No camera found. Connect a camera and retry."
            : "Camera unavailable or busy. Close other camera apps and retry.",
      );
      return;
    }
    if (signal.aborted) return;
    events.status("Loading the on-device pose model…");
    try {
      const model = await load(signal, events.cpuOnly);
      if (signal.aborted) {
        model.close();
        return;
      }
      detector = model;
    } catch {
      fail("Couldn’t load the local pose model. Check WebGL and the model files, then retry.");
      return;
    }
    clearTimeout(initialization);
    events.status("Camera on");
    lastResult = performance.now();
    watchdog = setInterval(() => {
      if (events.paused?.()) {
        lastResult = performance.now();
        return;
      }
      const gap = performance.now() - lastResult;
      if (gap > 5000) fail("Camera frames stopped. Check the camera and retry.");
      else if (gap > 450) events.interrupted();
    }, 200);
    schedule();
  }
  void start();
  return stop;
}
