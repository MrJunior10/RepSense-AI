import { detect, loadLandmarker } from "./landmarker";

let model: Awaited<ReturnType<typeof loadLandmarker>> | undefined;
type Command =
  | { type: "load"; delegate: "GPU" | "CPU" }
  | { type: "frame"; image: ImageBitmap; at: number }
  | { type: "close" };

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  try {
    if (data.type === "load") {
      model = await loadLandmarker(data.delegate, true);
      self.postMessage({ type: "ready" });
    } else if (data.type === "close") {
      model?.close();
      self.postMessage({ type: "closed" });
    } else if (model) {
      self.postMessage({ type: "frame", frame: detect(model, data.image, data.at) });
    }
  } catch {
    self.postMessage({ type: "error" });
  } finally {
    if (data.type === "frame") data.image.close();
  }
};
