import { askCoach, CoachingError, type Exchange, type Language, recentContext } from "../api";
import { type Config, SpeechError, synthesize, transcribe } from "./api";
import { browserAudio, type DiscussionAudio } from "./discussionAudio";

type State =
  | "Idle"
  | "Starting audio"
  | "Requesting microphone"
  | "Listening"
  | "Awaiting sample"
  | "Transcribing"
  | "Thinking"
  | "Preparing audio"
  | "Speaking"
  | "Playing tone"
  | "Paused"
  | "Correcting"
  | "Error"
  | "Ended";
export type View = {
  state: State;
  message: string;
  question: string;
  remaining: number;
  completed: boolean;
};
export const initial: View = {
  state: "Idle",
  message: "",
  question: "",
  remaining: 4,
  completed: false,
};
type Events = { show: (view: View) => void; append: (turn: Exchange) => void; remove: () => void };

export class Discussion {
  private audio: DiscussionAudio;
  private history: Exchange[];
  private view = initial;
  private job = new AbortController();
  private deadline?: ReturnType<typeof setTimeout>;
  private watchdog?: ReturnType<typeof setTimeout>;
  private config: Config;
  private language: Language;
  private events: Events;

  constructor(
    config: Config,
    language: Language,
    history: Exchange[],
    events: Events,
    audio = browserAudio(),
  ) {
    this.config = config;
    this.view = { ...initial, remaining: config.discussion?.turns ?? initial.remaining };
    this.language = language;
    this.events = events;
    this.history = history.slice(-4);
    this.audio = audio;
  }
  level() {
    return this.audio.level?.() ?? 0;
  }
  private update(state: State, changes: Partial<View> = {}) {
    clearTimeout(this.watchdog);
    this.view = { ...this.view, state, message: "", ...changes };
    this.events.show(this.view);
  }
  private watch(ms: number, message: string) {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.end(message, true), ms);
  }
  private cancel() {
    this.job.abort();
    this.audio.stop();
    this.job = new AbortController();
  }
  private fail = (error: unknown) => {
    const message =
      error instanceof SpeechError || error instanceof CoachingError
        ? error.message
        : error instanceof Error && error.name === "NotAllowedError"
          ? "Permission denied. Check microphone and audio access or type instead."
          : ["Speaking", "Playing tone", "Preparing audio"].includes(this.view.state)
            ? "Audio unavailable. Read the reply or check playback permissions."
            : ["Transcribing", "Thinking"].includes(this.view.state)
              ? "Request failed or timed out. Check usage before restarting."
              : "Audio interrupted. Check the microphone and playback permissions or type instead.";
    this.end(message, true);
  };

  async start(consent: boolean) {
    if (!consent || this.view.state !== "Idle" || document.hidden) return;
    const live = this.config.mode === "live";
    this.update(live ? "Requesting microphone" : "Starting audio");
    this.deadline = setTimeout(
      () =>
        this.end(
          this.config.discussion ? "Discussion time limit reached." : "Two-minute limit reached.",
        ),
      (this.config.discussion?.seconds ?? 120) * 1000,
    );
    this.watch(15000, "Audio setup timed out. Check permissions.");
    const { signal } = this.job;
    try {
      await this.audio.open(live, () => this.fail(Error()));
      if (!signal.aborted) this.listen();
    } catch (error) {
      if (!signal.aborted) this.fail(error);
    }
  }
  private listen() {
    if (!this.view.remaining) {
      this.end(
        this.config.discussion
          ? "Turn limit reached. Check usage before restarting."
          : "Four turns used. Check usage before restarting.",
      );
      return;
    }
    this.cancel();
    const { signal } = this.job;
    const live = this.config.mode === "live";
    this.update(live ? "Listening" : "Awaiting sample");
    const silence = this.config.discussion?.silence ?? 15;
    this.watch(silence * 1000, `No utterance for ${silence} seconds. Discussion stopped.`);
    if (live) {
      try {
        this.audio.listen(
          (clip) => {
            if (!signal.aborted) void this.reply(clip);
          },
          (error) => {
            if (!signal.aborted) this.fail(error);
          },
          this.config.discussion?.phrase,
          () => {
            if (!signal.aborted && this.config.discussion)
              this.watch(
                (this.config.discussion.phrase + 2) * 1000,
                "Utterance timed out. Nothing sent.",
              );
          },
        );
      } catch (error) {
        this.fail(error);
      }
    }
  }
  sample() {
    if (this.view.state === "Awaiting sample") void this.reply("question");
  }
  pause() {
    if (
      ![
        "Listening",
        "Awaiting sample",
        "Transcribing",
        "Thinking",
        "Preparing audio",
        "Speaking",
        "Playing tone",
      ].includes(this.view.state)
    )
      return;
    this.cancel();
    this.update("Paused");
  }
  resume() {
    if (this.view.state === "Paused" && !document.hidden) this.listen();
  }
  correct() {
    if (
      !this.view.question ||
      !this.view.remaining ||
      ["Error", "Ended", "Correcting"].includes(this.view.state)
    )
      return;
    this.cancel();
    if (this.view.completed) {
      this.history.pop();
      this.events.remove();
    }
    this.update("Correcting", { completed: false });
  }
  submit(text: string) {
    if (this.view.state !== "Correcting" || text.length > 500 || !/[\p{L}\p{N}]/u.test(text))
      return;
    void this.reply(null, text.trim());
  }
  private async reply(input: Blob | string | null, question = "") {
    if (!this.view.remaining || document.hidden) return;
    this.cancel();
    const { signal } = this.job;
    const config = this.config,
      lang = this.language;
    this.update(input ? "Transcribing" : "Thinking", {
      question,
      remaining: this.view.remaining - 1,
      completed: false,
    });
    try {
      if (input) {
        this.watch(19000, "Transcription timed out. Check usage.");
        question = (await transcribe(config, lang, input, signal, true)).trim();
        if (signal.aborted) return;
        if (!/[\p{L}\p{N}]/u.test(question))
          throw new SpeechError("No usable words detected. Nothing sent to the coach.");
        this.update("Thinking", { question });
      }
      this.watch(21000, "Coaching timed out. Check usage.");
      const history =
        config.mode === "live" ? recentContext(this.history, question, lang, config.mode) : [];
      const result = await askCoach(question, lang, config.mode, history, signal);
      if (signal.aborted) return;
      const { answer } = result;
      const pair = { question, ...result };
      this.history.push(pair);
      this.events.append(pair);
      this.update("Preparing audio", { completed: true });
      if (answer.length > 800)
        throw new SpeechError("Reply too long for voice. Read the full answer above.");
      this.watch(19000, "Speech generation timed out. Read the reply above.");
      const clip = await synthesize(config, lang, answer, signal);
      if (signal.aborted) return;
      clearTimeout(this.watchdog);
      this.watch(5000, "Playback blocked. Check audio permissions.");
      await this.audio.play(clip, signal, () => {
        if (signal.aborted) return;
        this.update(config.mode === "live" ? "Speaking" : "Playing tone");
        this.watch(92000, "Playback timed out.");
      });
      if (!signal.aborted) this.listen();
    } catch (error) {
      if (!signal.aborted) this.fail(error);
    }
  }
  end(message = "Discussion ended.", error = false) {
    if (["Error", "Ended"].includes(this.view.state)) return;
    this.job.abort();
    clearTimeout(this.deadline);
    this.audio.close();
    this.update(error ? "Error" : "Ended", { message, question: "" });
  }
}
