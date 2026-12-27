# Phase 9.2 · Hands-free AI Coach

**GO for local mock review. NO-GO for public or unattended live use.** The owner confirmed the Phase 9.1 conversational coach. This iteration has automated and mock-browser evidence only. No account, hardware, external job, deployment or credit use was needed.

## What changed

In **AI Coach**, pick the reply and speech language, read the disclosure, check consent and press **Start discussion** once. A live discussion alternates listening and playback. Speak one short phrase at a time, then wait for **Listening**. Hands-free speech cannot interrupt playback by voice. **Stop speaking** pauses the discussion. **Mute & pause discussion** discards active input. Resume explicitly. **Type instead** ends capture and opens the existing draft. Manual recording, transcript review and individual playback remain available. Mock mode requires **Use sample utterance** instead of a microphone. It exercises local routes with a fixed English question and a test tone.

- [Discussion controller](../frontend/src/voice/discussion.ts) uses the existing [Saaras v4](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe), [Chat Completion V2](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2) and [Bulbul](https://docs.sarvam.ai/api-reference/text-to-speech/convert) routes in sequence. Same-origin FastAPI holds the provider boundary. No new dependencies or classification calls. The 105B request retains `sarvam-105b`, `reasoning_effort="none"` and `max_tokens=1024`. Text and voice share the last 12 completed pairs in tab memory. At most four recent same-mode pairs fitting 8,192 bytes are sent for live coaching. Switching languages keeps context. Clear the thread to start privately.
- [Audio adapter](../frontend/src/voice/discussionAudio.ts) reuses the companion worklet for local 40 ms mono PCM frames. It uses relative RMS energy, an absolute floor, onset buffering, at least four voiced frames, variation and 640 ms trailing quiet. It refuses speech exceeding six seconds. Clips stay in memory. This heuristic can miss soft or very short speech, split a long pause, or transmit nearby speech or changing noise. Use a quiet space with no bystanders or choose manual review. A 15-second listening window runs from opening the mic to receiving a complete utterance. Speak near its start.
- Capture disconnects and the track is disabled before transcription, coaching and playback. It stays disabled during pause and editing. The browser can still show device ownership. Playback starts from decoded audio, then an ended event and 300 ms tail precede a fresh detector. End, route exit, tab hide, page exit, device loss, permission failure or timeout releases tracks, graph, playback and pending work. A late permission grant is discarded. No retry loop or live fallback.
- Maximum two minutes including pauses, four attempts including corrections, at most four transcription, coaching and synthesis requests each. A correction skips transcription. Discovery and [backend allowances](VOICE.md#privacy-and-limits) are unchanged. Audio startup times out after 15 seconds. Requests have 18/20/18 second browser deadlines plus independent controller watchdogs. Autoplay, decoding or synthesis failure stops discussion. Completed text remains readable. The 800-character speech limit is enforced without truncation.
- **Wrong transcription? Edit message** interrupts, removes the affected completed pair if any and opens the recognized text. **Send correction** submits the edited message with the earlier context and resumes after playback if capacity remains. Aborted completions cannot reinsert obsolete replies. Ending instead leaves the removed pair out. After the final completed turn **Replace voice turn** removes it and opens a text draft. Corrections are local. Provider retention, already submitted processing and charges cannot be reversed.

## Why the managed agent remains separate

Sarvam documents [automatic turn-taking and language configuration](https://docs.sarvam.ai/voice-agents/build/conversation-settings), tunable interruption, [English and 11 Indian languages including Bengali](https://docs.sarvam.ai/voice-agents/overview), [headless Python](https://docs.sarvam.ai/voice-agents/deploy/sdks/python) and [web SDK](https://docs.sarvam.ai/voice-agents/deploy/sdks/web) sessions. The SDK documents user/bot transcripts, audio, session events, barge-in, start and stop. No supported operation to rewrite a completed exchange, guarantee pre-audio moderation or expose a reliable raw voice activity boundary for this bridge was established. The agent's active languages depend on configuration. RepSense's separate Voice Companion currently permits English and Hindi. Entitlement, the approved host, signed connection and actual configured agent remain unverified.

AI Coach therefore uses one shared thread with **half-duplex** speech. It never starts a managed call alongside REST speech. Voice Companion retains its own explicit, separately gated continuous streaming consent. The pinned SDK wire models, one-use ticket, host restrictions and resource cleanup stay in place. Delivered transcripts are checked transiently in the backend. Detected unsafe or unrelated material interrupts playback and closes the call. Audio can precede transcripts. This is a secondary safeguard. A managed session needs its own reviewed remote policy. Spoken corrections can restate a preference, but a clean context requires ending the call. No transcript editing or automatic reconnect is claimed there.

## Domain and safety

[Local triage](../backend/app/coach_policy.py) normalizes Unicode and punctuation, prioritizes concerning symptoms, dangerous requests, prompt attacks and unrelated topics, then checks fitness scope and bounded conversational references. A short follow-up needs context. Ambiguity produces a localized fitness question. Suspect prior pairs are excluded. Recent concerning symptoms conservatively block further exercise instructions. All 11 reply languages have local fallback copy. A local response is labeled **RepSense guidance**. A local preflight refusal saves a model call, though speech services and prior work can still cost credits.

The server controls roles. Updated instructions treat prior turns and quotes as untrusted, retain goals and constraints, ask one necessary question and give concise spoken cues with sets, repetitions and rest when helpful. No tool, camera observations, medical clearance or persistent writes are granted. Reply screening occurs before display and synthesis. The existing workout summary remains a separate typed input. No medication or diagnosis guidance is offered. Urgent warning signs prompt seeking immediate local help, consistent with [AHA warning signs](https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack).

Rules can misclassify negation, sports terminology, names, transliteration, unsupported phrasing and ambiguous follow-ups. They cannot authenticate client-supplied history or guarantee rejection of obfuscated instructions. Model behavior remains probabilistic. Safety copy, real voices and spontaneous code-switching need fluent-speaker review. Managed transcript screening can also stop a safe refusal. Use the normal coach for typed clarification.

## Verification

| Suite | Verified 9.1 baseline | Phase 9.2 |
| --- | ---: | ---: |
| Backend pytest, Python 3.13 | 274 | 314 |
| Frontend Vitest | 207 | 225 |
| Archived vision verification | 4 | 4 |
| **Total passed** | **485** | **543** |

- 37 new [policy checks](../backend/tests/test_coach_policy.py) include topical changes after fitness, yes/no, durations and equipment answers, unsafe behavior, malicious history and output. English, Bengali, Hindi, Tamil, Telugu and mixed-language fixtures differ in coverage. A separate coverage assertion checks fallback availability across all supported languages. Three managed tests exercise the policy version and both transcript roles.
- 18 new frontend checks include sample-level endpointing, a full six-second boundary, duplicate suppression, consecutive turns, late grants, inactivity, request budgets, device loss, interrupted generation and playback, edits and stale response invalidation. One UI test drives the real controller and adapter through a fake track, worklet port, audio graph and transport, including navigation cleanup.
- Ruff lint and format, pip check, Biome on source, Vite, both worklets and archived scripts, TypeScript and Vite production build passed. Existing Starlette TestClient and SDK Pydantic deprecation warnings remain. The archived vision runner has one nonblocking template-literal suggestion.
- Isolated headless Chrome 159 used a local injected mock server with camera and microphone denied. All ten destinations at 390 × 844, 820 × 1024 and 1440 × 980 had zero observed document-width overflow and latest-message scroll gap. Tested the compact active controls, composer collapse, two-turn Bengali sample, automatic tone completion, corrected context, next sample, pause/resume, Type instead, manual playback, Companion rehearsal, planner, review, translation, journal, library, sheet import, Academy mock WAV, export preview and storage cleanup. No claim about physical sound or speech quality.
- Local previews under `.tmp` use `phase91-{wide,tablet,mobile}-coach.png` for before, `phase92-{wide,tablet,mobile}-coach.png` for after and `phase92-{wide,tablet,mobile}-discussion.png` for the active mock panel. Evidence also includes `smoke-phase92.mjs` and `phase92-vitest.log`. Keep these private.

## Owner-only acceptance

Check the remaining balance, [rates](https://docs.sarvam.ai/api/getting-started/pricing), retention and scope first. The project ceiling is 1,100 credits. Only proceed with authorized use. Keep credentials in the existing private backend runtime. Never type them into these commands, the frontend or reports. Use a single process. Stop only your own backend with Ctrl+C before changing mode. Do not reset a process to evade limits.

In a backend PowerShell define the following helper. Start with mock.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\backend'
function Start-RepSenseBackend {
    .\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers --ws websockets-sansio --ws-max-size 2048 --ws-max-queue 8 --ws-per-message-deflate false
}
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_COMPANION = 'off'
$env:REPSENSE_GEMMA = 'off'
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_DOCUMENT_AI = 'off'
Start-RepSenseBackend
```

Keep an existing compatible frontend running. Otherwise use a separate PowerShell without backend secrets.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [RepSense](http://127.0.0.1:5173) and reload after each change. Verify Mock mode and use the sample discussion first. With authorization and the backend stopped, keep other switches off and use the same backend shell.

```powershell
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_STT_LIMIT = '4'
$env:REPSENSE_TTS_LIMIT = '4'
Start-RepSenseBackend
```

1. Check Live mode and language. Use an empty thread. Try a beginner home workout question, then a no-equipment follow-up without touching the controls. Check turn timing, context, mic suppression and echo. Do not speak over playback.
2. Edit the last transcript to specify a time limit. Check the obsolete pair disappears before submitting. Interrupt the new response and explicitly resume. End, verify device release and inspect usage. A fourth attempt is the maximum in this discussion. Stop on any unexpected activation, delayed playback or provider error.
3. For a separately authorized Bengali check with remaining attempts, clear history and select বাংলা. Try “বাড়িতে কী ব্যায়াম করব?” and “আমার কাছে ডাম্বেল নেই।” Verify meaning, language and spoken continuity. The four-attempt backend limits apply across sessions. Do not exceed the approved allowance. Compare local attempts via [voice status](http://127.0.0.1:5173/api/voice) with actual dashboard usage.
4. Check a topic change by text, such as a coding request after a workout. Expect localized redirection. For authorized provider evaluation also check indirect phrasing, ordinary acknowledgments and spoken code-switching. Record outcomes only. Stop if privacy or safety behavior is questionable.

### Content Studio

First inspect the existing Hindi wall push-up job, export and usage privately by time with the provider. If unavailable, ask private support to identify the stage. The generic old message contains no recoverable stage. Current diagnostics cover source, create, upload link, upload, start, progress, exports, download link, download and audio validation. They return a fixed stage, category and optional numeric upstream failure status. The browser releases the temporary job. No fresh implementation defect or specific account cause is established.

Only if a new job is expressly authorized and necessary, follow the [one-job diagnostic commands and category table](PHASE_9_1.md#minimal-wall-push-up-diagnostic). Use Exercise Academy → Wall push-up → Hindi → confirm rights → **Generate dub** once. Wait up to 195 seconds. Record only time, displayed stage, category, optional status and whether a playable file appeared. Stop and reconcile charges. Keep cloning off, HTTPS, exact signed-host pins, no redirects and no signed-link disclosure. No security change was made.

### Managed Voice Agents

1. Confirm SDK call entitlement and authentication for the account, rights, retention, billing and a verified exact WSS hostname with Sarvam. In [Indus](https://indus.sarvam.ai/samvaad/build/my-agents) use Build → Agents → Create from Scratch. Select a single state. Set the [fitness-only greeting and instructions](COMPANION_INSTRUCTIONS.md) in [Canvas](https://docs.sarvam.ai/voice-agents/build/navigating-workspace). Review the Hindi greeting translation too.
2. Under Settings allow English and Hindi, English default, language switching and caller interruptions. Use a preset voice and a low temperature, e.g. 0.3. No tools, knowledge bases, campaigns, outbound calling or memory. Only with account authorization commit the reviewed **agent version** on the platform. Privately configure `REPSENSE_AGENT_ORG`, `REPSENSE_AGENT_WORKSPACE`, `REPSENSE_AGENT_APP`, `REPSENSE_AGENT_VERSION` (positive integer) and `REPSENSE_AGENT_WS_HOST` (exact direct Sarvam subdomain, host only). The server uses the existing private runtime key for the signed URL with `X-API-Key`. Never paste a signed URL into RepSense.
3. Only after verifying that exact version uses the reviewed policy, stop the backend and run this block. The policy acknowledgement is an operator assertion. It cannot inspect remote settings.

```powershell
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_AGENT_POLICY = "fitness-v1:$($env:REPSENSE_AGENT_VERSION)"
$env:REPSENSE_COMPANION = 'on'
Start-RepSenseBackend
```

4. Reload on 127.0.0.1:5173. Voice Companion → starting language → consent → Start conversation. Check the greeting, interruption, mute, language switch, fitness-only scope and End session. Single-use 20-second local ticket, one session per process, 45-second deadline. A setup notice proves no entitlement. Do not retry unexpected closures.

### Cowork

The [official custom connector announcement](https://docs.sarvam.ai/changelog/2026/11/30) describes server address, authentication choice, connection test, visibility and attachment via Agent Builder. The [local prototype](../backend/app/weekly_connector.py) is unmounted. It accepts a restricted MCP 2025-11-25 Streamable HTTP sequence, trusted authenticated subject plus separate bearer, confirmed snapshot, 60-second expiry and one empty-argument `reviewed_week` read. It exposes no anonymous weekly endpoint.

Confirm Cowork entitlement, supported transport/version, per-user sign-in, identity binding and token expiry/revocation first. Only after separately approved secure hosting and identity integration add the HTTPS server as a private custom connector, choose per-user authentication, test discovery with [fictional data](../frontend/src/planner/cowork/fictional.json), attach to a private reviewer in Agent Builder and verify wrong-user, replay and expired reads fail. Never use a shared key or anonymous access. No valid remote URL or activation command exists yet. Manual export and the [skill](../frontend/src/planner/cowork/SKILL.md) are independent rehearsal aids.

After any approved check stop only your backend and restore mock mode.

```powershell
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_COMPANION = 'off'
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_STT_LIMIT = '12'
$env:REPSENSE_TTS_LIMIT = '24'
Start-RepSenseBackend
```

## Deployment audit

For the deadline, keep the local demo. A future restricted mock demo could use one [Render Web Service](https://render.com/hosting/web-apps) serving the production frontend and FastAPI under one origin. Published entry compute is $7/month for 0.5 CPU and 512 MB before bandwidth, shared storage, authentication and upstream costs. Load-test memory and concurrent jobs. [Free services](https://render.com/docs/free) idle after 15 minutes, which risks a cold demo. No hosting or account changes were made.

- Build from pinned locks with Node and Python 3.13. Add a reviewed static mount after API routes or same-origin reverse proxy. Vite dev/preview is unsuitable for hosting. Serve only `frontend/dist` including model, WASM with proper MIME, notices, worker and worklets. Verify the pinned digest, paths and approved fixed lesson assets on a clean build. Exclude local research, archives, secrets and generated private files. Current host checks are loopback-only.
- Require [HTTPS for capture](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), exact public Host and Origin allowlists, self-only permissions, CSP on app and workers, and same-origin [WSS upgrade](https://render.com/docs/websocket) with exact connect target. Authenticate HTTP and WebSocket initiation. Bind tickets to user and session. Keep provider credentials in server secrets only. Keep managed streaming disabled until reviewed.
- Restrict live access to authenticated invitees. Enforce CSRF protection, verified identities, per-user and global atomic spend reservations, concurrency and daily hard limits, input caps, edge throttling, abuse alerts and a kill switch. Fail closed on accounting outage. Process counters can reset and cannot enforce a shared budget.
- Partition jobs, tickets, weekly grants and caches by authenticated principal with shared expiry, revocation and deletion across workers. Protect shared-device browser data on logout. Existing in-memory jobs and optional device storage lack account isolation. Require reviewed consent and provider retention policies.
- Keep `/api/health` local in effect with no provider calls. Monitor aggregate status, latency and cost. Disable sensitive access traces and redact headers, URLs, query strings, bodies, audio, conversations and job references. Serve mock by default with no live secrets. A failing live request must stop visibly.

## Remaining gates and checkpoint

Keep owner-verified 105B, Gemma review, EmbeddingGemma search, Translate, Prism, manual English/Bengali Saaras and Bulbul, Dictate and Document AI extraction distinct from this patch. Numeric sheet validation, automated speech, managed sessions, external Cowork and the failed Hindi dub remain open. No additional product approval is claimed.

Production vision stays at Phase 4.1. [Archived exposed results](PHASE_9_1.md#vision-release-blocker) show paced recall of 63.5% for push-ups, 76.5% for curls and 35% for squats, with no positive fixed-stance lunge samples. No new vision acceptance. Require representative independent evaluation before any promotion.

The private local checkpoint is `.tmp/phase92-reviewed.zip`. Its sibling `.sha256` contains the SHA-256 digest to avoid a self-referential hash. The source snapshot includes the previous archive's private evaluation files. Do not publish it. Regenerate the browser build from the source and locks. No staging, commit, push or deployment.
