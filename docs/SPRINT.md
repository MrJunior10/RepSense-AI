# RepSense AI · hackathon release handoff

**Checkpoint `9c4b3eb` on main and hackathon-checkpoint.** The public Render service returned mock mode and readiness 204. Both `/review/api/health` and `/mcp` returned 404 before private activation. The deployed commit has not been independently confirmed. The Cowork compatibility update is local. Ten integrations have owner-reported local live acceptance. Hosted acceptance and the external Cowork read remain pending.

## Evidence and owner acceptance

The [historical evidence](SARVAM_PRODUCTS.md) is owner-reported. Each row has offline tests. No row has a verified hosted live run on this candidate. The product score does not establish that a provider was called. Perform paid checks only after independent owner approval. Reuse historical results when possible.

| Product | Implementation and local evidence | Prior live | Hosted live | Owner acceptance |
|---|---|---|---|---|
| 105B | V2 chat history, language, safety, 402 and optional activity proposal | Yes, earlier coaching and plans | Pending | Run the loop below and check one follow-up |
| Token Factory | EmbeddingGemma 2 exercise retrieval and Gemma 4 31B constrained review | Yes, both | Pending | Search for a gentle standing exercise, then inspect Independent plan review against the template |
| Translate | Six ordered cues, prescribed names and quantities separate | Yes, Bengali | Pending | Translate one week to Bengali and compare names, minutes, sets and reps |
| Saaras | Bounded speech input and editable Coach transcript | Yes, English and Bengali | Pending | Read one short question, compare the transcript before sending |
| Bulbul | Speech synthesis, playback and three pinned English WAVs | Yes, English and Bengali | Pending | Listen to an approved answer in the selected language |
| [Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) | Classifies change requests. RepSense supplies the shortened English cues | Yes, earlier adaptation only | Pending | Choose Adapt workout → Simplify the instructions → Review change. Check cues and unchanged dose. Prism does not generate text |
| Dictate | Voice-to-journal draft with explicit edit and save | Yes | Pending | Dictate a fictional reflection, edit a word, review before saving |
| Document AI | PDF/PNG validation, job isolation and structured preview | Yes, four exercises | Pending | Import the example PDF, compare all four rows and quantities before acceptance. Reject unsupported input |
| Content Studio | Verified Bulbul source, signed S3 transfers, Hindi export, 24-bit WAV conversion and Academy playback | Owner verified locally through recovery of the completed Wall push-up export | Pending | Preserve the Hindi result. Tamil unverified |
| Voice Agents | Committed multilingual v1. Owner confirmed local live acceptance passed. Implementation frozen at checkpoint `9c4b3eb`. | Yes, local | Pending | Retain the accepted implementation. |
| Cowork | Personal Bearer authentication, one approved read, revocation and cross-user isolation tested offline. | No external connection verified | Pending | Confirm authentication, then test one fictional read below. |

**Judge sequence.** Use a private window at `https://repsense-ai.onrender.com/review` only after activation. Send an individual invitation separately via a private channel. Never put it in the URL. Consent and confirm live mode. No account registration. The session lasts up to 20 minutes and a second login with the same invitation replaces it. Finish with **End live review**. Work is tab-local, so avoid reloads.

1. In AI Coach ask “I have 15 minutes, no equipment and want beginner strength training. What should I do?” Follow with “Can you explain the second movement in Hindi?” Check context, relevance and language. Avoid medical prompts.
2. Choose **Plan with Coach**, review the recognized choices and correct them. Request a proposal. Verify the planner is unchanged until applying. The intent parser, explanations, schedule and dose are local. 105B chooses eligible movements.
3. Complete a comfortable activity and log actual minutes in Planner. Check Overview and Progress. Choose **Plan my next workout**, enable the local log and review preferences. Separately opt in to sharing the displayed last pair, duration, weekly count and next slot. No dates, notes or raw history. Request a paid proposal and assess whether the next pair reflects the prior activity. Back clears consent. Reject or explicitly apply. The hosted test must demonstrate actual useful adaptation.
4. Stop on an unexpected failure, exhausted allowance or 402. Do not retry uncertain operations. Record only UTC time, feature, result, sanitized stage/status and billing delta. Never save payloads, voice, secrets, signed links, participant data or HARs.

