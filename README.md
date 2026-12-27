# RepSense AI

**Your Body. Your Language. Your AI Trainer.**

Sarvam AI Hackathon · Hit the Gym · Phase 8 (local)

**Review plan** in My week runs independent checks. The live reviewer uses Gemma 4 31B through Token Factory. **Fitness companion** in AI Coach rehearses controls in mock mode. The separate live Voice Agents relay is disabled by default. **Weekly review for Cowork** beside Activity creates a local, editable handoff. No automatic uploads. See [Phase 8 setup and acceptance](docs/PHASE_8.md) and the [eleven-product tracker](docs/SARVAM_PRODUCTS.md). Backend requirements now pin the Sarvam conversation SDK and WebSocket transport.

**My week** now includes a fictional workout sheet, reviewed two-day imports and an Exercise Academy. For local synthetic tutorial audio, run `.\backend\prepare_academy.ps1` once on Windows with Microsoft Zira Desktop if the files are absent. Keep the backend in mock mode. [Setup, limits and Phases 5–7 acceptance](docs/PHASE_7.md). Both paid jobs are off by default.

**Find exercises** in My week or AI Coach. Preview swaps and changes before applying them. **Journal** keeps editable reflections separate from workout totals. Mock mode provides keyword ranking, English change rules and a fixed voice sample. The live paths use Token Factory embeddings, Prism decisions and Dictate, with verification pending. [Phase 5 and 6 acceptance](docs/PHASE_6.md) · [Service tracker](docs/SARVAM_PRODUCTS.md)

**My week** works without a camera. Set your goal, experience, time, equipment and training days. Apply a weekly routine locally, or explicitly request exercise choices and translate the plan cues. Log actual minutes to see your four-week activity. Saving on this browser is optional. [Planner guide and acceptance steps](docs/PHASE_5.md) · [Integration plan](docs/SARVAM_PRODUCTS.md)

Choose an exercise, set a target and count complete movements on your device. Review the set, then choose whether to share its summary for coaching in your language. AI Coach also works without a camera.

| Exercise | Camera and minimum starting hold | One counted rep |
| --- | --- | --- |
| Bodyweight squat | Side view at hip height, full body, standing naturally for 1.3 s | Lower and return to standing |
| Push-up | Low side view, hands through feet visible, top of a floor push-up on toes for 0.36 s | Lower and return to the top |
| Bicep curl | Selected side at elbow height, shoulder, elbow and wrist visible, arm down for 0.6 s | Curl and lower the selected arm only, no weight needed |
| Alternating side lunge | Front view at hip height, both legs visible, centered with feet planted comfortably wide for 0.9 s | Shift and lower to one side and return to center. Start either side, then alternate. Two returns count two. |

