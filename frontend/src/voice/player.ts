import type { Language } from "../api";
import { type Config, problem, synthesize } from "./api";
import { type Cue, phrases } from "./phrases";

type Job = { text: string; priority: number; generic: boolean; at: number };
type Report = (state: string, busy: boolean) => void;

// Exactly one playing/requesting item and one pending item. Only fixed cues enter the cache.
export class Player {
  private active: Job | null = null;
  private pending: Job | null = null;
  private request: AbortController | null = null;
  private blockedTone: Blob | null = null;
  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;
  private cache = new Map<string, Blob>();
  private last = new Map<Cue, number>();
  private lastCue = -Infinity;
  private muted = false;
  private suspended = false;
  private volume = 0.8;
  private config: Config;
  private language: Language;
  private report: Report;

  constructor(config: Config, language: Language, report: Report) {
    this.config = config;
    this.language = language;
    this.report = report;
  }
  setVolume(value: number) {
    this.volume = Math.max(0, Math.min(1, value));
    if (this.audio) this.audio.volume = this.volume;
  }
  mute(value: boolean) {
    this.muted = value;
    if (value) this.stop();
  }
  listen(value: boolean) {
    this.suspended = value;
    if (value) this.stop();
  }

  private clear() {
    this.request?.abort();
    this.request = null;
    if (this.audio) {
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio = null;
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.active = null;
  }
  stop() {
    this.blockedTone = null;
    this.pending = null;
    this.clear();
    this.report("", false);
  }
  dispose() {
    this.stop();
    this.cache.clear();
    this.last.clear();
  }

  cue(key: Cue) {
    if (this.muted || this.suspended) return;
    const at = performance.now();
    const priority =
      key === "complete"
        ? 5
        : key.startsWith("start") || ["pause", "resume", "lost"].includes(key)
          ? 4
          : key === "near"
            ? 2
            : 1;
    if (at - (this.last.get(key) ?? -Infinity) < (key === "lost" ? 12000 : 1800)) return;
    if (priority < 4 && at - this.lastCue < 2200) return;
    this.last.set(key, at);
    this.lastCue = at;
    this.enqueue({ text: phrases[this.language].phrases[key], priority, generic: true, at });
  }
  recovered() {
    if (this.active?.text === phrases[this.language].phrases.lost) this.stop();
  }
  read(text: string) {
    this.enqueue({ text, priority: 5, generic: false, at: performance.now() });
  }
  private enqueue(job: Job) {
    if (this.muted || this.suspended || document.hidden) return;
    if (this.active) {
      if (job.priority >= 4) {
        this.stop();
      } else {
        if (!this.pending || this.pending.priority <= job.priority) this.pending = job;
        return;
      }
    }
    void this.run(job);
  }
  private async run(job: Job) {
    this.active = job;
    const controller = new AbortController();
    this.request = controller;
    const { signal } = controller;
    const { mode, model, speaker } = this.config;
    const key = JSON.stringify([mode, model, speaker, this.language, "wav", 16000, job.text]);
    const done = (message = "") => {
      if (signal.aborted) return;
      this.clear();
      const next = this.pending;
      this.pending = null;
      if (!message && next && performance.now() - next.at < 4500) this.enqueue(next);
      else this.report(message, false);
    };
    this.report(mode === "live" ? "Preparing Bulbul audio…" : "Preparing mock tone…", true);
    let tone: Blob | null = null;
    try {
      const blob =
        (!job.generic && this.blockedTone) ||
        (this.cache.get(key) ?? (await synthesize(this.config, this.language, job.text, signal)));
      if (signal.aborted) return;
      this.blockedTone = null;
      if (mode === "mock" && !job.generic) tone = blob;
      if (document.hidden || (job.generic && performance.now() - job.at > 6000)) {
        done();
        return;
      }
      if (job.generic && !this.cache.has(key)) {
        if (this.cache.size >= 8) this.cache.delete(this.cache.keys().next().value ?? "");
        this.cache.set(key, blob);
      }
      this.url = URL.createObjectURL(blob);
      this.audio = new Audio(this.url);
      this.audio.volume = this.volume;
      this.audio.onended = () => done();
      this.audio.onerror = () => done("Audio unavailable. Follow the visual cues.");
      await this.audio.play();
      if (!signal.aborted)
        this.report(mode === "live" ? "Speaking · Bulbul" : "Playing mock tone", true);
    } catch (e) {
      if (signal.aborted) return;
      if (tone && e instanceof Error && e.name === "NotAllowedError") {
        this.blockedTone = tone;
        done(
          "Playback blocked. Press Play mock tone again to play the prepared test sound. Check site sound permissions if it stays blocked.",
        );
        return;
      }
      done(
        e instanceof Error && e.name === "NotAllowedError"
          ? "Playback blocked by browser. Allow sound or use the visual cues."
          : problem(e),
      );
    }
  }
}