## Owner preflight

- In Sarvam, select the right organisation. Inspect **Settings → Billing → Credits Left**, **Plans & pricing**, **Usage** and the workspace data policy. Verify promotional terms, remaining project ceiling after previous use, product coverage, rates, rounding, retention, no auto-recharge and no postpaid contract. [Standard billing](https://docs.sarvam.ai/api/platform/billing) shares prepaid credits across the organisation and stops API requests at 402 without automatic top-up. [Enterprise Voice Agents](https://docs.sarvam.ai/voice-agents/pricing) can be postpaid. The reported ₹1,000 balance and specific promotion are unverified. Keep the project total within 1,100 credits across all processes and other callers. No purchases.
- **Studio.** Check the previous Wall push-up job and Usage, including whether a usable export already exists. The earlier incident predates stage reporting. Confirm Dubbing API entitlement, rights, retention, English to Hindi, preset Ishita, cloning disabled and exact signed upload and download destinations with Sarvam. [Workflow](https://docs.sarvam.ai/creative/api/dubbing/overview) · [preset](https://docs.sarvam.ai/creative/api/dubbing/how-to/choose-a-voice) · [billing](https://docs.sarvam.ai/creative/api/dubbing/faq). The 4.864 s press clip at ₹40/min would be about ₹3.33 for five billed seconds before tax. Confirm rounding and terms.
- **Voice Agents.** Follow the [multilingual policy and local startup instructions](COMPANION_INSTRUCTIONS.md). Review all eleven greetings and the agent's language allowlist before binding the approved version. One 45 s call is one pulse, ₹3.50 on the documented pay-as-you-go rate.
- **Cowork.** [Cowork's announcement](https://docs.sarvam.ai/changelog/2026/11/30) lists personal keys. Check the actual authentication menu for a personal key that sends an Authorization Bearer header and private visibility. RepSense does not implement an OAuth authorization server or dynamic client registration. If only OAuth or shared credentials are available, leave the connector disabled. Never put a key in a URL or use unauthenticated access. The [weekly instructions](../frontend/src/planner/cowork/SKILL.md) and approved download in a private Cowork chat are a manual alternative only.

## One free Render Docker service

**Additional hosting target ₹0** within [Free limits](https://render.com/docs/free). Retain the existing service, URL, Free instance, Dockerfile, default command, one process, health check `/readyz`, no disk or database. Confirm available workspace hours, bandwidth/build allowance and no chargeable overages. Cold starts and idle spin-down are expected. Do not use keep-alives. Verify TLS, exact Host, secure cookies, WebSocket upgrade, no ingress body/header capture, limits and no POST retries before inviting reviewers.

1. Owner reviews the file list and checkpoint. A push to main auto-deploys. First deploy only with `REPSENSE_HOST=repsense-ai.onrender.com`, `REPSENSE_ACCESS=demo`, `REPSENSE_MODE=mock`, port 10000 and no real secrets or live flags. Run public acceptance below. Keep a known-good mock rollback.
2. In Render → existing service → Environment → [Secret Files](https://render.com/docs/configure-environment-variables), add file `SARVAM_API_KEY` containing only the owner-entered runtime key. With `REPSENSE_KEY_SOURCE=mount` the live backend reads only `/etc/secrets/SARVAM_API_KEY`. Never use a frontend variable, Docker ARG, repository or shared transcript. Keep secrets out of [Docker build arguments](https://render.com/docs/docker).
3. For Academy, after rights confirmation, add three more secret files named `press.wav.b64`, `heel.wav.b64`, `roll.wav.b64`. Each contains just base64 of its matching verified WAV. The combined payload is 659,180 bytes before the key. Respect the 1 MB total including other files. Use this owner-only PowerShell command from the repo root, once per lesson, paste into the corresponding file and clear the clipboard. Never regenerate the originals.

```powershell
$lesson = 'press' # repeat for heel and roll
$wav = Resolve-Path -LiteralPath "backend/academy/bulbul-v3-shubh/$lesson.wav"
Set-Clipboard -Value ([Convert]::ToBase64String([IO.File]::ReadAllBytes($wav.Path)))
# After pasting
Set-Clipboard -Value ''
```

4. Generate each invitation privately with a password manager or a cryptographically random 32-byte value encoded as 64 lowercase hex characters. Store the original in your private vault. Hash the ASCII invitation string using SHA-256, lowercase hex. Use distinct aliases, one per person. Generate each personal Cowork key independently the same way. Never reuse the invitation. Example owner-only PowerShell from the project root, with clipboard history and sync disabled, gives the digest on screen and sends only the new token to the clipboard. Save privately then clear it.

```powershell
$token = .\backend\.venv\Scripts\python.exe -c "import secrets;print(secrets.token_hex(32))"
Set-Clipboard -Value $token
$sha = [Security.Cryptography.SHA256]::Create()
[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($token))).Replace('-','').ToLowerInvariant()
$sha.Dispose()
Remove-Variable token
# After private storage
Set-Clipboard -Value ''
[DateTimeOffset]::UtcNow.AddHours(2).ToUnixTimeSeconds()
```

5. Only after approval, set these runtime settings in one change. Replace every angle-bracket field privately. The time command gives a two-hour absolute UTC expiry, at most 24 hours ahead. Use one owner invitation for preflight. Keep unverified switches off and omit their cost entries.

```dotenv
REPSENSE_HOST=repsense-ai.onrender.com
PORT=10000
REPSENSE_ACCESS=hackathon
REPSENSE_MODE=live
REPSENSE_KEY_SOURCE=mount
REPSENSE_EPHEMERAL=accept-reset
REPSENSE_UNTIL=<Unix seconds>
REPSENSE_REVIEWERS={"<invitation digest>":"owner"}
REPSENSE_BUDGET_MILLI=40000
REPSENSE_COSTS_MILLI={"coach":1000,"plan":1000}
REPSENSE_VOICE=off
REPSENSE_GEMMA=off
REPSENSE_DOCUMENT_AI=off
REPSENSE_DUBBING=off
REPSENSE_COMPANION=off
```

These are suggested **reservations**, in thousandths of a credit. Validate each against the maximum billable input and output, minimum charges, polling and applicable taxes before enabling. Increase or omit any unverifiable entry. Only listed operations can spend. The following expanded example replaces the costs object after verification.

```json
{"coach":1000,"plan":1000,"plan/translate":5000,"plan/review":2000,"voice/transcribe":1000,"voice/discussion":1000,"voice/synthesize":4000,"exercises/search":1000,"plan/adapt":1000,"journal/dictate":1000,"import":5000,"academy/dub":8000,"companion/session":5000}
```

| Feature | Additional settings once verified |
|---|---|
| Speech and journal | `REPSENSE_VOICE=on`, `REPSENSE_TTS_MODEL=bulbul:v3`, `REPSENSE_TTS_SPEAKER=shubh`, `REPSENSE_DISCUSSION_TURNS=3`, `REPSENSE_DISCUSSION_SECONDS=90`, `REPSENSE_DISCUSSION_PHRASE=6` |
| Review and import | `REPSENSE_GEMMA=on`, `REPSENSE_DOCUMENT_AI=on` |
| Academy | `REPSENSE_PRIVATE_AUDIO=mount` enables the verified pack. For approved live dubbing use `REPSENSE_DUBBING=on`, `REPSENSE_DUB_STORAGE_HOST=saas-prod-studio-app.s3.amazonaws.com` and `REPSENSE_DUB_MAX_JOBS=3`. The shared limit defaults to 3 and accepts 1–5. Each job requires separate consent. Failed attempts count. |
| Companion | Voice on plus `REPSENSE_COMPANION=on`, `REPSENSE_AGENT_ORG=<org>`, `REPSENSE_AGENT_WORKSPACE=<workspace>`, `REPSENSE_AGENT_APP=<app ID>`, `REPSENSE_AGENT_VERSION=<positive integer>`, `REPSENSE_AGENT_POLICY=fitness-v1:<same integer>`, `REPSENSE_AGENT_WS_HOST=<exact hostname>` |
| Cowork | Only for a verified private client, add `REPSENSE_COWORK_KEYS={"<separate personal key digest>":"owner"}`. Otherwise omit the variable entirely |

The existing reviewer profile still requires `/data/review.db` and a persistent ledger. Temporary mode uses a new private SQLite file per process, max 100 credits, 40 per person, two active operations globally and one per alias, 16/8 reservations per minute and tighter feature limits. Failed attempts can consume allowance. Review, import and managed conversation each allow one operation across all reviewers. Dubbing allows one active job and four starts per minute, subject to the shared limit and remaining budget. At 8,000 milli-credits per reservation, three attempts reserve up to 24 credits. **Restarts, overlapping releases and free spin-down can reset or duplicate allowances.** The ledger cannot guarantee total spend. Reconcile dashboard usage before any reactivation. Expiry blocks new private access, active calls are checked every two seconds, submitted jobs may continue to incur charges, and a cold start after expiry serves only demo. Disable live flags, restore demo/mock, remove secrets, invitations and keys, redeploy and verify public mock after judging. Revoke keys if compromised.

### Private Cowork registration

1. Keep the existing Free Docker service. The public mock route alone cannot serve MCP. Use the hackathon settings above with an owner invitation and **a different** Cowork key. Set `REPSENSE_COWORK_KEYS` to a JSON object mapping the SHA-256 digest of the personal key to the same alias as the invitation. No Cowork cost entry is required. Retain approved settings for other products. The hosted launcher currently uses a single Sarvam mount, so the dedicated local Voice Agents key needs separate handling before hosted voice acceptance.
2. Checkpoint `9c4b3eb` accepts only MCP 2025-11-25 with a strict request shape. The local update supports 2025-11-25, 2025-06-18 and 2025-03-26, metadata and ping. Only with owner approval, deploy the chosen revision once. **Save only** stages Render variables for the next deploy. A push to main can trigger it. Check `/readyz` returns 204, `/api/health` returns mock, anonymous `/review/api/health` returns 401 and a cookie-free POST to `/mcp` without authorization returns 401. GET on an enabled `/mcp` returns 405 because it uses JSON POST without an SSE stream.
3. In Cowork, add **RepSense Weekly Insights**. Use **Only me**, Server URL `https://repsense-ai.onrender.com/mcp`, Streamable HTTP, personal Bearer authentication. For a Bearer field enter only the raw personal key. For a custom header use name `Authorization` and value `Bearer <raw personal key>` with one space. Leave OAuth fields blank. Test before granting any read. The only tool should be `reviewed_week` with no arguments.
4. Open `https://repsense-ai.onrender.com/review` privately and sign in with the matching invitation. Keep that 20-minute session open. Warm the service before authorizing the 60-second read. Logout, replacement login, expiry, revocation or restart invalidates the pending read.

## Controlled owner-only tests

- **Studio** → Academy → Wall push-up. Listen to the English source first. Confirm Hindi, rights and billing, authorize once and submit once. Stay on the page for up to three minutes. Verify an intelligible Hindi exercise cue in the returned player. The API sequence is create → signed raw WAV PUT without API key → start → live-status → fresh matching audio export → signed download. No redirects or retries. On failure record only stage/category/status. Check the previous job and charges before any further action. A storage error needs exact host and signed PUT permission confirmation from support.
- **Managed agent** → Voice Companion → English → authorize microphone and Start conversation. Ask for a gentle no-equipment warm-up. Interrupt playback with “हिंदी में बताइए”. Verify relevant Hindi speech, mute, unmute and End session before 45 seconds. Check the mic indicator clears, the dashboard records exactly one interaction and no reconnection occurs. Mock rehearsal and AI Coach discussion are separate.
- **Cowork** → Connectors → custom connector. Only after compatibility and approval, use `https://repsense-ai.onrender.com/mcp`, private visibility, personal Bearer key, connection test and attach in Agent Builder with the weekly instructions. Sign in to the matching reviewer account. Progress & Insights → Weekly review for Cowork → leave fictional example selected. Inspect the exact numbers, then allow one read. In Cowork request “Use reviewed_week once for this approved fictional summary. Compare logged sessions with target and suggest one small scheduling change.” Verify 2 of 3 sessions and 27 minutes, no reflection or journal text. Test replay, expiry at 60 s, revoke and wrong identity. Never publish a shared token. Cowork's own usage is outside this ledger.

## Reproduction

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe package_academy.py verify
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe -m pytest
Set-Location '..\frontend'
npm.cmd ls --depth=0 --offline
npm.cmd run lint
.\node_modules\.bin\biome.cmd check public/voice-capture.js public/companion-capture.js
npm.cmd test
node --test checks/vision/verify.mjs
npm.cmd run build
Set-Location '..\backend'
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

Open [local mock](http://127.0.0.1:8090/#overview). After an approved deployment, run in a second window. Expect 204, 204, mock, 200. In a private browser verify the live login appears only at /review when enabled, an anonymous /review/api/health fails, the public root stays mock even after signing in, and ending the review invalidates private calls.

```powershell
$base = 'https://repsense-ai.onrender.com'
(Invoke-WebRequest -UseBasicParsing "$base/healthz" -MaximumRedirection 0).StatusCode
(Invoke-WebRequest -UseBasicParsing "$base/readyz" -MaximumRedirection 0).StatusCode
(Invoke-RestMethod "$base/api/health").mode
(Invoke-WebRequest -UseBasicParsing "$base/?utm_source=judging" -MaximumRedirection 0).StatusCode
```

## Local release checks

667 checks passed across 410 backend tests, 253 frontend tests and 4 vision invariants. Ruff, Biome including both capture worklets, Python and npm dependency checks, TypeScript, Vite and three audio pins passed. Two dependency deprecation warnings concern Starlette TestClient and the SDK's Pydantic field. The real build served through the in-process boundary with injected settings, zero upstream requests, verified text mounts and private/public audio isolation. No fresh Linux container or Render test. The local Chrome mock walkthrough covered planner, journal, import, Academy sample playback, weekly export, rehearsal, discussion correction and navigation.

At 125% simulated display scale and 1536×720 CSS pixels, native 80% baseline vs revised 100% gave a 220 px rail in both, 1450×579 vs 1450×575 hero, 420×529 vs 420×525 cards and movement row bottom 883 vs 875 of 900 physical pixels. Four cards also fit at 1366×768, 1440×900 and 1920×1080. No page overflow across ten destinations at those sizes plus 390×844 and 820×1024. The narrow header extends 8 px into its gutter and the Academy decorative ring clips inside its panel. No page-width clipping was observed.

Vision changes reject full-depth jumps and stale squats, include the first observed home frame in return dwell and improve missing-joint guidance and manual fallback. The experimental detector was not promoted. Use [owner acceptance](OWNER_ACCEPTANCE.md) and [the exercise worksheet](EXERCISE_VALIDATION.md). Compare manual counts for each of the four exercises, partial reps, loss and reacquisition, both curl sides and repeated lunge sides. If tracking fails, stop and log manually. No hardware accuracy claim.
