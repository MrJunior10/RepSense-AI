# Phase 10 · RepSense AI

**GO for a local mock demonstration and the secure hosting engineering phase. NO-GO for public deployment or unattended paid access.** The baseline is the owner's `e67037a`. This work is local. No paid service, account, physical input device, publication or deployment was used.

## Local preview

Use Node 22.13+ in the 22 line or 24+, Python 3.13 and the [locked project setup](../README.md). With dependencies installed, run this PowerShell block from the project root. It uses the production build on a single origin. The factory selects mock providers even if the environment requests live mode.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
Set-Location -LiteralPath '..\backend'
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

1. Open [the landing page](http://127.0.0.1:8090/). Confirm **Mock mode**. Switch the sample between English, Hindi and Tamil. Explore the three previews, then choose **Get started**. Bookmark [the workspace](http://127.0.0.1:8090/#overview). The logo returns to the landing page. Existing destination hashes still work.
2. In Planner set preferences, preview a workout and log actual minutes. Verify the ring, week and four-week chart in Progress. Inspect the Cowork payload without sharing it. Open a lesson from Library. The private edition has narration, a clean checkout labels its tone. The mock Hindi preview uses authored captions.
3. In AI Coach type a draft, check the disclosure, start discussion and choose **Use sample utterance**. Expect a fixed sample and test tone. Correct the message, pause, resume, then **Type instead**. Confirm no old draft. Try a typed follow-up and clear the thread. In Voice Companion rehearse start, mute and end separately. No microphone is needed.
4. Inspect the four exercise guides with the camera off. Follow the manual logging link. Review journal storage and deletion in Settings. Stop the preview with Ctrl+C.

The visual changes include local athletic photography, responsive hero lighting, pointer depth, section entrances, a language sampler and an interactive planner, training and coaching tour. The workspace uses revised navigation, responsive day controls, eleven exercise silhouettes, lesson selection, local activity rings, weekly bars, journal empty states, privacy sections, a timed Companion rehearsal and camera guidance. The SVG coach responds to real session events. The curves indicate state only. Motion respects reduced-motion settings. Training detection and the worker pipeline are unchanged.

## AI Coach

The old whole-response regex missed combined time and equipment answers and delegated decisions. The replacement keeps emergency, safety, privacy, off-topic and injection checks first. It adds normalized, bounded detail vocabulary and decision phrases in context. A safe fitness reply can anchor a truncated window beginning with a narrow follow-up. History remains untrusted. The server prompt prefers the latest correction and suggests one option when asked. The 105B V2 contract retains `reasoning_effort="none"` and `max_tokens=1024`.

The exact sequence **Do you have 15 minutes and a mat available?** → **Yes, I have 50 minutes and a mat available.** → **I don't know, you suggest.** reached the injected transport with ordered history. Coverage includes English, Bengali, Hindi, mixed speech, short replies across all 11 languages, unrelated continuations, prompt attacks, dangerous requests and symptoms. This proves routing, not the live model's interpretation. Rules still miss unfamiliar phrasing, speech errors and obfuscation.

One consent and **Start discussion** begin automatic live turns. Active speech hides manual controls, stale drafts and quick prompts. Listening disconnects before transcription and playback. Mute discards capture. Stop speaking pauses. Editing replaces the affected local turn. End, navigation, tab hiding and failures stop local work. Submitted processing may still be billed. History retains 12 pairs in tab memory and sends at most four recent same-mode pairs within 8 KiB. No automatic paid retry or mock fallback.

| Backend live variable | Default | Allowed | Effect |
|---|---:|---:|---|
| `REPSENSE_DISCUSSION_PHRASE` | 10 s | 6–12 | Consented `/api/voice/discussion` only |
| `REPSENSE_DISCUSSION_TURNS` | 8 | 1–12 | Attempts including edits |
| `REPSENSE_DISCUSSION_SECONDS` | 300 | 60–600 | Includes pauses |
| `REPSENSE_DISCUSSION_SILENCE` | 25 s | 15–45 | Wait for onset |
| `REPSENSE_DISCUSSION_RPM` | 6 | 1–8 | Shared live recognition attempts per rolling minute |

Discovery supplies bounded limits. Mock and legacy sessions use four turns, two minutes, 15 seconds of inactivity and a six-second phrase budget. New live endpointing waits 880 ms of quiet and switches from inactivity to a phrase watchdog on sustained, varying input. The separate [Saaras transcription](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) path validates canonical 16 kHz mono PCM. Manual voice and journal uploads retain six seconds. Live STT and synthesis retain process ceilings of 12 and 24 by default. Synthesis and coaching allow eight per minute each. Failures consume attempts. The UI session limits are cooperative. The backend enforces body, rate and provider attempt limits. Counters reset on restart. Nearby speech can be captured, soft words missed or long pauses split. Use manual review for sensitive settings.

## Academy distribution

Active source pins are in [academy_sources.json](../backend/app/academy_sources.json). All three original English scripts use owner-generated `bulbul:v3`, `shubh`, `en-IN` synthetic narration. The wall push-up, heel raise and shoulder roll measured 4.864, 5.376 and 5.205 seconds. Their SHA-256 values matched before packaging and after an isolated restore. No desktop voice engine is needed. Historical Zira files and backups stay private.

- The owner’s ignored `backend/.tmp/academy-private.zip` contains exactly the manifest and three WAVs. SHA-256 `7ddd36c149901543e3acbe3676e748d9e228adda0228f8353144878e04c9c6a9`. Keep it in restricted artifact storage. Transfer it privately to the same relative path only on an authorized host. Do not publish it or place it in the frontend build. The existing owner copy needs no regeneration.
- From `backend` run `.\.venv\Scripts\python.exe package_academy.py verify` on the current install. On a clean authorized host with the pack in place run `.\.venv\Scripts\python.exe package_academy.py install`, then `verify`. Linux equivalents use `.venv/bin/python package_academy.py install` and `.venv/bin/python package_academy.py verify`. The offline `pack` action creates the artifact exclusively if absent. Installation validates the checkout pins, exact entries, sizes and WAVs before moving a staged directory into place. Existing damaged editions are refused. Require verification before starting a live service.
- Missing private media in a clean mock checkout yields scripts, a labeled test tone and sample captions. Damaged installations and live source failures return 503. No substitution of mock audio into paid jobs. Keep public mock builds free of the private pack. Review download and playback rights before any external release.
- Keep proof of eligible charged generation, synthetic disclosure, permissions for the original scripts and applicable account terms. See [commercial licensing](https://docs.sarvam.ai/api/getting-started/commercial-licensing), [terms](https://www.sarvam.ai/terms-of-service) and the [existing rights and retention review](CONTENT_STUDIO_DIAGNOSTIC.md#bulbul-source-replacement). Account-specific authorization and listening quality remain owner checks.

## Authorized live acceptance only

No credentials are needed above. For any separately approved paid check verify available credits, retention, account entitlements and the 1,100-credit project ceiling first. Use a private backend shell with existing runtime configuration. Use the [two-terminal local helper and Vite commands](PHASE_9_2.md#owner-only-acceptance) with optional providers off. Stop the mock backend first. Never switch the static mock preview to live.

1. For a controlled English acceptance use the helper with the following limits. Select AI Coach → English → consent → Start discussion. Ask for a home workout and request a time and equipment question. Give the exact 50-minute correction above, then delegate the choice. Expect one spoken turn at a time and automatic listening after playback. Check the latest constraints, transcript edit, Stop speaking, resume, end and device release. Use a quiet space. Stop on unexpected capture, timeout or any billing uncertainty. Compare the local attempts with actual usage. Do not restart to evade quotas.

```powershell
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_DISCUSSION_TURNS = '4'
$env:REPSENSE_STT_LIMIT = '4'
$env:REPSENSE_TTS_LIMIT = '4'
Start-RepSenseBackend
```

2. **Content Studio remains blocked.** The original generic Hindi failure cannot identify the failed stage. Inspect the existing job privately. Verify the workspace default and Model APIs override in Indus → Settings → Workspace → Data policy against [Sarvam retention](https://docs.sarvam.ai/api/platform/data-retention). Confirm API entitlement and the exact authorized storage host with Sarvam. A playground listing does not establish either. Only after clearance use the [one-job procedure](PHASE_9_1.md#minimal-wall-push-up-diagnostic). Preserve the HTTPS pins, cloning off, preset speaker, bounded polling and sanitized stage, code and optional HTTP failure status. Never copy signed links.
3. **Voice Agents** requires an entitled Indus workspace. In Build → Agents → Create from Scratch use one state, the [reviewed fitness instructions](COMPANION_INSTRUCTIONS.md), a preset voice, English default and Hindi, interruptions and language switching. Keep tools, memory and outbound features off. Review and commit the agent version in Indus only when authorized. Privately configure `REPSENSE_AGENT_ORG`, `REPSENSE_AGENT_WORKSPACE`, `REPSENSE_AGENT_APP`, `REPSENSE_AGENT_VERSION` and a provider-confirmed exact `REPSENSE_AGENT_WS_HOST`. Follow the [version acknowledgement and start block](PHASE_9_2.md#managed-voice-agents) with `REPSENSE_AGENT_POLICY="fitness-v1:<version>"` matching the reviewed version. On 127.0.0.1:5173 choose Voice Companion → language → consent → Start conversation. Check greeting, interruption, mute, language, scope and End session. One 20-second ticket, one call per process, 45-second deadline. The backend handles signed WSS and checks transient transcripts. Audio can precede moderation. See the [headless SDK](https://docs.sarvam.ai/voice-agents/deploy/sdks/python). No managed call has been verified.
4. **Cowork** currently supports manual handoff through Progress → Weekly review for Cowork → Inspect exact export → Download summary. Review only the chosen fields. Journal entries are excluded by default. Rehearse with the [fictional snapshot](../frontend/src/planner/cowork/fictional.json) and [private skill](../frontend/src/planner/cowork/SKILL.md). For external use first confirm entitlement, MCP 2025-11-25 compatibility, private visibility and per-user sign-in. The [custom connector workflow](https://docs.sarvam.ai/changelog/2026/11/30) needs a separately approved HTTPS server, authentication selection, connection test and attachment via Agent Builder. The prototype is unmounted. A trusted host must bind identity to an independently authenticated subject and bearer. Grant one confirmed `reviewed_week` read for 60 seconds. Test wrong-user, expiry, revocation and replay refusal with fictional data. No anonymous endpoint or remote setup URL exists.

See the [eleven-product integration matrix](SARVAM_PRODUCTS.md#eleven-product-tracker) for prior owner evidence and individual acceptance gaps.

## Verification and release gates

| Check | Result |
|---|---|
| Python 3.13, pytest | 352 passed. Existing Starlette TestClient and SDK Pydantic deprecation warnings |
| Vitest | 229 passed across 16 files with `npm.cmd test -- --maxWorkers=2`. The first concurrent run timed out in Planner and DiscussionPanel. The complete rerun used unchanged timeouts and assertions |
| Archived vision verification | 4 passed. No camera or new accuracy evaluation |
| Total | **585 passed** |
| Quality | Ruff lint and format, Biome source and Vite, both worklets, TypeScript and Vite build passed. One pre-existing template-literal suggestion in the ignored vision runner |
| Dependencies | `pip check` and `npm.cmd ls --all --offline` passed. No package or lock changes. No online vulnerability audit |
| Source-only checkout simulation | No WAVs, legacy voices or paid generation needed. Offline npm install lacked cached `xmlchars`. Reused the installed locked dependencies and Python environment. The clean and working builds matched byte-for-byte across 22 files after narrowing Tailwind scanning to source. All assets served correctly, including 13,793,942-byte module WASM, 5,777,746-byte pinned model and worklets. Fresh dependency installation and Linux runtime remain unverified |

**Browser evidence.** Isolated Chrome 159, loopback-only mock server, disabled physical capture and audio output. Reviewed the landing page and all ten destinations at 1440 × 980, 820 × 1024 and 390 × 844. Zero observed horizontal document overflow and zero latest-message scroll gap. Captured the ten previous screens at the same three sizes. Adjusted photo crops, consent contrast, exercise artwork, the quota panel and typed composer placement after inspection. Exercised keyboard activation and focus transfer, hover, language switching, route transitions, compact navigation, reduced motion, a delayed mock response and a simulated 429 stop. No external page resources observed. Sampled contrast ratios on solid references were 16.49 for the hovered CTA, 15.95 for lime on graphite and 8.74 for muted text on a dark panel. This is a spot check. Screen-reader, full WCAG and cross-browser audits remain open.

Completed mock planner preferences, adaptation, review, translation, PDF import, logging, weekly export preview, journal edits, persistence and deletion, library search, original WAV retrieval, demo WAV playback advancement, mock tone completion, Bengali follow-ups, transcript replacement, pause, resume, Type instead and Companion controls. Injected devices covered microphone release and prevention of capture during playback. No physical speech, sound quality, live model behavior or managed connectivity was verified.

Private evidence in `.tmp` uses `phase10-before-{desktop,tablet,mobile}-<route>.png`, `phase10-after-<size>-<route>.png`, `phase10-after-hero.png`, `phase10-after-quota.png` and `phase10-flow-<size>-discussion.png` (flow uses `wide` for desktop). Harnesses are `screens10.mjs`, `review10.mjs`, `flow10.mjs` and `check10.mjs`. Test logs are `backend10.log` and `phase10-verified.log`. Keep private evidence outside Git.

### Vision

The original Phase 4.1 analyzers are still active. Training shows the four guides, starting pose, calibration progress, counting state and limitations. Use manual logging to correct missed movements. [Exposed candidate recordings](PHASE_9_1.md#vision-release-blocker) showed paced recall of 63.5% for push-ups, 76.5% for curls and 35% for squats. Fixed-stance lunges lacked a positive validation set. These are historical experimental results. No production accuracy is inferred. Keep the candidate isolated pending representative independent recordings, negatives, and the per-exercise precision, recall and calibration gates.

### Hosting decision

Use one Linux service with a TLS reverse proxy and a private loopback FastAPI process. Build the frontend once and serve only its approved distribution files. Keep the first external preview mock-only, secret-free and without private audio. [The preview factory](../backend/app/demo.py) does not accept live providers. It adds self-only resource and capture policy, framing denial, MIME protection and no referrer. No permissive CORS, public host exception or public WebSocket was added.

1. Validate a fresh Linux install and same-origin browser run. Use a case-sensitive filesystem, Node lock, Python 3.13 pins and no optional PyAudio. Check the model digest, notices, module worker, WASM MIME and capture worklets under HTTPS. The build is 38.35 MiB including both vision runtimes. Main JS is 141.09 kB gzip, CSS 17.42 kB gzip. Keep inference in the browser. Measure memory, CPU, cold start and concurrency with realistic job sizes before sizing a low-cost instance.
2. Terminate HTTPS at a proxy with exact public Host and Origin checks. Forward only to a private trusted backend with a canonical internal Host. Reject arbitrary forwarded headers. Keep browser traffic same-origin. Review HTTPS/WSS CSP and the exact WebSocket origin, upgrade and ticket rules separately before enabling streaming. Current Companion origins are limited to the two 127.0.0.1 Vite ports.
3. Require user authentication, session expiry, CSRF protection and per-user authorization for all paid operations. Bind jobs, streams and grants to the authenticated principal. Add atomic shared per-user and global credit reservations, hard daily and project caps, concurrency limits, edge throttles and a fail-closed kill switch. An in-process counter is insufficient. The current browser-local saved data also needs shared-device and logout handling.
4. Preserve upload caps, strict PDF/PNG and WAV validation, explicit consent, finite provider timeouts and bounded polling. Keep temporary results isolated and expiring. Confirm provider retention and deletion separately. Disable sensitive access logs and traces. Retain aggregate health, latency, error category and spend only. Never log request bodies, conversations, recordings, headers, signed links, capabilities or credentials. Test isolation, expiry, abuse controls and failure recovery before approval.

### Local checkpoint and proposed commit

`.tmp/phase10-reviewed.zip` contains the reviewed source, pins, docs and existing private vision evaluation code and notes. Its sibling `.sha256` records the digest. Keep the checkpoint private. Private audio, generated builds, browser evidence, credentials, dependencies and logs are excluded. Existing checkpoints are preserved. Nothing was staged, committed, pushed, published or deployed.

Recommend only these files for the owner's next review and commit.

```text
.env.example
README.md
backend/app/academy.py
backend/app/coach_policy.py
backend/app/demo.py
backend/app/jobs.py
backend/app/main.py
backend/app/sarvam.py
backend/app/voice.py
backend/app/voice_routes.py
backend/package_academy.py
backend/tests/test_coach_policy.py
backend/tests/test_preview.py
backend/tests/test_voice.py
docs/PHASE_10.md
docs/SARVAM_PRODUCTS.md
docs/VOICE.md
frontend/index.html
frontend/src/ActivityArt.tsx
frontend/src/App.test.tsx
frontend/src/App.tsx
frontend/src/CoachOrb.tsx
frontend/src/Landing.tsx
frontend/src/Shell.tsx
frontend/src/api.ts
frontend/src/main.tsx
frontend/src/planner/Academy.tsx
frontend/src/planner/PlanTools.tsx
frontend/src/planner/Planner.tsx
frontend/src/planner/Reflections.tsx
frontend/src/premium.css
frontend/src/styles.css
frontend/src/training/Training.tsx
frontend/src/voice/Companion.tsx
frontend/src/voice/DiscussionPanel.test.tsx
frontend/src/voice/DiscussionPanel.tsx
frontend/src/voice/api.ts
frontend/src/voice/discussion.css
frontend/src/voice/discussion.test.ts
frontend/src/voice/discussion.ts
frontend/src/voice/discussionAudio.ts
```
