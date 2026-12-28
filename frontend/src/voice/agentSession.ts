import { apiFetch } from "../access";
// A live session owns its media graph. No clip recorder, transcripts or reconnects.
export type Session = { mute: (muted: boolean) => void; stop: () => void };
export type State =
  | "Authorizing"
  | "Waiting for microphone"
  | "Connecting · microphone on"
  | "Listening"
  | "Speaking · microphone on";
export function companion(
  language: string,
  update: (state: State) => void,
  done: (reason: string) => void,
): Session {
  const abort = new AbortController();
  let mic: MediaStream | undefined;
  let context: AudioContext | undefined;
  let socket: WebSocket | undefined;
  let input: MediaStreamAudioSourceNode | undefined;
  let worklet: AudioWorkletNode | undefined;
  let muted = false;
  let connected = false;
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
    done(reason);
  }
  const deadline = setTimeout(() => finish("Time limit reached."), 45000);
  const handshake = setTimeout(() => finish("Connection timed out."), 20000);
  function fail() {
    finish("Connection closed. Check access and usage before starting again.");
  }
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
      fail();
      return;
    }
    const pcm = new Int16Array(data);
    const buffer = ctx.createBuffer(1, pcm.length, 16000);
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
    head = Math.max(ctx.currentTime, head);
    sound.start(head);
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
      const r = await apiFetch("/api/companion/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-RepSense-Start": "conversation" },
        body: JSON.stringify({ mode: "live", confirmed: true, language }),
        signal: abort.signal,
        redirect: "error",
        cache: "no-store",
      });
      if (!r.ok) {
        finish(
          r.status === 429
            ? "Session limit reached."
            : "Companion disabled or unavailable. Check the backend configuration.",
        );
        return;
      }
      const { ticket, seconds } = await r.json();
      if (typeof ticket !== "string" || !/^[a-f0-9]{64}$/.test(ticket) || seconds !== 45)
        throw Error();
      await ctx.audioWorklet.addModule("/companion-capture.js");
      abort.signal.throwIfAborted();
      update("Waiting for microphone");
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      if (abort.signal.aborted) {
        for (const track of media.getTracks()) track.stop();
        return;
      }
      mic = media;
      for (const track of mic.getTracks()) {
        track.enabled = !muted;
        track.onended = fail;
      }
      update("Connecting · microphone on");
      const url = new URL("/api/companion/stream", location.origin);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(url);
      socket = ws;
      ws.binaryType = "arraybuffer";
      ws.onerror = ws.onclose = fail;
      ws.onopen = () => {
        if (!abort.signal.aborted) {
          try {
            ws.send(ticket);
          } catch {
            fail();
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
                fail();
                return;
              }
              try {
                ws.send(muted ? new ArrayBuffer(1280) : data);
              } catch {
                fail();
              }
            };
            input.connect(capture);
            update("Listening");
          } else if (e.data === "interrupt") {
            interrupt();
            if (connected) update("Listening");
          } else if (connected && e.data instanceof ArrayBuffer) play(e.data);
          else fail();
        } catch {
          fail();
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
