import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Academy } from "./Academy";
import { initial, sheetPlan } from "./journal";
import { readRows, SmartImport } from "./SmartImport";
import { dubFailure } from "./useJob";

const rows = ["squat", "press", "heel", "roll"].map((exercise, i) => ({
  printed: exercise,
  exercise,
  day: i < 2 ? "Monday" : "Thursday",
  sets: 2,
  reps: 6,
  rest: 60,
  minutes: 15,
  equipment: "none",
  note: "Go slowly",
  uncertain: ["rest"],
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function mock(kind: string) {
  const fetch = vi.fn(async (path: string, opts: RequestInit) => {
    if (opts.method === "POST") return Response.json({ state: "queued" }, { status: 202 });
    if (path.endsWith("audio")) {
      const response = new Response(null, { headers: { "Content-Type": "audio/wav" } });
      response.blob = async () => new Blob([new Uint8Array(100)], { type: "audio/wav" });
      return response;
    }
    return Response.json({ mode: "mock", state: "completed", kind, rows });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
test("sheet review refuses unknown moves, adjacent days, missing doses and injected text", () => {
  const data = readRows(rows).map((l) => l.row);
  for (const change of [
    { exercise: "constructor" },
    { day: "Wednesday" },
    { sets: null },
    { reps: 13 },
    { rest: 1 },
    { minutes: 20 },
    { equipment: "dumbbells" },
    { note: "<img>" },
  ]) {
    expect(
      sheetPlan(
        data.map((r, i) => (i === 0 ? { ...r, ...change } : r)),
        initial.plan.prefs,
      ),
    ).toBeNull();
  }
  expect(() => readRows([{ ...rows[0], note: "<script>" }])).toThrow();
  expect(() => readRows([{ ...rows[0], exercise: "__proto__" }])).toThrow();
});
test("review changes the schedule only after separate upload and replacement confirmations", async () => {
  const fetch = mock("sheet"),
    apply = vi.fn();
  render(
    <SmartImport mode="mock" plan={initial.plan} disabled={false} saved={false} apply={apply} />,
  );
  fireEvent.click(screen.getByText(/Import workout sheet/));
  const file = new File(["fictional"], "week.pdf", { type: "application/pdf" });
  fireEvent.change(screen.getByLabelText("Workout document"), { target: { files: [file] } });
  const extract = screen.getByText("Extract workout");
  fireEvent.click(extract);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/permission to submit/));
  fireEvent.click(extract);
  const button = await screen.findByText("Replace weekly plan");
  expect(fetch.mock.calls[0]?.[1].body).toBe(file);
  fireEvent.click(button);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/verified the rows/));
  fireEvent.change(screen.getAllByLabelText("Reps")[0] as HTMLElement, { target: { value: "8" } });
  fireEvent.click(button);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/verified the rows/));
  fireEvent.click(button);
  expect(apply.mock.calls[0]?.[0].sheet[0].reps).toBe(8);
  expect(screen.queryByText("Replace weekly plan")).toBeNull();
});
test("academy requires consent, scopes audio and releases its temporary URL", async () => {
  const fetch = mock("dub");
  const revoke = vi.fn();
  vi.stubGlobal(
    "URL",
    class extends URL {
      static createObjectURL = () => "blob:lesson";
      static revokeObjectURL = revoke;
    },
  );
  render(<Academy mode="mock" />);
  const generate = screen.getByText("Generate sample");
  fireEvent.click(generate);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Dub language"), { target: { value: "ta" } });
  fireEvent.click(screen.getByLabelText(/local lesson demo/));
  fireEvent.click(generate);
  await screen.findByText("Download WAV");
  expect(fetch.mock.calls[0]?.[1].body).toBe(JSON.stringify({ lesson: "heel", target: "ta-IN" }));
  expect(document.querySelector("audio[src^=blob]")?.getAttribute("src")).toBe("blob:lesson");
  expect(fetch.mock.calls.some(([, opts]) => opts.method === "DELETE")).toBe(true);
  const player = screen.getByLabelText("Heel raise");
  const source = screen.getByLabelText("Original English narration") as HTMLAudioElement;
  expect(source.preload).toBe("metadata");
  const pause = vi.spyOn(source, "pause").mockImplementation(() => {});
  fireEvent.play(player);
  expect(pause).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.error(player);
  expect(screen.getByRole("alert").textContent).toContain("Browser playback failed");
  expect(fetch.mock.calls.filter(([, opts]) => opts.method === "POST")).toHaveLength(1);
  fireEvent.click(screen.getByText("Discard audio"));
  await waitFor(() => expect(revoke).toHaveBeenCalledWith("blob:lesson"));
});

test("Academy renders only approved diagnostics, never signed URLs or response fields", async () => {
  const diagnostic = {
    stage: "upload",
    code: "storage_http",
    http: 403,
    message: "private",
    url: "https://host.invalid?sig=private",
  };
  expect(dubFailure({ ...diagnostic, stage: "private" })).not.toContain("private");
  expect(dubFailure({ ...diagnostic, code: "constructor" })).not.toContain("private");
  expect(dubFailure({ ...diagnostic, http: "private" })).not.toContain("private");
  const blocked = dubFailure({ ...diagnostic, stage: "upload_link", code: "signed_job_path" });
  expect(blocked).toContain("Validate upload link · signed_job_path");
  expect(blocked).not.toContain("private");
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ state: "queued" }, { status: 202 }))
    .mockResolvedValueOnce(
      Response.json({ mode: "mock", kind: "dub", state: "failed", diagnostic }),
    )
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  render(<Academy mode="mock" lesson="press" />);
  fireEvent.click(screen.getByLabelText(/local lesson demo/));
  fireEvent.click(screen.getByText("Generate sample"));
  await screen.findByText(/Upload recording · storage_http · HTTP 403/);
  expect(document.body.textContent).not.toContain("private");
  expect(fetch.mock.calls.map(([path]) => path)).toEqual([
    "/api/academy/dub",
    "/api/jobs/status",
    "/api/jobs",
  ]);
  expect((screen.getByText("Generate sample") as HTMLButtonElement).disabled).toBe(true);
});

test("deleted dubbing jobs have a fixed terminal diagnostic", () => {
  const message = dubFailure({ stage: "progress", code: "job_deleted", message: "private" });
  expect(message).toContain("Check progress · job_deleted");
  expect(message).toContain("No automatic retry");
  expect(message).not.toContain("private");
});

test("live dubbing requires local readiness and explicit permission", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const ui = render(<Academy mode="live" readiness="invalid" />);
  expect(screen.queryByText("Generate dub")).toBeNull();
  ui.rerender(<Academy mode="live" readiness="sarvam-only" />);
  expect(screen.getByText(/External storage links/)).toBeTruthy();
  const generate = screen.getByRole("button", { name: "Generate dub" }) as HTMLButtonElement;
  expect(generate.disabled).toBe(true);
  fireEvent.click(screen.getByLabelText(/one paid dub/));
  expect(generate.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText("Dub language"), { target: { value: "ta" } });
  expect(generate.disabled).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});
