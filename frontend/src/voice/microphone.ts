const rate = 16000;
const seconds = 6;

export function wave(samples: Float32Array) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  function label(offset: number, text: string) {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  }
  label(0, "RIFF");
  view.setUint32(4, buffer.byteLength - 8, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => {
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true);
  });
  return new Blob([buffer], { type: "audio/wav" });
}

export type Recording = { stop: () => void; cancel: () => void };
export function record(events: {
  time: (ms: number) => void;
  ready: (clip: Blob) => void;
  failed: (message: string) => void;
}): Recording {
  const controller = new AbortController();
  const { signal } = controller;
  let audio: AudioContext | undefined,
    stream: MediaStream | undefined,
    node: AudioWorkletNode | undefined,
    source: MediaStreamAudioSourceNode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined,
    ticker: ReturnType<typeof setInterval> | undefined;
  const samples = new Float32Array(rate * seconds);
  let n = 0;
  function release() {
    controller.abort();
    clearTimeout(timer);
    clearInterval(ticker);
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (node) {
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
    }
    source?.disconnect();
    if (audio) void audio.close().catch(() => {});
    samples.fill(0);
  }
  function fail(message: string) {
    if (signal.aborted) return;
    release();
    events.failed(message);
  }
  function stop() {
    if (signal.aborted) return;
    if (n < rate / 5) {
      fail("Clip too short. Record at least a moment of speech.");
      return;
    }
    const clip = wave(samples.subarray(0, n));
    release();
    events.ready(clip);
  }
  async function start() {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === "undefined" ||
      typeof AudioWorkletNode === "undefined"
    ) {
      fail("Microphone capture unavailable. Use a current browser on localhost or HTTPS.");
      return;
    }
    try {
      audio = new AudioContext({ sampleRate: rate });
      if (audio.sampleRate !== rate) throw Error();
      await audio.resume();
      await audio.audioWorklet.addModule("/voice-capture.js");
      if (signal.aborted) return;
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
        video: false,
      });
      if (signal.aborted) {
        for (const track of acquired.getTracks()) track.stop();
        return;
      }
      stream = acquired;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === "ended") {
        fail("No microphone available.");
        return;
      }
      const interrupted = () => fail("Recording interrupted. Clip discarded.");
      track.addEventListener("ended", interrupted, { signal });
      track.addEventListener("mute", interrupted, { signal });
      source = audio.createMediaStreamSource(stream);
      node = new AudioWorkletNode(audio, "short-clip", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      node.addEventListener("processorerror", interrupted, { signal });
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (signal.aborted) return;
        const part = data.subarray(0, samples.length - n);
        samples.set(part, n);
        n += part.length;
        if (n >= samples.length) stop();
      };
      source.connect(node);
      node.connect(audio.destination);
      const at = performance.now();
      events.time(0);
      ticker = setInterval(() => events.time(Math.min(6000, performance.now() - at)), 100);
      timer = setTimeout(stop, seconds * 1000);
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      fail(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone permission denied. Check site permissions or use text."
          : name === "NotFoundError"
            ? "No microphone found. Connect one or use text."
            : "Microphone unavailable or busy. Check the device and browser.",
      );
    }
  }
  void start();
  return {
    stop,
    cancel: () => {
      if (!signal.aborted) release();
    },
  };
}
