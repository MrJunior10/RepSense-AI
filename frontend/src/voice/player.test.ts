import { afterEach, expect, test, vi } from "vitest";
import { type Language, languages } from "../api";
import { commands, interpret, phrases } from "./phrases";
import { Player } from "./player";
import { announcement } from "./Voice";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
test.each(Object.keys(languages) as Language[])(
  "exact allowlist and local phrases for %s",
  (language) => {
    for (const cmd of commands) {
      expect(interpret(`${phrases[language].commands[cmd]}?`, language)).toBe(cmd);
      expect(interpret(phrases.en.commands[cmd], language)).toBe(cmd);
    }
    expect(Object.values(phrases[language].phrases).every((p) => p.length > 0)).toBe(true);
  },
);
test("mixed speech recognizes only complete, non-destructive commands", () => {
  expect(interpret(" Pause karo!", "hi")).toBe("pause");
  for (const text of [
    "don't pause",
    "pause resume",
    "end workout",
    "start camera",
    "unmute",
    "enable live",
    "reset",
    "pause and open mic",
    "resume! pause!",
    "pause;",
    "",
  ])
    expect(interpret(text, "hi")).toBeNull();
});
test("events follow real transitions including priority at the last reps", () => {
  const setup = {
    status: "setup" as const,
    calibrated: false,
    reps: 0,
    target: 7,
    interruptions: 0,
    event: null,
  };
  const active = { ...setup, status: "active" as const, calibrated: true };
  expect(announcement(setup, { ...setup, calibrated: true })).toBe("ready");
  expect(announcement(setup, active)).toBe("start");
  expect(announcement(active, { ...active, interruptions: 1 })).toBe("lost");
  const rep = { ...active, reps: 5, event: { type: "rep" as const, at: 500 } };
  expect(announcement(active, rep)).toBe("five");
  expect(announcement(rep, rep)).toBeNull();
  expect(announcement(rep, { ...rep, reps: 6 })).toBe("near");
  expect(
    announcement(rep, { ...rep, status: "ended", reps: 7, event: { type: "complete", at: 600 } }),
  ).toBe("complete");
  expect(announcement(rep, { ...rep, status: "ended" })).toBeNull();
});

function playback() {
  vi.useFakeTimers();
  const response = () =>
    new Response(new Uint8Array(80), {
      headers: { "Content-Type": "audio/wav", "X-RepSense-Mode": "mock" },
    });
  const request = vi.fn().mockImplementation(async () => response());
  vi.stubGlobal("fetch", request);
  const pause = vi.fn();
  const play = vi.fn().mockResolvedValue(undefined);
  const revoke = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: revoke });
  class Sound {
    static current: Sound;
    constructor() {
      Sound.current = this;
    }
    onended: (() => void) | null = null;
    volume = 0;
    pause = pause;
    play = play;
    removeAttribute = vi.fn();
  }
  vi.stubGlobal("Audio", Sound);
  const report = vi.fn();
  const player = new Player({ mode: "mock", model: "mock", speaker: "test-tone" }, "en", report);
  return { player, report, request, pause, play, revoke, response, sound: () => Sound.current };
}
test("one active and one pending cue, no overlap, priority and memoized generic audio", async () => {
  const s = playback();
  s.player.cue("start");
  s.player.cue("start");
  s.player.cue("near");
  await vi.advanceTimersByTimeAsync(2300);
  expect(s.play).toHaveBeenCalledOnce();
  s.player.cue("five");
  await vi.advanceTimersByTimeAsync(2300);
  s.player.cue("near");
  expect(s.request).toHaveBeenCalledOnce();
  s.sound().onended?.();
  await vi.advanceTimersByTimeAsync(1);
  expect(s.play).toHaveBeenCalledTimes(2);
  expect(s.request.mock.calls[1]?.[1].body).toContain("One more");
  s.player.cue("pause");
  await vi.advanceTimersByTimeAsync(2300);
  expect(s.revoke).toHaveBeenCalledTimes(2);
  s.player.cue("start");
  await vi.advanceTimersByTimeAsync(1);
  expect(s.request).toHaveBeenCalledTimes(3);
  expect(s.play).toHaveBeenCalledTimes(4);
  s.player.dispose();
});
test("mock sound stays attached until ended, rejection is visible and never retries", async () => {
  const s = playback();
  s.player.read("preview");
  await vi.advanceTimersByTimeAsync(1000);
  expect(s.sound().volume).toBe(0.8);
  expect(s.revoke).not.toHaveBeenCalled();
  s.sound().onended?.();
  expect(s.revoke).toHaveBeenCalledOnce();
  s.play.mockRejectedValueOnce(Object.assign(new Error(), { name: "NotAllowedError" }));
  s.player.read("preview");
  await vi.advanceTimersByTimeAsync(2000);
  expect(s.report).toHaveBeenLastCalledWith(expect.stringContaining("Playback blocked"), false);
  expect(s.request).toHaveBeenCalledTimes(2);
  expect(s.revoke).toHaveBeenCalledTimes(2);
  s.player.read("preview");
  expect(s.play).toHaveBeenCalledTimes(3);
  expect(s.request).toHaveBeenCalledTimes(2);
  s.player.dispose();
});
test("tracking recovery cancels a delayed loss announcement", async () => {
  const s = playback();
  const late = Promise.withResolvers<Response>();
  s.request.mockReturnValueOnce(late.promise);
  s.player.cue("lost");
  s.player.recovered();
  late.resolve(s.response());
  await vi.advanceTimersByTimeAsync(100);
  expect(s.play).not.toHaveBeenCalled();
});

test("microphone and mute suppress playback, private answers never cached", async () => {
  const s = playback();
  s.player.read("private");
  await vi.advanceTimersByTimeAsync(1);
  s.player.setVolume(0.4);
  expect(s.sound().volume).toBe(0.4);
  s.player.listen(true);
  s.player.cue("pause");
  expect(s.pause).toHaveBeenCalledOnce();
  expect(s.request).toHaveBeenCalledOnce();
  s.player.listen(false);
  s.player.read("private");
  await vi.advanceTimersByTimeAsync(1);
  expect(s.request).toHaveBeenCalledTimes(2);
  s.player.mute(true);
  s.player.read("another");
  expect(s.request).toHaveBeenCalledTimes(2);
  expect(s.revoke).toHaveBeenCalledTimes(2);
});
test("a stale response cannot play after disposal, a 402 never retries", async () => {
  const s = playback();
  const late = Promise.withResolvers<Response>();
  s.request.mockReturnValueOnce(late.promise);
  s.player.cue("ready");
  s.player.dispose();
  late.resolve(s.response());
  await vi.advanceTimersByTimeAsync(100);
  expect(s.play).not.toHaveBeenCalled();
  s.request.mockResolvedValueOnce(new Response("", { status: 402 }));
  s.player.read("short answer");
  await vi.advanceTimersByTimeAsync(60000);
  expect(s.report).toHaveBeenCalledWith(expect.stringContaining("credits exhausted"), false);
  expect(s.request).toHaveBeenCalledTimes(2);
});
