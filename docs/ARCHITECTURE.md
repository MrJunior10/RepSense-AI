# RepSense AI architecture · Phase 9.2

[Phase 9.2](PHASE_9_2.md) adds a consent-gated, half-duplex input to the existing conversation. `DiscussionPanel` binds the React thread to `Discussion` and `discussionAudio`. The existing companion worklet delivers local PCM frames. Only a bounded, completed utterance goes to the speech route. The manual voice workflow remains separate. `coach_policy.py` triages incoming text, prior pairs and replies. `X-RepSense-Guidance: local` distinguishes local guidance without changing the JSON body. The independent managed bridge requires a version-bound policy acknowledgement and interrupts on detected violations in delivered transcripts.

[Phase 9.1](PHASE_9_1.md) keeps conversation state above the routed pages. Live health adds a local dubbing readiness category and distinguishes missing voice or agent configuration. No provider is called by discovery. Dubbing diagnostics pass only a fixed stage, a category and an optional numeric upstream failure status through the existing capability-protected job status endpoint. The browser maps these to fixed copy, then releases the job. Original sources, exact destinations and no-cloning checks remain mandatory.

[Phase 9](PHASE_9.md) adds a responsive shell with ten allowlisted hash destinations and browser history. App owns coaching state, plan, log, journal, drafts, daily overrides, slot and translation. Route changes unmount device controls and transient previews. The Live Training leave guard also handles hash navigation. Only explicit browser copies of the validated plan, entries and reflections persist. Overview derives local-week values from manual logs. Changing the plan clears stale translations. No account or new dependency was introduced.

