import { detect, loadLandmarker } from "./landmarker";
import type { PoseFrame } from "./types";

export interface Detector {
  runtime?: "worker GPU" | "worker CPU" | "main GPU" | "main CPU";
  infer(video: HTMLVideoElement, at: number): Promise<PoseFrame>;
  close(): void;
}

async function inWorker(delegate: "GPU" | "CPU", signal: AbortSignal): Promise<Detector> {
  const worker = new Worker(new URL("./pose.worker.ts", import.meta.url), { type: "module" });
  let closed = false;
  let cancel: (() => void) | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", close);
    cancel?.();
    // Let the graph release native resources, but also stop a stalled startup or frame.
    const timer = setTimeout(() => worker.terminate(), 300);
    worker.onmessage = ({ data }) => {
      if (data?.type !== "closed") return;
      clearTimeout(timer);
      worker.terminate();
    };
    try {
      worker.postMessage({ type: "close" });
    } catch {
      clearTimeout(timer);
      worker.terminate();
    }
  };
  signal.addEventListener("abort", close, { once: true });
  function receive(expected: "ready" | "frame", send: () => void): Promise<PoseFrame> {
    return new Promise((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer);
        reject(new Error("Pose worker unavailable"));
      };
      const timer = setTimeout(fail, expected === "ready" ? 15000 : 3000);
      cancel = fail;
      worker.onerror = fail;
      worker.onmessageerror = fail;
      worker.onmessage = ({ data }) => {
        if (data.type !== expected) return fail();
        clearTimeout(timer);
        cancel = undefined;
        resolve(data.frame);
      };
      try {
        send();
      } catch {
        fail();
      }
    });
  }
  try {
    await receive("ready", () => worker.postMessage({ type: "load", delegate }));
  } catch (error) {
    close();
    throw error;
  }
  return {
    runtime: `worker ${delegate}`,
    close,
    async infer(video, at) {
      const image = await createImageBitmap(video);
      if (closed) {
        image.close();
        throw new Error("Stopped");
      }
      try {
        return await receive("frame", () =>
          worker.postMessage({ type: "frame", image, at }, [image]),
        );
      } finally {
        image.close();
      }
    },
  };
}

export async function createDetector(signal: AbortSignal, cpuOnly = false): Promise<Detector> {
  const threaded =
    typeof Worker !== "undefined" &&
    typeof OffscreenCanvas !== "undefined" &&
    typeof createImageBitmap === "function";
  for (const worker of threaded ? [true, false] : [false]) {
    for (const delegate of ["GPU", "CPU"] as const) {
      if (cpuOnly && delegate === "GPU") continue;
      signal.throwIfAborted();
      try {
        if (worker) return await inWorker(delegate, signal);
        const model = await loadLandmarker(delegate, false);
        if (signal.aborted) {
          model.close();
          signal.throwIfAborted();
        }
        return {
          runtime: `main ${delegate}`,
          infer: async (video, at) => detect(model, video, at),
          close: () => model.close(),
        };
      } catch {
        signal.throwIfAborted();
      }
    }
  }
  throw new Error("Pose initialization failed");
}
