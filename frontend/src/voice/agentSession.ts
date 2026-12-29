import { apiFetch, limitMessage, reviewPrefix } from "../access";
import type { Language } from "../api";

export const agentLanguages = {
  English: "en",
  Hindi: "hi",
  Bengali: "bn",
  Gujarati: "gu",
  Kannada: "kn",
  Malayalam: "ml",
  Marathi: "mr",
  Odia: "or",
  Punjabi: "pa",
  Tamil: "ta",
  Telugu: "te",
} as const satisfies Record<string, Language>;
export type AgentLanguage = keyof typeof agentLanguages;

// A live session owns its media graph. No clip recorder, transcripts or reconnects.
export type Session = { mute: (muted: boolean) => void; stop: () => void };
export type State =
  | "Authorizing"
  | "Waiting for microphone"
  | "Connecting · microphone on"
  | "Listening"
  | "Speaking · microphone on";
export function companion(
  language: AgentLanguage,
  update: (state: State) => void,
  done: (reason: string) => void,
): Session {
  const abort = new AbortController();
  const started = performance.now();
  const timing: Record<string, number> = {};
  function mark(name: string) {
    timing[name] ??= Math.round(performance.now() - started);
  }
  let echoCancellation: boolean | undefined;
  let mic: MediaStream | undefined;
  let context: AudioContext | undefined;
  let socket: WebSocket | undefined;
  let input: MediaStreamAudioSourceNode | undefined;
  let worklet: AudioWorkletNode | undefined;
  let muted = false;
  let connected = false;
  let playbackRate = 16000;
  let head = 0;
  const sources = new Set<AudioBufferSourceNode>();
  function interrupt() {
    for (const s of sources) {
      s.onended = null;
      s.stop();
      s.disconnect();
    }
    sources.clear();
    head = 0;
  }
  function finish(reason: string) {
    if (abort.signal.aborted) return;
    abort.abort();
    clearTimeout(deadline);
    clearTimeout(handshake);
    for (const track of mic?.getTracks() ?? []) track.stop();
    input?.disconnect();
    if (worklet) {
      worklet.port.onmessage = null;
      worklet.port.close();
      worklet.disconnect();
    }
    interrupt();
    if (context) void context.close().catch(() => {});
    socket?.close();
    if (location.hostname === "127.0.0.1" || location.hostname === "localhost") {
      mark("end");
      console.info(
        "Voice Companion timing",
        JSON.stringify({ timing_ms: timing, echoCancellation }),
      );
    }
    done(reason);
  }
  const deadline = setTimeout(() => finish("Time limit reached."), 45000);
  const handshake = setTimeout(() => finish("Connection timed out."), 20000);
  function play(data: ArrayBuffer) {
    const ctx = context;
    if (
      !ctx ||
      !data.byteLength ||
      data.byteLength % 2 ||
      data.byteLength > 96000 ||
      head - ctx.currentTime > 6 ||
      sources.size >= 120
    ) {
      finish("Playback buffer limit reached. Check usage before starting again.");
      return;
    }
    const pcm = new Int16Array(data);
    const buffer = ctx.createBuffer(1, pcm.length, playbackRate);
    const floats = buffer.getChannelData(0);
    for (const [i, v] of pcm.entries()) floats[i] = v / 32768;
    const sound = ctx.createBufferSource();
    sound.buffer = buffer;
    sound.connect(ctx.destination);
    sources.add(sound);
    sound.onended = () => {
      sound.disconnect();
      sources.delete(sound);
      if (!sources.size && !abort.signal.aborted) update("Listening");
    };
    const now = ctx.currentTime;
    head = Math.max(now, head);
    const queued = Math.round((head - now) * 1000);
    timing.first_queue ??= queued;
    timing.max_queue = Math.max(timing.max_queue ?? 0, queued);
    sound.start(head);
    mark("first_scheduled");
    head += buffer.duration;
    update("Speaking · microphone on");
  }
  async function start() {
    try {
      update("Authorizing");
      const ctx = new AudioContext({ sampleRate: 16000 });
      context = ctx;
      await ctx.resume();
      abort.signal.throwIfAborted();
      if (ctx.sampleRate !== 16000) throw Error();
      mark("context_ready");
      const [r] = await Promise.all([
        apiFetch("/api/companion/session", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-RepSense-Start": "conversation" },
          body: JSON.stringify({ mode: "live", confirmed: true, language }),
          signal: abort.signal,
          redirect: "error",
          cache: "no-store",
        }).then((response) => {
          mark("ticket_response");
          return response;
        }),
        ctx.audioWorklet.addModule("/companion-capture.js").then(() => mark("worklet_ready")),
      ]);
      if (!r.ok) {
        finish(
          r.status === 429
            ? (limitMessage(r) ??
                "Voice session unavailable. Finish any active call or wait for a pending start to expire.")
            : "Companion disabled or unavailable. Check the backend configuration.",
        );
        return;
      }
      const { ticket, seconds } = await r.json();
      if (typeof ticket !== "string" || !/^[a-f0-9]{64}$/.test(ticket) || seconds !== 45)
        throw Error();
      abort.signal.throwIfAborted();
      update("Waiting for microphone");
      mark("mic_requested");
      const media = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
        video: false,
      });
      if (abort.signal.aborted) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      mic = media;
      mark("mic_ready");
      const echo = media.getAudioTracks()[0]?.getSettings?.().echoCancellation;
      echoCancellation = typeof echo === "boolean" ? echo : echo === "all" ? true : undefined;
      for (const track of mic.getTracks()) {
        track.enabled = !muted;
        track.onended = () => finish("Microphone disconnected.");
      }
      update("Connecting · microphone on");
      const url = new URL(`${reviewPrefix}/api/companion/stream`, location.origin);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(url);
      socket = ws;
      ws.binaryType = "arraybuffer";
      // Failed WebSockets fire error before close. Only close carries a code.
      // Never display a server-supplied reason.
      ws.onclose = (event) => {
        const code = event?.code ?? 1006;
        if (code === 1008) finish("Session authorization expired or was rejected.");
        else if (code === 1011)
          finish("Voice bridge stopped (1011). Check the backend diagnostic and usage.");
        else
          finish(
            `Connection closed ${connected ? "during audio" : "during setup"} (${code}). Check usage before retrying.`,
          );
      };
      ws.onopen = () => {
        if (!abort.signal.aborted) {
          mark("ws_open");
          try {
            ws.send(ticket);
          } catch {
            finish("Could not send the session ticket.");
          }
        }
      };
      ws.onmessage = (e) => {
        if (abort.signal.aborted) return;
        try {
          if (e.data === "ended") {
            finish("Agent ended the session.");
            return;
          }
          if (e.data === "listening" && !connected) {
            connected = true;
            mark("capture_start");
            clearTimeout(handshake);
            input = ctx.createMediaStreamSource(media);
            const capture = new AudioWorkletNode(ctx, "companion-capture", {
              numberOfOutputs: 0,
              channelCount: 1,
              channelCountMode: "explicit",
            });
            worklet = capture;
            capture.port.onmessage = ({ data }) => {
              if (abort.signal.aborted) return;
              if (
                ws.readyState !== 1 ||
                ws.bufferedAmount > 32000 ||
                !(data instanceof ArrayBuffer) ||
                data.byteLength !== 1280
              ) {
                finish("Microphone stream interrupted or overloaded. Check usage.");
                return;
              }
              try {
                ws.send(muted ? new ArrayBuffer(1280) : data);
                mark("first_mic_sent");
              } catch {
                finish("Could not send microphone audio. Check usage.");
              }
            };
            input.connect(capture);
            update("Listening");
          } else if (connected && typeof e.data === "string" && /^pcm:[1-9]\d{3,4}$/.test(e.data)) {
            const rate = Number(e.data.slice(4));
            if (rate < 8000 || rate > 96000) {
              finish("Unsupported playback sample rate. Check usage.");
              return;
            }
            playbackRate = rate;
          } else if (e.data === "interrupt") {
            mark("interrupt");
            interrupt();
            mark("queue_cleared");
            if (connected) update("Listening");
          } else if (connected && e.data instanceof ArrayBuffer) {
            mark("first_audio");
            play(e.data);
          } else finish("Unexpected voice bridge message. Check usage.");
        } catch {
          finish("Browser audio setup or playback failed. Check audio device and usage.");
        }
      };
    } catch {
      finish("Could not start. Check microphone permission, audio support and access.");
    }
  }
  void start();
  return {
    stop: () => finish("Conversation ended."),
    mute: (value) => {
      muted = value;
      for (const track of mic?.getAudioTracks() ?? []) track.enabled = !value;
    },
  };
}
