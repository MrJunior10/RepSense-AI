// Separate dev-only browser check. Never requests a physical camera.
import { createDetector, type Detector } from "./detector";
import { measure, overlay } from "./geometry";

const run = document.querySelector("button");
const out = document.querySelector("pre");
if (run && out)
  run.onclick = async () => {
    run.disabled = true;
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const video = document.createElement("video");
    const stream = canvas.captureStream(30);
    video.muted = true;
    video.srcObject = stream;
    const image = document.querySelector("img");
    const skeleton = document.querySelector("canvas");
    let illustrate = false;
    const draw = () => {
      const ctx = canvas.getContext("2d");
      ctx?.fillRect(0, 0, 960, 540);
      if (illustrate && image) {
        const width = (540 * image.naturalWidth) / image.naturalHeight;
        ctx?.drawImage(image, (960 - width) / 2, 0, width, 540);
      }
    };
    const timer = setInterval(draw, 33);
    let model: Detector | undefined;
    const controller = new AbortController();
    out.textContent = "Initializing…";
    try {
      await video.play();
      const start = performance.now();
      model = await createDetector(controller.signal);
      const ready = performance.now();
      out.textContent = `${model.runtime} loaded in ${Math.round(ready - start)} ms`;
      for (let i = 0; i < 10; i++) {
        await new Promise<void>((resolve) => video.requestVideoFrameCallback(() => resolve()));
        const result = await model.infer(video, performance.now());
        if (result.points.length !== 0 || result.width !== 960) throw Error();
      }
      out.textContent += `\nPASS 10 empty frames in ${Math.round(performance.now() - ready)} ms including frame waits`;
      if (image && skeleton) {
        await image.decode();
        illustrate = true;
        draw();
        let detected = 0,
          elapsed = 0;
        const since = performance.now();
        for (let i = 0; i < 20; i++) {
          await new Promise<void>((resolve) => video.requestVideoFrameCallback(() => resolve()));
          const at = performance.now();
          const frame = await model.infer(video, at);
          elapsed += performance.now() - at;
          if (frame.points.length) detected++;
          overlay(skeleton, frame);
          if (i === 19)
            out.textContent += `\nIllustration · ${detected}/20 frames with pose · last sample ${measure(frame).quality}\nMean detector latency ${(elapsed / 20).toFixed(1)} ms · ${(20000 / (performance.now() - since)).toFixed(1)} processed frames/s including waits`;
        }
      }
    } catch {
      out.textContent += "\nFAIL model or canvas stream unavailable";
    } finally {
      clearInterval(timer);
      model?.close();
      controller.abort();
      for (const track of stream.getTracks()) track.stop();
      run.disabled = false;
    }
  };