`GET /api/academy/source/{lesson}` serves one of three fixed, hash-verified recordings. The mock reply player can hold one blocked synthetic tone until an explicit playback gesture or cleanup. The managed conversation uses its own short-lived graph. The [weekly connector](../backend/app/weekly_connector.py) is a separate factory with no default mount or network listener. It requires an authenticated session subject, ephemeral bearer and a confirmed frozen snapshot. See [protocol limits](PHASE_9.md#cowork).

[Phase 8](PHASE_8.md) adds `POST /api/plan/review` (Gemma 4 31B), `POST /api/companion/session` (one-use local authorization) and `WS /api/companion/stream` (managed session using the SDK's message models). Health headers advertise enabled paths without contacting Sarvam. Direct browser connections to Sarvam remain forbidden. A dedicated streaming worklet is used only after explicit live consent. The earlier six-second clip workflow is separate. Weekly export is local. No Cowork data endpoint is mounted in the application.

[Phase 7](PHASE_7.md) adds asynchronous, single-process jobs in `jobs.py`. The browser uses same-origin raw uploads for sheets, typed JSON for dubbing and an ephemeral random header for status, audio and local deletion. `sheets.py` checks PNG and classic PDF structure, owns the extraction schema and filters results. `academy.py` binds fixed lessons to hashes and validates signed transfers and WAV exports. See Phase 7 for caps, timeouts, privacy and deployment prerequisites. Vision, CSP and speech capture are unchanged.

[Phase 6](PHASE_6.md) adds `feature_routes.py` for same-origin exercise search, workout changes, journal dictation and local usage. `feature_client.py` limits outbound operations to three fixed HTTPS routes. `discovery.py` owns the non-personal index, `adaptation.py` validates typed decisions, and `dictation.py` composes short clips. The journal has its own browser storage key and opt-in control. No journal text goes to these endpoints. Recording consent and sending are separate.

[Workout Planner](PHASE_5.md) keeps the plan and manual log in React, with an optional validated browser copy. Two explicit same-origin actions cross the FastAPI boundary. The planner sends preferences for structured exercise selection and uses a separate translation request for approved cues. Neither action accepts history, media or arbitrary text. Live Training stays at Phase 4.1.

## Runtime and trust boundaries

```text
Browser on 127.0.0.1:5173
  React + TypeScript + Tailwind CSS
  User starts video -> frame scheduler -> local Pose Landmarker worker
        |                                      |
   mirrored preview <------- overlay <---- body points
                                               |
                            geometry -> selected analyzer -> session
                                               |
                            local summary -> explicit coaching action
  GET /api/health                 POST /api/coach
       |                                |
       +------------ Vite proxy --------+
                         |
               FastAPI on 127.0.0.1:8000
               validation and rate limit
                         |
                   Coach protocol
                  /              \
       MockCoach                 SarvamCoach
       local cues                HTTPS to Sarvam 105B
```

Overview routes to the chosen exercise or a dedicated AI Coach. The browser keeps the draft and up to 12 completed exchanges in memory with reply language and mode. Each submit takes a snapshot. The pending controller guards double submissions and stale completion. Failure preserves the draft and thread. Reset aborts locally. The keyboard-scrollable thread and editable composer coexist. Speech playback is mutually exclusive with recording. Selecting a prompt replaces the draft. Chat uses no persistent storage. There are no analytics or remote fonts. Training mounts separately, keeps the session in memory and discards it on navigation. Pose frames are processed transiently. A paused preview stays on, skips new inferences and excludes paused time. Hiding the document ends capture. See [Pose engine](POSE_ENGINE.md).

Vite proxies relative `/api/` requests for development and preview. Both services bind to loopback. The API checks Host and fixed-length POSTs and allows no cross-origin client. Vite disables dotenv loading. Permissions Policy limits camera and microphone to self and denies location. CSP restricts worker creation and connections to local sources with a loopback WebSocket allowance for dev updates. Keep these headers on worker responses too. Voice discovery exposes mode, non-secret model and speaker IDs and attempt counters.

The interface distinguishes per-exercise visibility from a qualifying start, timed hold and active counting. Local text diagnostics use allowlisted labels, derived values and counters. A user can explicitly copy a snapshot. The selected arm and diagnostic fields do not enter the workout API. Setup, pause, loss and reacquisition holds are excluded from active time. Being visible does not imply counting is active. A failed inference ends capture. A GPU error enables an explicit CPU-only start on the next attempt. No coaching request accompanies a camera retry. Development and preview policies block outbound SDK usage logging. See [logging limitations](POSE_ENGINE.md#sdk-usage-logging).

## Phase 4 exercise boundary

[The registry](../frontend/src/training/exercises.ts) pairs each exercise with its setup, analyzer configuration, phases, cues, measurements and summary conversion. Squats retain the original state machine. The new analyzers share [cycle timing and transitions](../frontend/src/training/cycle.ts) and use exercise-specific arm or leg measurements. One camera, detector, overlay, feedback scheduler and active timer serve the selected set.

Switching ends the old session, invalidates camera callbacks, clears any armed start, unmounts voice input and playback, and requires explicit camera start and calibration. The target carries over. Reset keeps the exercise. Switching, reset and in-app navigation check for recorded active or paused reps before discarding. Hidden-page cleanup always releases hardware. Summary unmount aborts the client request. Cancellation cannot reverse upstream charges. Camera sessions never populate manual history.

## Phase 3 voice boundary

See [voice design and budgets](VOICE.md) and [owner acceptance](VOICE_ACCEPTANCE.md). A local AudioWorklet produces mono PCM. Explicit Send clip passes a validated WAV to Saaras via FastAPI. The workout interpreter matches complete allowlisted commands locally. General questions enter the editable draft and require another action. Opt-in workout cues and requested replies use Bulbul through a separate budget. Mock routes use fixed samples and a tone.

## Source map

```text
frontend/
  public/mark.svg, sprint.png, squat.png, models/   local brand and pinned Lite model
  public/mediapipe/                                generated runtime and notices
  checks/pose.html                                 development-only browser check
  vite.config.ts                                  serving, checksum, proxy and headers
  src/App.tsx, api.ts, styles.css                   navigation, general coach and API
  src/voice/                                      capture, commands, UI, queue and speech API
  public/voice-capture.js                         same-origin AudioWorklet
  src/training/
    camera.ts, detector.ts, pose.worker.ts, landmarker.ts
    geometry.ts, framing.ts, Diagnostics.tsx, exercises.ts, squat.ts, cycle.ts, arms.ts, lunge.ts, session.ts, types.ts
    ExercisePicker.tsx, Training.tsx, Summary.tsx, training.css
    poseCheck.ts, fixtures.ts, *.test.ts(x)
backend/
  app/main.py, models.py                           API, budget guard and data contracts
  app/mock.py, sarvam.py, diagnostics.py           providers and redaction
  app/voice.py, voice_routes.py                    STT, TTS, WAV validation and limits
  tests/test_api.py, tests/test_voice.py          offline API and speech tests
  smoke_live.py                                    owner-only paid tool
docs/                                             acceptance, validation and evidence
```

## API

| Method and path | Request | Result |
| --- | --- | --- |
| `GET /api/health` | No parameters | `{"status":"ok","mode":"mock"}` or the equivalent with `live`. No remote probe. |
| `POST /api/coach` | `{"question":"How do I warm up before a run?","language":"ta","mode":"mock"}` | `{"answer":"…","language":"ta","mode":"mock"}` |

The same POST also accepts a workout instead of a question. An illustrative synthetic request follows.

```json
{
  "mode": "mock", "language": "hi",
  "workout": {
    "exercise": "bodyweight_squat", "reps": 4, "target": 10,
    "active_ms": 12530, "interruptions": 1,
    "mean_rep_ms": 1550, "mean_knee_bend_deg": 67
  }
}
```

The Pydantic union discriminates by `exercise`. In addition to common totals and `mean_rep_ms`, exactly one observation is required, even at zero reps.

| ID | Only accepted observation | Meaning |
| --- | --- | --- |
| `bodyweight_squat` | `mean_knee_bend_deg` | Mean peak change from standing |
| `push_up` | `mean_elbow_bend_deg` | Mean peak change from the top |
| `bicep_curl` | `mean_elbow_bend_deg` | Mean peak change from the selected arm-down position |
| `alternating_side_lunge` | `mean_hip_shift_pct` | Mean peak lateral change in percent of ankle spacing |

The client picks these fields explicitly. The strict workout schema rejects coercion, unknown fields at either level, mixed question/workout requests and inconsistent timing. Counts must be 0 to target, target 1–50, active time 0–86,400,000 ms and interruptions 0–144,001. Both averages must be null at zero reps and present otherwise. Mean rep time is at least 650 ms, bounded by active time per rep with integer rounding tolerance. Angular changes are 1–180 degrees. Lateral change is 1–100 percent of stance width. Metrics are untrusted client reports, unsuitable for verifying achievements.

The server selects the provider once at startup. The request's `mode` is an expectation, required for workouts and defaulting to mock for questions. A mismatch returns 409 before execution. A caller cannot switch the provider. Health cannot confirm key validity, available credits or service availability.

Pydantic rejects extra fields, unsupported language codes, empty or punctuation-only questions, unsupported control characters, and questions longer than 500 Unicode code points after trimming. The editor uses the browser's stricter 500 UTF-16-unit maximum. Joiners needed for Indian scripts are accepted. JSON POSTs require a valid content length of up to 8 KiB. Only the speech upload accepts audio/wav up to 192,044 bytes. Oversized bodies, transfer encoding and unsuitable content types are refused before Pydantic parsing.

Each process allows eight validated coaching submissions per sliding minute across all users. The monotonic clock and bounded deque live on a single async event loop. Failed requests that reach a provider count toward the limit. The window resets on process restart. Health checks do not use the allowance.

| HTTP status | Meaning |
| --- | --- |
| 409 | Mode changed. Reload and check the badge. |
| 411, 413, 415 | Missing fixed length, payload too large or wrong content type. |
| 422 | Invalid JSON, text, session, mode or language. Raw input is omitted. |
| 429 | Local limit reached. `Retry-After` reports seconds. |
| 502 | Network, unexpected provider, invalid or incomplete response error. |
| 503 | Provider access denied or upstream rate limit. |
| 504 | Upstream or total request deadline expired. |

## Provider contract

- `backend/app/models.py` defines typed request, response, mode, language and `Coach` protocol. `create_app` accepts a provider for testing. Runtime configuration reads only the mode and, when live, the backend key. `SecretStr` masks the key in standard representations.
- `mock.py` maps common terms to local sample answers. For workouts it reports the actual count versus target, then selects a framing tip if interrupted or a rest cue otherwise. It performs no networking.
- `sarvam.py` issues one `POST https://api.sarvam.ai/v2/chat/completions` with `api-subscription-key`. The system prompt specifies language, native script, beginner guidance and gradual progression. Each validated exercise selects a fixed variation, measurement explanation and camera tip. The prompt distinguishes observations from guidance and forbids conclusions about technique, resistance, calories, growth, injury risk or ability. For conversational coaching an optional `history` array holds up to four complete `{question, answer}` pairs. The client selects the newest contiguous suffix fitting the 8 KiB UTF-8 JSON limit. The server assigns alternating user and assistant roles after its system instruction, then appends the current question. The pairs are untrusted context and cannot include role fields. Prior answers are limited to 4,000 code points. Workout requests reject chat fields. Multi-turn HTTP failures suppress provider text and identifiers. No model choice, URL, token parameter or system role comes from the caller.
- The request selects `sarvam-105b` and caps generation at `max_tokens: 1024`. The prompt asks for one to three complete sentences in at most 55 words. HTTPX sends the JSON string `"reasoning_effort": "none"` to disable thinking, following [Sarvam’s model table](https://docs.sarvam.ai/api/token-factory/models) and [Pipecat production guide](https://docs.sarvam.ai/api/integration/pipecat-production-guide). An offline test checks the serialized HTTP request bytes. The 500-character input limit and fixed system message also bound input size. No tools, streams, retries, redirects, history or environment proxy inheritance are used.
- HTTPX uses a four-second connect timeout, twelve-second operation timeout and fifteen-second total deadline. The browser times out after five seconds for health and twenty for coaching. A timeout can still incur charges. No automatic replay occurs.
- A successful result must have exactly one choice, `finish_reason` equal to `stop` and a nonempty text message within 4,000 characters. Only trimmed `choices[0].message.content` is returned. Reasoning fields, headers, upstream error bodies and provider exceptions are excluded. React escapes plain text. No generated HTML is executed.

The manual check uses the same FastAPI route through an in-process HTTPX ASGI transport. Only its provider instance reports sanitized prompt, completion, total and reasoning token counts. It reports them before finish-reason validation so truncated completions can be investigated without exposing text. The browser contract excludes usage. Offline tests inject a synthetic HTTP transport and block the default HTTPX network transport. Never run a paid test as part of development checks.

## Security and limits

The API sends `Cache-Control: no-store` on coaching and health responses. The documented Uvicorn command disables access logging and forwarded headers. Never log raw messages, summaries, credentials or upstream bodies. In live mode Sarvam receives the selected context and language instruction. Its own retention policies apply. Users should omit personal data.

This design assumes a trusted, single-user Windows machine. Loopback and host checks are not user authentication. A local process could use an enabled live server. The local limiter does not enforce a daily or billing cap. Before public access, add authenticated access, TLS, shared quotas, a durable credit ceiling, restricted proxy configuration and a review of logging, retention and abuse controls. Prompt instructions cannot guarantee safe or correct model outputs.

No database is opened. `WorkoutRepository` defines save, list and clear for consented summaries, without a storage implementation. A future backend repository would own SQLite migrations, transactions, deletion and user-scoped queries.

## Distribution review

No new packages, remote assets or model weights were introduced in Phase 4 or 4.1. Retain the packaged Lite model license and SDK LICENSE and NOTICE files described in [Pose engine](POSE_ENGINE.md). Before commercial redistribution, inventory exact locked dependencies and transitive notices, review font and icon redistribution terms, generated artwork rights, model provenance and any modification notices. Review Sarvam’s current commercial terms, speech persona permissions and data handling separately. Local testing conveys no legal clearance or commercial validation.

## References for maintainers

Sarvam's [documentation](https://docs.sarvam.ai/), [quickstart](https://docs.sarvam.ai/api/getting-started/quickstart), [chat guide](https://docs.sarvam.ai/api/token-factory/chat-completions), [v2 request schema](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2), [authentication guide](https://docs.sarvam.ai/api-reference/authentication) and [AI developer instructions](https://docs.sarvam.ai/api/developer-tools/build-with-ai) informed the REST contract. Recheck these sources when changing it. No Sarvam MCP client or vendor SDK is required at runtime.

Dependency references include [React versions](https://react.dev/versions), [Vite](https://vite.dev/guide/), [Tailwind's Vite plugin](https://tailwindcss.com/docs/installation/using-vite), [Vitest](https://vitest.dev/guide/), [Testing Library](https://testing-library.com/docs/react-testing-library/intro/), [Biome](https://biomejs.dev/guides/getting-started/), [FastAPI](https://fastapi.tiangolo.com/release-notes/), [Pydantic](https://docs.pydantic.dev/latest/install/), [HTTPX](https://www.python-httpx.org/), [Uvicorn](https://uvicorn.dev/installation/), [pytest](https://docs.pytest.org/en/stable/getting-started.html) and [Ruff](https://docs.astral.sh/ruff/installation/).
