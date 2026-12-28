import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "../App";

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

test("live UI with simulated microphone gates consent, disconnects for speech and closes on navigation", async () => {
  const track = Object.assign(new EventTarget(), {
    readyState: "live",
    muted: false,
    enabled: false,
    stop: vi.fn(),
  });
  const getUserMedia = vi.fn(async () => ({
    getTracks: () => [track],
    getAudioTracks: () => [track],
  }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const close = vi.fn(async () => {});
  const sound = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as (() => void) | null,
  };
  const port = {
    onmessage: null as ((event: { data: ArrayBuffer }) => void) | null,
    close: vi.fn(),
  };
  const source = { connect: vi.fn(), disconnect: vi.fn() };
  vi.stubGlobal(
    "AudioContext",
    class {
      sampleRate = 16000;
      state = "running";
      resume = async () => {};
      close = close;
      audioWorklet = { addModule: vi.fn(async () => {}) };
      createMediaStreamSource = () => source;
      decodeAudioData = async () => ({ duration: 1 });
      createBufferSource = () => sound;
    },
  );
  vi.stubGlobal(
    "AudioWorkletNode",
    class {
      port = port;
      connect = vi.fn();
      disconnect = vi.fn();
    },
  );
  const shared = { mode: "live", language: "en" };
  const fetch = vi.fn(async (path: string) => {
    if (path === "/api/health") return Response.json({ ...shared, status: "ok" });
    if (path === "/api/voice")
      return Response.json({
        ...shared,
        enabled: true,
        discussion: { turns: 8, seconds: 300, silence: 25, phrase: 10 },
        settings: { model: "bulbul:v4-flash", speaker: "shubh_enhi_ads" },
      });
    expect(track.enabled).toBe(false);
    if (path === "/api/voice/discussion")
      return Response.json({ ...shared, transcript: "Beginner exercise" });
    if (path === "/api/coach") return Response.json({ ...shared, answer: "Try a gentle walk." });
    if (path === "/api/voice/synthesize")
      return new Response(new Uint8Array(100), {
        headers: { "Content-Type": "audio/wav", "X-RepSense-Mode": "live" },
      });
    throw Error("Forbidden");
  });
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  await screen.findByText("Live · Sarvam 105B");
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Start discussion" });
  fireEvent.change(screen.getByLabelText("Fitness question"), { target: { value: "old draft" } });
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: /automatically send/ }));
  expect(getUserMedia).not.toHaveBeenCalled();
  fireEvent.click(button);
  await screen.findByText("Listening");
  expect(screen.queryByLabelText("Fitness question")).toBeNull();
  expect(screen.queryByText("Quick prompts")).toBeNull();
  expect(document.querySelector(".intelligence")?.getAttribute("data-state")).toBe("Listening");
  expect(track.enabled).toBe(true);
  expect(getUserMedia).toHaveBeenCalledOnce();
  const receive = port.onmessage;
  act(() => {
    for (const level of [1900, 3700, 1400, 4900, 3200, ...Array(23).fill(0)])
      receive?.({ data: new Int16Array(640).fill(level).buffer });
  });
  await screen.findByText("Speaking");
  expect(document.querySelector(".intelligence")?.getAttribute("data-phase")).toBe("emit");
  expect(screen.getByText("Beginner exercise")).toBeTruthy();
  expect(sound.start).toHaveBeenCalledOnce();
  expect(track.enabled).toBe(false);
  expect(port.onmessage).toBeNull();
  act(() => sound.onended?.());
  await waitFor(() => expect(track.enabled).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: /Mute & pause/ }));
  expect(track.enabled).toBe(false);
  fireEvent.click(screen.getByText("Resume discussion"));
  expect(track.enabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Overview" }));
  expect(track.stop).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "AI Coach" }));
  await screen.findByText("Start discussion");
  fireEvent.click(screen.getByText("Show text & manual voice"));
  expect(screen.getByLabelText<HTMLTextAreaElement>("Fitness question").value).toBe("");
  expect(close).toHaveBeenCalledOnce();
  expect(port.onmessage).toBeNull();
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    "/api/health",
    "/api/voice",
    "/api/voice/discussion",
    "/api/coach",
    "/api/voice/synthesize",
    "/api/voice",
  ]);
});
