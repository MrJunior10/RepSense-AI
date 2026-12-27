# Phase 9.1 · Live acceptance defects and release assessment

**Decision — NO-GO for public release.** The local mock build is suitable for owner review. The conversational implementation passed offline checks. Real follow-up quality is unverified. The reported Hindi dub failure still requires one controlled observation. Managed Voice Agents and Cowork have no live acceptance evidence. Camera counting remains below the agreed accuracy thresholds.

## Evidence and changes

The owner verified live 105B planning and multilingual coaching, Gemma review and EmbeddingGemma retrieval, Bengali translation retaining names and numbers, Prism adaptation (one result at 94.8%), English and Bengali Saaras and Bulbul, editable Dictate, and Document AI extracting the four fictional exercises. These observations precede this patch. Compare all imported sets, repetitions, rests and times against the original before relying on them. Product approval is tracked [separately](SARVAM_PRODUCTS.md). Nothing here changes the last owner-reported 140 points or eight approved products.

### AI Coach

The defect was present at three layers. The UI replaced the editor with the most recent answer, the endpoint only accepted a single question or workout, and the provider serialized only the system instruction and one user turn. A short reply therefore had no conversational context.

- The page now shows both speakers and a reply composer. Text, editable Saaras clips, keyboard submission and per-answer Bulbul use the existing explicit actions. Playback stops before another answer plays or recording begins. Bulbul keeps its 800-character limit. The transcript is keyboard scrollable and rendered as plain text. Each answer keeps its original language.
- React keeps the last 12 completed pairs and the draft in tab memory across navigation. **New conversation** removes context and keeps the draft. **Clear conversation** also discards the draft. Reload clears the thread. Neither web storage nor the server persists conversation history. Live provider retention policies still apply.
- Each live submission selects the newest contiguous suffix of up to four complete same-mode pairs fitting the 8,192-byte UTF-8 JSON cap, including the new question. The UI discloses the actual number sent. Very long text can leave zero prior turns. Repeat essential constraints if the relevant turn is outside the window. Questions are limited to 500 characters, prior answers to 4,000. The server rejects incomplete pairs, supplied roles, invalid text and history mixed with a workout.
- The server assigns roles in [Chat Completion V2](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2). One system message, alternating user and assistant turns and the latest user message go to `sarvam-105b`. Generation remains 1,024 tokens with `reasoning_effort="none"`. Fitness guidance and symptom boundaries remain in the system instruction. Prior turns are untrusted context. The backend allows eight coaching submissions per minute per process with finite timeouts and no automatic retries.
- One in-flight controller prevents concurrent sends. Reset invalidates late completions. A failure keeps the draft and existing history. Cancelling locally cannot reverse a submitted charge. Multi-turn HTTP diagnostics omit provider text and identifiers. Mock answers are clearly labeled independent samples. Scripted responses used in tests establish payload continuity only.

### Content Studio

**Confirmed local defect** — the job runner collapsed exceptions to `failed` and the browser replaced them with one generic sentence. The previous message cannot distinguish local validation, permission, transport, storage, provider processing or export failure. No historical body or live job was accessed. No specific entitlement failure, storage mismatch or provider outage is established.