See [movement limits](docs/POSE_ENGINE.md#phase-4-exercise-profiles) and the [short Phase 4.1 owner checklist](docs/OWNER_ACCEPTANCE.md). Phase 4 owner feedback included a 3/3 squat set, exhausting push-up setup and poor curl counting. These revisions have synthetic coverage only. Side lunges still await physical testing.

![RepSense AI sprint artwork](frontend/public/sprint.png)

**Mock mode is the default.** It works without a key. Live text coaching uses Sarvam 105B and consumes credits. The owner verified Hindi and Bengali text coaching in Phase 1 and observed the camera, overlay and full squat counts in Phase 2. Workout coaching has mock and offline HTTP contract coverage. A controlled webcam tally, the updated setup flow on hardware and live workout coaching remain pending. The full camera recovery checklist remains open. Saaras and Bulbul have offline coverage only.

**Try [multilingual voice](docs/VOICE.md)** in AI Coach or Live Training. Mock mode uses a labeled English transcript fixture and a short test tone. Voice coaching is opt-in. In live mode the microphone records only on request, stops at six seconds and waits for **Send clip**. Cloud speech and live coaching use credits.

## Try it on Windows

Use PowerShell in the project root. The examples use `D:\Downloads\repsense-ai`. Adjust that path if you move the project.

| Tool | Tested version | Purpose |
| --- | --- | --- |
| [Python](https://www.python.org/downloads/windows/) with the `py` launcher | 3.13.7 | API, provider and tests |
| [Node.js](https://nodejs.org/) with npm | 22.23.2 and npm 10.9.8 | Frontend toolchain |
| [Git for Windows](https://git-scm.com/download/win) | 2.51.0 | Local version control |

Use Python 3.13 and a recent Node 22 LTS release. The commands call the virtual environment directly and use `npm.cmd` to avoid PowerShell script-policy problems. No activation or execution-policy change is required.

### First-time installation

Skip this step if the project virtual environment and frontend dependencies are already installed.

```powershell
Set-Location 'D:\Downloads\repsense-ai'
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
Set-Location frontend
npm.cmd ci
```

`backend/requirements.txt` pins the Windows environment including tests and lint tools. `requirements.in` lists direct dependencies. `frontend/package-lock.json` pins the npm dependency tree, including Tasks Vision 1.5.0. Run `npm.cmd ci` again when upgrading from Phase 1. Vite verifies the bundled Lite model and copies the locked runtime locally. No model download at workout time.

### Terminal 1  ·  FastAPI

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

### Terminal 2  ·  Vite

Use a separate terminal without backend secrets.

```powershell
Set-Location 'D:\Downloads\repsense-ai\frontend'
npm.cmd run dev
```

Open [RepSense AI](http://127.0.0.1:5173/). Check for **Mock mode**. If a previous server is still running, close it in its own terminal before starting that service. Restart an older backend to load the Phase 4 summary contract.

1. Choose **Start workout**, select an exercise and set 1–50 reps. The labeled examples disappear during capture.
2. Follow the selected camera guide in good light. Press **Start camera** and allow video. Tracking stays local. Camera permission never requests audio.
3. Check the joint visibility readout while at rest. For push-ups, choose a low side view and press **Start workout** before lifting into position. Hold until the bar fills. If you calibrated first, press **Start workout** when ready. Wait for **Counting reps**. Use a comfortable range and stop for pain, dizziness or unusual discomfort.
4. Pause to rest. Resume requires a new hold. **End**, **Stop camera** or reaching the target releases capture and shows the summary. Reset or switching clears the set. Switching turns off voice and requires a fresh camera start. With recorded reps, confirm before resetting, switching or leaving via navigation. Hiding the tab shuts down capture.
5. For a missed movement, stop and expand **Local diagnostics** before resetting. **Copy diagnostic snapshot** copies sanitized status text only. No video or coordinates are included. You can stop after one attempt.
6. Optionally select a language and **Get session coaching** to share only the displayed aggregates, exercise and language. **Restart** returns to setup. No set history is saved.

For text alone, open **AI Coach**, select **हिन्दी**, choose a prompt and press **Get coaching** or **Ctrl + Enter**. Edit or clear the question after reading the sample. Press Ctrl + C in each server terminal to stop.

For a microphone-free check, open **AI Coach**, choose **Try sample transcript**, edit the question and press **Get coaching**. **Play mock tone** checks audio delivery. In **Live Training**, enable **Voice coach** for event tones and the mock command selector during an active or paused set. See [acceptance and separate owner-only live checks](docs/VOICE_ACCEPTANCE.md).

The [direct health check](http://127.0.0.1:8000/api/health) and [proxied health check](http://127.0.0.1:5173/api/health) should both show `{"status":"ok","mode":"mock"}`. A health check reads local state only.

### Check the API through Vite

This request explicitly requires mock mode. A live backend will reject it before calling Sarvam.

```powershell
$body = @{ question = 'How should I warm up before a run?'
           language = 'en'
           mode = 'mock' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:5173/api/coach' -ContentType 'application/json' -Body $body
```

## Modes and languages

| Backend setting | Behavior |
| --- | --- |
| `REPSENSE_MODE=mock` or absent | Deterministic local cues. No Sarvam traffic. |
| `REPSENSE_MODE=live` | Requires `SARVAM_API_KEY` in the backend process. Voice stays disabled unless separately enabled. Each submitted question or coaching summary can incur charges. |
| Invalid mode or missing live key | Startup fails. No silent fallback. |

[.env.example](.env.example) documents the variables. No file needs to be copied. The backend reads process variables only. Never put a key in the frontend, a browser, a command argument, source control or a screenshot. For independent verification, follow the [one-request live test](docs/LIVE_SMOKE_TEST.md). It leaves the mock app unchanged.

The reply selector supports English, Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi and Odia. The UI is in English. Mock replies cover squat form, a running warm-up, a cool-down and counts for each supported exercise with rest or framing advice. Keyword matching can miss regional wording, mixed scripts and symptoms. Other questions may receive a general sample. Live coaching sends the current question or aggregate session JSON with language-specific instructions to Sarvam. Video, individual readings and landmarks stay out of the request.

## Run checks

Tests use synthetic data and local transports. No running server or live account is needed.

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .

Set-Location ..\frontend
npm.cmd run lint
.\node_modules\.bin\biome.cmd check public/voice-capture.js
npm.cmd test
npm.cmd run build
```

To inspect the production build locally, keep the API running, use `npm.cmd run preview` in `frontend` and visit [port 4173](http://127.0.0.1:4173/). A future deployment needs a same-origin reverse proxy for `/api/`. Vite development and preview servers are for local use.

## Troubleshooting

- **Voice** — mock defaults to samples and tones. If disabled, start the mock backend with `REPSENSE_VOICE=on` as shown above. If the route is missing, restart the updated backend and verify [local voice status](http://127.0.0.1:5173/api/voice). Select **Check voice again** for a manual capability check. Reload after a mode change. Mock mode never needs microphone permission.
- **Camera unavailable** — use a current browser at the exact loopback address. Check site permission and close other apps using the camera. Select **Retry camera**. If tracking drops, check the selected exercise’s camera guide and repeat its hold.
- **Pose inference stopped** — capture has ended. If offered, select **Start camera with CPU** for a fresh attempt without GPU delegation. After a mid-set failure, review the summary and restart first. The CPU option persists until you leave training. A blocked SDK logging message is separate from an inference failure. Keep the network restrictions enabled.
- **Model unavailable** — verify the [model checksum and runtime](docs/POSE_ENGINE.md), reinstall with the lockfile and check browser graphics support. Run the [local detector check](http://127.0.0.1:5173/checks/pose.html) in development for blank and illustrated input without a camera.
- **Offline** means the browser could not verify the backend mode. Start FastAPI, check both health URLs and select **reconnect**. Use the exact loopback URLs above.
- **Port in use** means a server may already be running. Check health first. Stop your existing instance before launching another. Vite intentionally keeps the documented port.
- **Mode changed** means the server restarted with different settings. Reload and read the mode badge before resubmitting.
- **Rate limited** means the local window is full. Wait one minute. In live mode check account usage before retrying any failure.
- **Missing script glyphs** can indicate absent system fonts. Use a current browser with Windows language support enabled for the selected script.

## Scope and design

This build runs locally for one user. My week can save preferences, a plan and manual sessions in this browser. There are no accounts, always-on listening or analytics. It offers general fitness guidance only. Single-camera angles are approximate. Do not enter sensitive health details.

- [Pose engine](docs/POSE_ENGINE.md) describes local inference, geometry, third-party notices and limitations.
- [Exercise evaluation](docs/EXERCISE_VALIDATION.md) separates synthetic coverage from real counts.
- [Competition tracker](docs/HACKATHON_TRACKER.md) lists evidence, draft updates and remaining requirements.
- [Product requirements](docs/PRODUCT_REQUIREMENTS.md) cover users, capabilities and limits.
- [Architecture](docs/ARCHITECTURE.md) describes data flow, interfaces, official references and safeguards.
- [Roadmap](docs/ROADMAP.md) defines the acceptance criteria for each phase.
- [Engineering instructions](AGENTS.md) apply to future changes.
- [Artwork notes](docs/ARTWORK.md) document the original illustrations and setup diagrams.

React, TypeScript and Tailwind CSS live in `frontend/src`. FastAPI and the provider implementations live in `backend/app`. Browser assets and fonts are served locally. The app uses Inter and Anton via Fontsource and icons from Lucide.
