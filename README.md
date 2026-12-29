# RepSense AI

**Sarvam Year-End Hackathon 2026 · Hit the Gym** | Built by **Souvick Bouri**

[Try the live app](https://repsense-ai.onrender.com/) · [Watch the YouTube demo](https://www.youtube.com/watch?v=y90K-KQCNTI) · [Run locally](#run-locally)

RepSense AI is a multilingual fitness coach that combines Sarvam language and speech services with on-device camera guidance.

With 15 minutes, no equipment and unfamiliar exercise instructions, it can be hard to know where to start. RepSense builds a plan around your constraints, explains the movements in your language and uses the activity you choose to share to suggest your next session.

## Try the coaching loop

Open [RepSense AI](https://repsense-ai.onrender.com/) and choose **Get started**. The public workspace requires no RepSense login. Check the mode indicator before starting. Live actions can consume project credits.

1. **Plan.** In **Overview → Plan with Coach**, try “I want to build strength in 15 minutes with no equipment.” Choose **Beginner** and two days per week, then review and approve the plan.
2. **Understand.** In **Workout Planner**, translate the cues into Bengali or Hindi. Compare the sets and reps, then request an **Independent plan review**.
3. **Practise.** Open an exercise guide or try **Live Training**. With camera permission, RepSense estimates reps for bodyweight squats, push-ups, bicep curls and alternating side lunges.
4. **Reflect.** Log the completed session and actual minutes in **Workout Planner**. Check **Progress & Insights**, then choose **Plan my next workout**. Review the activity summary before sharing it and decide whether to apply the recommendation.

You can also import a PDF or PNG workout sheet, find exercise alternatives, dictate an editable journal entry and listen to lessons in **Exercise Academy**. The language selector covers English, Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil and Telugu. Language coverage varies by feature.

## Sarvam products used

| Product | Role in RepSense |
| --- | --- |
| **Sarvam 105B** | Answers coaching questions and selects eligible movements for a proposed workout. RepSense validates the plan before the user applies it. |
| **Sarvam Prism** | Classifies requests to adapt a workout. RepSense uses the detected intent to propose a change for review. |
| **Saaras** | Transcribes short spoken questions and workout commands. |
| **Bulbul** | Reads coaching answers aloud and provides the English narration used for Academy lessons. |
| **Dictate** | Turns a spoken reflection into a journal draft the user can edit before saving. |
| **Sarvam Translate (Mayura)** | Translates workout cues while keeping exercise names and prescribed quantities separate. |
| **Document AI** | Extracts exercises and quantities from an uploaded workout sheet for review before import. |
| **Content Studio** | Dubs approved Academy narration into another language. Hindi dubbing and playback were verified locally. |
| **Token Factory** | Uses EmbeddingGemma 2 for semantic exercise search and Gemma 4 31B for an independent review of the weekly plan. |
| **Voice Agents** | Powers the multilingual **Voice Companion** through a browser microphone and a backend WebSocket bridge. Calls are limited to 45 seconds. |
| **Indus Cowork** | Reviews weekly totals, compares logged sessions with the target and suggests a scheduling improvement. |

### Try Cowork with fictional data

Go to **Progress & Insights → Weekly review for Cowork**. Choose **Copy demonstration prompt**, then **Open Sarvam Cowork**. Sign in with your own Sarvam account and paste the prompt into a new task. No RepSense invitation or API key is needed.

The verified [public example](https://repsense-ai.onrender.com/api/cowork/demo) returns a fixed fictional week. Expect **2 of 3 sessions, 27 minutes and 66.7% of target**. If external fetching is unavailable, use **Review instructions** and **Fictional example** for a manual handoff.

The separately verified **private Custom API** requires personal authentication and explicit consent. An approved summary can be read once within 60 seconds. The public demo cannot access private summaries.

## Run locally

Use Windows PowerShell, Git, Python 3.13 with the Windows Python launcher, and Node.js with npm (22.13–22.x or 24+). The default mock mode requires no Sarvam account or key.

### Install once

```powershell
git clone https://github.com/MrJunior10/RepSense-AI.git
Set-Location RepSense-AI
py -3.13 -m venv backend\.venv
.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
npm.cmd --prefix frontend ci
```

### Start in mock mode

In **Terminal 1**, from the repository root, start FastAPI.

```powershell
Set-Location backend
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

In **Terminal 2**, from the repository root, start Vite.

```powershell
Set-Location frontend
npm.cmd run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) and confirm **Mock mode**. The [health endpoint](http://127.0.0.1:5173/api/health) should report `mock`. Mock responses, sample transcripts and test tones work without paid calls. Camera tracking still runs locally if enabled.

### Optional live mode

Stop the mock backend with **Ctrl+C**. Keep Vite running. In a fresh PowerShell terminal at the repository root, use a Sarvam **Models** API key with access to the features you intend to test. Live requests may incur charges. The prompt hides your key. The script removes it from the terminal environment when the server exits.

```powershell
Set-Location backend
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_TTS_MODEL = 'bulbul:v3'
$env:REPSENSE_TTS_SPEAKER = 'shubh'
$env:REPSENSE_GEMMA = 'on'
$env:REPSENSE_DOCUMENT_AI = 'on'
$key = Read-Host 'Sarvam Models API key' -AsSecureString
try {
    $env:SARVAM_API_KEY = [System.Net.NetworkCredential]::new('', $key).Password
    .\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
} finally {
    Remove-Item Env:SARVAM_API_KEY -ErrorAction SilentlyContinue
    $key.Dispose()
}
```

Refresh the app and confirm **Live mode**. Keep credentials in the backend terminal only. The development server binds to loopback and does not provide the hosted spending ledger.

- **Voice Companion** requires a committed managed agent and a dedicated Voice Agents key. For a separate local session, stop the regular backend and run `.\.venv\Scripts\python.exe -I -B .\start_companion.py` from `backend`. Follow the [agent setup guide](docs/COMPANION_INSTRUCTIONS.md).
- **Academy dubbing** requires Content Studio access, a verified private narration pack and an approved storage host. The recordings are excluded from Git. A clean mock checkout uses a labelled test tone. See the [Academy setup notes](docs/CONTENT_STUDIO_DIAGNOSTIC.md).
- **Cowork** uses the public hosted example above. Private access requires a separately configured hosted connector and owner authorization.

## Architecture

| Layer | Implementation |
| --- | --- |
| Browser | React 19, TypeScript and Vite. MediaPipe Tasks Vision runs pose estimation in a Web Worker using a bundled model and local WebAssembly assets. |
| Backend | Python 3.13, FastAPI, Pydantic and HTTPX. The backend validates requests, calls Sarvam, manages document and dubbing jobs, and relays Voice Companion audio over WebSockets. |
| Hosting | A multi-stage [Docker build](Dockerfile) packages the frontend and API for one Render service. The [hosted entry point](backend/serve.py) serves both from the same origin and enforces access and spending limits. |

## Privacy and limitations

- Camera frames and pose landmarks stay on the device. Camera and microphone access require separate user actions. Live speech, selected summaries and submitted files are processed by Sarvam. Use fictional data for demonstrations.
- The hosted workspace keeps workout data in the current tab. Reloading can clear progress. The provider keys stay on the server.
- **Voice Companion worked locally with Sarvam Voice Agents.** Hosted connections have timed out. The hosted bridge reports sanitized diagnostics. Use text coaching if the companion cannot connect.
- Free hosting can introduce cold starts. Live availability depends on the judging window, provider access and remaining allowances. The temporary spending ledger resets when the service process restarts.
- Rep estimates depend on camera angle, visibility and lighting. RepSense provides general exercise guidance. It cannot diagnose injuries or assess medical fitness.