| Step | Verified contract and handling |
| --- | --- |
| Source | All three local English sources passed hash and PCM checks. Wall push-up `press` yielded 298,318 bytes after PCM normalization, 6.764 s at 22,050 Hz mono 16-bit, peak magnitude 22,281. This establishes local availability and non-silence. |
| [Create](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/create-dub) | `POST https://api.sarvam.ai/dubbing/jobs` with server-only `api-subscription-key`. English `en-IN`, one target `hi-IN` or `ta-IN`, one speaker, `audio` export, `editor_flow=false`, [Ishita preset](https://docs.sarvam.ai/creative/api/dubbing/how-to/choose-a-voice), cloning off. Require an explicit false cloning acknowledgement and no processing started before upload. |
| [Upload](https://docs.sarvam.ai/creative/api/dubbing/overview) and [start](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/start-dub) | Raw WAV PUT with BlockBlob header. No API key or cookies on signed transfers. Only HTTPS with a single signature, validated paths, exact Sarvam authority or one explicitly configured Azure Blob hostname. No redirects, wildcard trust, user-supplied destinations or automatic host discovery. One authenticated POST to the job start endpoint. |
| [Progress](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/live-status) and [exports](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/export-status) | GET live-status until terminal. Failed and partial failure are distinct terminal outcomes for this one-target workflow. Completed processing can precede export readiness. GET export-status for the target and audio format. Only a complete, explicitly non-stale export is eligible. |
| Download and playback | Validate the signed URL again. Fetch at most 5 MB. Require 1–30 s, mono or stereo, 16-bit PCM WAV, 8–48 kHz. Strip auxiliary chunks. Deliver through the job capability, validate content type and size, play a local blob and revoke it on discard or exit. A playback error permits checking the existing WAV without a second job. |
| Bounds and cleanup | Five-second connection and 20-second I/O limits, 128 KB metadata cap, 180-second backend deadline and at most 36 polling rounds at five-second intervals. The UI deadline is 195 seconds. No automatic job creation retries. One live attempt per process. The browser deletes its temporary local job on completion, cancellation or exit. Backend expiry is 480 seconds from submission. Provider processing and retention may continue. |

The current request sequence matches the documented examples. Actual account responses may differ. The guarded assumptions include exact signed path and host, signature, acknowledgement fields, supported status names, correct target, freshness metadata and PCM format. [Lifecycle reference](https://docs.sarvam.ai/creative/api/dubbing/job-lifecycle).

The UI reports a fixed stage, allowlisted category and optional numeric upstream error status. The capability-protected status response never conveys a provider body, free-form error, job ID, hostname, signed URL, key, authorization header or audio. Health reports configuration only. `sarvam-only` permits signed Sarvam links only. `pinned` means an additional hostname is configured, without confirming ownership or provider access. `invalid` blocks submission before spending the local allowance. `off` and `used` also block new jobs.

| Diagnostic | Action |
| --- | --- |
| Local preparation unavailable | Check the three reviewed Windows recordings using [setup](../README.md). Do not upload arbitrary replacements. |
| `authentication`, `access`, `billing` or `provider_limit` | Confirm server authentication, API entitlement, billing or provider limits privately. A 403 on storage is distinct from a 403 on the API. |
| `request_rejected`, `invalid_response` or `cloning_unconfirmed` | Check the indicated endpoint and contract. Keep cloning disabled. Do not relax acknowledgement checks. |
| `storage_unconfigured`, `storage_host` or `signed_url` | No transfer was attempted at the blocked step. Ask Sarvam for the exact approved storage hostname through a private support channel. Never share a signed link or accept a wildcard. |
| `storage_http` | Check signed transfer permissions and expiry with the provider. No automatic refresh or resubmission. |
| `job_failed`, `partial_failure`, `export_failed`, `stale_export` or `provider_failure` | Ask the provider to review the existing job by account and time. Check export status separately. |
| `timeout`, `transport`, `provider_http` or `local_failure` | Check existing job state and charges first. A deadline does not establish cancellation. |
| `invalid_audio` or browser playback error | Confirm exported media format. Check the existing download if available, without generating another dub. |

## Owner-operated restart and acceptance

These instructions require the owner's authorization for any real service use. Check remaining credits against the 1,100-credit ceiling, current prices, rights and retention before a paid step. Use a private backend PowerShell with authentication already provided by the owner's existing runtime setup. Never enter a key into these commands, the frontend, a file, a screenshot or a support message. Do not start another server over an occupied port. If restarting, stop only your own relevant terminal with Ctrl+C. Keep an existing compatible frontend running.

### Local startup

In the backend terminal, define this helper once. It uses the project virtual environment and one loopback process. It makes no provider calls on startup.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\backend'
function Start-RepSenseBackend {
    .\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers --ws websockets-sansio --ws-max-size 2048 --ws-max-queue 8 --ws-per-message-deflate false
}
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_DOCUMENT_AI = 'off'
$env:REPSENSE_GEMMA = 'off'
$env:REPSENSE_COMPANION = 'off'
Start-RepSenseBackend
```

If needed, use a separate frontend PowerShell without backend secrets.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Open [RepSense](http://127.0.0.1:5173). Reload after every mode change. Check Mock mode before rehearsing. In AI Coach use a prompt, then a sample transcript as the next reply, edit it and send. Verify the draft and thread survive navigation. Try individual test tones, New conversation and Clear conversation. No live reasoning is expected in mock mode.

### Live coaching acceptance

Only after approval, stop the mock backend in its terminal. Use the helper above in the same private shell with the other feature switches still off.

```powershell
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'off'
Start-RepSenseBackend
```

Reload and verify Live mode. Test only the approved number of turns. A full text check uses five intentional requests.

1. Select English. Send “Suggest a beginner home workout.” Then “I don't have any equipment.” Then “Make it 20 minutes.” Check that the final answer keeps the beginner, home and no-equipment constraints and uses the requested duration.
2. Select **New conversation** with an empty draft. Choose Bengali. Send “বাড়িতে পেশি শক্তিশালী করার জন্য কী কী ব্যায়াম করতে পারি?” Then “আমার কাছে কোনো ডাম্বেল নেই।” Check a relevant Bengali bodyweight follow-up with no English-thread carryover.
3. Record whether the coach actually asked the expected clarification. Live wording and questions are model decisions. Mocked tests cannot guarantee them. If approved separately, restart with `$env:REPSENSE_VOICE = 'on'` before `Start-RepSenseBackend` for Saaras/Bulbul. Use **Record question**, review and **Send clip** only with consent, edit the text, then explicitly submit it. Choose playback on the intended response. Each service action may cost credits. Clear the thread afterwards.

### Minimal wall push-up diagnostic

1. First check the original job and charges privately. If support can identify the earlier failure, do not create another job. Verify Content Studio **API** access, reviewed source rights and preset availability. If the signed destination is unknown, ask Sarvam to confirm it before spending. The base policy accepts the documented signed Sarvam links. Additional storage requires an independently verified exact Azure Blob account hostname in `REPSENSE_DUB_STORAGE_HOST` in the private backend runtime. Never use a signed URL, a guessed hostname or a wildcard.
2. Only after separate explicit authorization for **one** job, stop the backend in its own terminal and use the same helper. Keep unrelated switches off.

```powershell
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'off'
$env:REPSENSE_COMPANION = 'off'
$env:REPSENSE_DOCUMENT_AI = 'off'
$env:REPSENSE_GEMMA = 'off'
$env:REPSENSE_DUBBING = 'on'
Start-RepSenseBackend
```

3. Reload. Exercise Academy → Wall push-up → Hindi. Check the local configuration notice, review the source and confirm the rights and one-job permission box. Select **Generate dub** once. Remain on the page for up to 195 seconds. Record only time, displayed stage, fixed category, optional HTTP status and whether a playable WAV appeared. Never share network captures, headers, signed links, private bodies or job capabilities.
4. If successful, verify Hindi meaning, pacing and playback, then discard. On failure or timeout stop, reconcile charges and do not restart to bypass the quota. Return to mock after this check.

### Voice Agents and Cowork

- **Voice Agents remains gated.** Confirm SDK call entitlement, organization and workspace, preset rights, retention and cost. In [Indus Voice Agents](https://indus.sarvam.ai/samvaad/build/my-agents) choose Build → Agents → Create from Scratch. Name it RepSense Fitness Companion. Use [these two fields](COMPANION_INSTRUCTIONS.md) in Canvas → Instructions. Enable English and Hindi with English default and switching, choose a preset speaker, attach no tools or campaigns. With account authorization only, use the [version selector](https://docs.sarvam.ai/voice-agents/build/navigating-workspace) to commit a version and copy the agent ID. The [Python SDK](https://docs.sarvam.ai/voice-agents/deploy/sdks/python) requires a committed version. Confirm the signed WSS hostname with Sarvam. The app allows one exact direct subdomain.
- Configure `REPSENSE_AGENT_ORG`, `REPSENSE_AGENT_WORKSPACE`, `REPSENSE_AGENT_APP`, `REPSENSE_AGENT_VERSION` (positive integer) and `REPSENSE_AGENT_WS_HOST` (hostname only) privately. Missing voice and invalid configuration now have distinct local notices. No notice proves entitlement. Only if the live call is approved, stop the backend and start this dedicated configuration with the preceding helper.

```powershell
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_COMPANION = 'on'
Start-RepSenseBackend
```

- Reload on 127.0.0.1:5173. Check language and consent before one conversation. Verify the expected agent, mute, turn-taking, End session and device release. The ticket lasts 20 seconds and the session at most 45 seconds. No reconnect or transcript storage in RepSense. Provider retention needs separate confirmation.
- **Cowork remains disconnected.** The [connector announcement](https://docs.sarvam.ai/changelog/2026/11/30) describes a server address, sign-in, testing, private visibility and Agent Builder. [Managed Agents](https://docs.sarvam.ai/managed-agents/cli/commands) is a separate workflow. With account approval, supply the [skill](../frontend/src/planner/cowork/SKILL.md) and [fictional example](../frontend/src/planner/cowork/fictional.json) in a private chat. Expect two logged sessions, current target three and 27 minutes. Do not send journal text.
- For a connector, first obtain confirmation of the MCP version, authentication flow, per-user identity binding and ephemeral token handling. The unmounted local factory requires a trusted authenticated session subject and a separate bearer, then allows one empty-argument `reviewed_week` read of a confirmed snapshot within 60 seconds. No default route or reachable server exists. See [protocol requirements](PHASE_9.md#cowork). Only after separate HTTPS hosting and security approval, add the reviewed server in a private custom connector, select per-user authentication, test discovery with fictional data, attach to the private reviewer and verify refusal of replay. No shared or anonymous keys. Stop if incompatible. Manual export is available in Progress & Insights.

After any approved check, stop only your backend and restore local mode.

```powershell
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_DUBBING = 'off'
$env:REPSENSE_COMPANION = 'off'
$env:REPSENSE_DOCUMENT_AI = 'off'
$env:REPSENSE_GEMMA = 'off'
$env:REPSENSE_VOICE = 'on'
Start-RepSenseBackend
```

## Verification

| Suite | Phase 9 baseline | Phase 9.1 | Change |
| --- | ---: | ---: | ---: |
| Python 3.13 backend | 248 | 274 | +26 |
| React and TypeScript Vitest | 200 | 207 | +7 |
| Archived vision verification | 4 | 4 | 0 |
| Total passing | 452 | 485 | +33 |

- All 14 frontend test files passed. Ruff lint and format passed on the backend, pip reported no broken requirements, Biome passed on source, Vite and both voice worklets, and TypeScript and the Vite production build passed. The archived runner retains one template-literal suggestion. Existing Starlette TestClient and SDK Pydantic deprecation warnings remain. After the full run an explicit pause spy replaced jsdom's unimplemented media pause in the Academy test and added a pause assertion. All five jobs UI tests, lint and TypeScript passed again.
- Injected provider tests inspected the actual ordered English three-turn and Bengali two-turn request bodies, language instruction, reasoning setting and token cap. Additional tests cover role injection, malformed history, oversized multibyte input, privacy, navigation, editable subsequent voice drafts, playback controls, failure recovery, duplicate submission and stale response suppression.
- Controlled dubbing fixtures cover create, permission, billing, quota, malformed responses, cloning, missing or wrong storage host, invalid signature, signed transfer denial, start, progress, timeout, failed and partial jobs, export pending/failed/stale, blocked downloads, invalid WAV and success. Private fields stay out of diagnostics. Tests verify one submission and cleanup. Existing Voice Agents SDK fixtures and Cowork identity, replay, expiry and revocation checks passed.
- Headless Chrome 159 used an isolated local mock backend and fresh browser profile with physical capture denied and output disabled. All ten active destinations at 390 × 844, 820 × 1024 and 1440 × 980 had no observed document-width overflow. Bengali two-turn samples survived navigation. After adjusting for asynchronously loaded playback controls, the log ended at the newest response at every size. The send button was in view. The run exercised planning, sample translation, independent review, adaptation, import, logging, export preview, library replacement, journal, persistence, deletion, Companion controls and camera-off training navigation. Original lesson retrieval, mock wall push-up WAV playback advancement and the 1-second mock tone were verified. Scripted media autoplay was blocked before keyboard activation. No claim about audible sound, actual dubbing, physical devices or external interoperability follows.
- Local evidence under `.tmp` includes `phase91-wide-coach.png`, `phase91-tablet-coach.png`, `phase91-mobile-coach.png`, `smoke-phase91.mjs` and `phase91-vitest.log`. Browser checks are additional to the totals. No owner server was restarted or stopped. No dependency, policy, external account, Git index or remote change was required.

## Vision release blocker

Phase 4.1 is unchanged. The four regression checks verify evaluation logic and annotations, not recognition on new video. The archived local `docs/VISION_V23.md` paced comparison reports the following experimental results on exposed recordings.

| Exercise | Correct | Missed | False | Precision | Recall | Ready within 3 s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Floor push-up | 33 | 19 | 0 | 100% | 63.5% | 9/14 |
| Selected-arm curl | 13 | 4 | 0 | 100% | 76.5% | 7/8 |
| Bodyweight squat | 14 | 26 | 0 | 100% | 35.0% | 7/7 |
| Fixed-stance side lunge | 0 | 0 | 0 | Unknown | Unknown | 0/0 |

No positive lunge sample and small exposed samples prevent an independent precision claim. In the eight-window subset, every-frame processing recovered 28/48 against 31/48 paced. Frontal squats improved with full frames while diagonal push-ups deteriorated. In a separate vision iteration, isolate the viewpoint-specific reversal and return evidence using the same annotated timestamps and controlled frame schedules. Freeze a candidate before obtaining approved independent footage, including fixed-stance lunges, incomplete cycles and negative controls. Require at least 95% precision, recall and readiness success per exercise with responsive browser performance before considering promotion. Keep manual logging available.

## Checkpoints and manual review

The starting snapshot `.tmp/phase91-start.zip` exactly matched all 164 files in `.tmp/phase9-reviewed.zip`, SHA-256 `c63cf5e8f41db3a572435c2345d80ac075926e89d464d7feb49fe15e624ab20c`. The final local `.tmp/phase91-reviewed.zip` contains 166 files, including the preserved 28 private evaluation sources and notes. Its SHA-256 is recorded separately in `.tmp/phase91-reviewed.sha256`. Both are private recovery copies. Do not publish either archive.

Phase 9.1 changed `backend/app/{academy,jobs,main,models,sarvam}.py`, `backend/tests/{test_api,test_jobs}.py`, `frontend/src/{App.tsx,App.test.tsx,api.ts}`, `frontend/src/planner/{Academy.tsx,Jobs.test.tsx,useJob.ts}`, `frontend/src/voice/{Companion,Input,Voice}.tsx`, README and the architecture, roadmap and evidence registers. It added `frontend/src/conversation.css` and this report.

The working tree also contains the uncommitted Phase 9 implementation. For a complete manual review against local `main` at `e167cea` include the following 46 paths together. Review new files explicitly since ordinary Git diff omits untracked paths. Exclude the private research files, `.tmp`, secrets, generated recordings, media, logs, browser output, dependencies and build artifacts. No staging, commit, push or deployment was performed.

```text
README.md
backend/app/academy.py
backend/app/jobs.py
backend/app/main.py
backend/app/models.py
backend/app/review.py
backend/app/sarvam.py
backend/app/voice.py
backend/app/weekly_connector.py
backend/app/weekly_tool.py
backend/tests/test_api.py
backend/tests/test_jobs.py
backend/tests/test_phase8.py
backend/tests/test_phase9.py
backend/tests/test_voice.py
docs/ARCHITECTURE.md
docs/HACKATHON_TRACKER.md
docs/PHASE_9.md
docs/PHASE_9_1.md
docs/ROADMAP.md
docs/SARVAM_PRODUCTS.md
frontend/src/App.test.tsx
frontend/src/App.tsx
frontend/src/Shell.tsx
frontend/src/api.ts
frontend/src/conversation.css
frontend/src/planner/Academy.tsx
frontend/src/planner/Features.test.tsx
frontend/src/planner/Jobs.test.tsx
frontend/src/planner/Phase8.test.tsx
frontend/src/planner/PlanTools.tsx
frontend/src/planner/Planner.test.tsx
frontend/src/planner/Planner.tsx
frontend/src/planner/Reflections.tsx
frontend/src/planner/Review.tsx
frontend/src/planner/SmartImport.tsx
frontend/src/planner/cowork/SKILL.md
frontend/src/planner/journal.ts
frontend/src/planner/useJob.ts
frontend/src/shell.css
frontend/src/voice/Companion.tsx
frontend/src/voice/Input.tsx
frontend/src/voice/Voice.tsx
frontend/src/voice/agentSession.ts
frontend/src/voice/player.test.ts
frontend/src/voice/player.ts
```

Before public release, close the live and vision gaps, reproduce the build on another machine, review keyboard and physical device behavior, and replace loopback trust with authenticated per-user isolation, shared limits, durable cost controls, TLS, log redaction and reviewed retention. Keep unsupported integrations disabled.
