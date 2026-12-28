import { SpeechError } from "./api";
import { wave } from "./microphone";

// Existing companion worklet delivers 40 ms mono frames at 16 kHz.
// Require sustained energy above the room floor and some envelope variation.
// Retain a short onset buffer. Endpoint silence doesn't consume the speech budget.
export class Endpoint {
  private samples: Float32Array;
  private limit: number;
  private tail: number;
  private started?: () => void;
  constructor(seconds?: number, started?: () => void) {
    this.limit = (seconds ?? 6) * 16000;
    this.tail = seconds ? 22 : 16;
    this.samples = new Float32Array(this.limit + 4 * 640);
    this.started = started;
  }
  level = 0;
  private onset = 0;
  private offset = 0;
  private lead: Float32Array[] = [];
  private quiet = 0;
  private voiced = 0;
  private floor = 0.003;
  private low = 1;
  private high = 0;
  private end = 0;

  frame(input: Int16Array): Blob | undefined {
    const block = Float32Array.from(input, (n) => n / 32768);
    const rms = Math.sqrt(block.reduce((sum, x) => sum + x * x, 0) / block.length);
    this.level = rms;
    const loud = rms > Math.max(0.011, this.floor * 3);
    if (!loud && !this.voiced) {
      this.floor = this.floor * 0.92 + rms * 0.08;
      this.lead.push(block);
      if (this.lead.length > 4) this.lead.shift();
      return;
    }
    if (loud) {
      if (!this.voiced) this.onset = this.lead.length * 640;
      this.voiced++;
      this.high = Math.max(this.high, rms);
      this.low = Math.min(this.low, rms);
      if (this.voiced >= 4 && this.high > 1.16 * this.low && this.started) {
        this.started();
        this.started = undefined;
      }
      this.quiet = 0;
    } else this.quiet++;
    for (const part of [...this.lead, block]) {
      if (this.offset + part.length <= this.samples.length) this.samples.set(part, this.offset);
      this.offset += part.length;
    }
    this.lead = [];
    if (loud) {
      if (this.offset - this.onset > this.limit)
        throw new SpeechError("Phrase too long. Nothing sent. Use shorter phrases or type.");
      this.end = this.offset;
    }
    if (this.quiet < this.tail) return;
    if (this.voiced >= 4 && this.high > 1.16 * this.low) {
      const start = Math.max(0, this.end - this.limit);
      return wave(this.samples.subarray(start, Math.min(this.end + 1920, start + this.limit)));
    }
    // Reject clicks and steady hum, then wait for a new onset.
    this.samples.fill(0);
    this.offset = this.voiced = this.quiet = this.high = this.end = 0;
    this.low = 1;
  }
}

export interface DiscussionAudio {
  level?: () => number;
  open: (live: boolean, failed: () => void) => Promise<void>;
  listen: (
    clip: (input: Blob) => void,
    failed: (error: unknown) => void,
    seconds?: number,
    started?: () => void,
  ) => void;
  play: (clip: Blob, signal: AbortSignal, started: () => void) => Promise<void>;
  stop: () => void;
  close: () => void;
}

export function browserAudio(): DiscussionAudio {
  let audio: AudioContext | undefined,
    stream: MediaStream | undefined,
    node: AudioWorkletNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined, output: AudioBufferSourceNode | undefined;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let inputLevel = 0,
    playbackStart = 0;
  function stop() {
    inputLevel = 0;
    for (const track of stream?.getTracks() ?? []) track.enabled = false;
    source?.disconnect();
    if (node) {
      node.port.onmessage = null;
      node.port.close();
      node.disconnect();
      node = undefined;
    }
    if (output) {
      output.onended = null;
      output.stop();
      output.disconnect();
      output = undefined;
    }
  }
  return {
    // Read only the current playback window, from the existing decoded buffer.
    level() {
      if (node) return inputLevel;
      const buffer = output?.buffer;
      if (!audio || !buffer?.getChannelData) return 0;
      const start = Math.floor((audio.currentTime - playbackStart) * buffer.sampleRate);
      if (start < 0 || start >= buffer.length) return 0;
      const data = buffer.getChannelData(0);
      const end = Math.min(start + 320, buffer.length);
      let energy = 0;
      for (let i = start; i < end; i++) energy += (data[i] ?? 0) ** 2;
      return Math.sqrt(energy / (end - start));
    },
    async open(live, failed) {
      audio = new AudioContext({ sampleRate: 16000 });
      await audio.resume();
      if (signal.aborted) return;
      if (audio.state !== "running" || audio.sampleRate !== 16000) throw Error();
      audio.onstatechange = () => {
        if (audio?.state !== "running" && !signal.aborted) failed();
      };
      if (!live) return;
      await audio.audioWorklet.addModule("/companion-capture.js");
      if (signal.aborted) return;
      const acquired = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (signal.aborted) {
        for (const t of acquired.getTracks()) t.stop();
        return;
      }
      stream = acquired;
      const track = stream.getAudioTracks()[0];
      if (track?.readyState !== "live" || track.muted) throw Error();
      track.enabled = false;
      track.addEventListener("ended", failed, { signal });
      track.addEventListener("mute", failed, { signal });
      source = audio.createMediaStreamSource(stream);
    },
    listen(clip, failed, seconds, started) {
      if (!audio || !stream || !source) throw Error();
      const vad = new Endpoint(seconds, started);
      const input = new AudioWorkletNode(audio, "companion-capture", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      node = input;
      input.onprocessorerror = () => {
        if (node === input) failed(Error());
      };
      input.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (node !== input) return;
        try {
          const ready = vad.frame(new Int16Array(data));
          inputLevel = vad.level;
          if (ready) clip(ready);
        } catch (error) {
          failed(error);
        }
      };
      source.connect(input);
      input.connect(audio.destination);
      const track = stream.getAudioTracks()[0];
      if (track?.readyState !== "live" || track.muted) throw Error();
      track.enabled = true;
    },
    async play(clip, abort, started) {
      const ctx = audio;
      if (ctx?.state !== "running") throw Error();
      const buffer = await ctx.decodeAudioData(await clip.arrayBuffer());
      if (abort.aborted || signal.aborted) return;
      if (ctx.state !== "running" || buffer.duration > 90) throw Error();
      await new Promise<void>((resolve, reject) => {
        const sound = ctx.createBufferSource();
        sound.buffer = buffer;
        sound.connect(ctx.destination);
        let tail: ReturnType<typeof setTimeout>;
        const cancel = () => {
          clearTimeout(tail);
          reject(Error());
        };
        abort.addEventListener("abort", cancel, { once: true });
        sound.onended = () => {
          tail = setTimeout(() => {
            abort.removeEventListener("abort", cancel);
            resolve();
          }, 300);
        };
        playbackStart = ctx.currentTime;
        sound.start();
        output = sound;
        started();
      });
    },
    stop,
    close() {
      lifetime.abort();
      stop();
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (audio) {
        audio.onstatechange = null;
        void audio.close().catch(() => {});
      }
      stream = source = audio = undefined;
    },
  };
}
