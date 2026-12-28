# Phase 11 · Release assessment and operator guide

**Public demonstration** — GO for an isolated local rehearsal and a supervised, credential-free Linux staging test. Hold the public URL until the image, TLS, request limits, browser and restart checklist passes. **Authenticated live** — NO-GO. The code has a separate reviewer boundary. Runtime metering, private provider settings, deployment ingress and the durable volume need independent checks. No service was provisioned. No paid requests or account checks were made.

The owner reports 46/50, all eleven product points and an initial submission. [Per-product evidence](SARVAM_PRODUCTS.md#eleven-product-tracker) records eight owner-tested paths. Keep that evidence separate from the score and this offline review.

## Try the complete loop

Use the installed Windows environments in PowerShell. This loopback command forces injected mocks. The local preview allows the existing browser preferences and verified local narration. The hosted build disables browser saves and its public profile always serves a labeled sample tone.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
Set-Location -LiteralPath '..\backend'
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

1. Visit [the local workspace](http://127.0.0.1:8090/#overview) in a fresh private window. Verify the mock label. Choose **Plan with Coach** → **Build strength** → **Review preferences** → **Preview sample workout**. Inspect the weekly proposal. Reject it first and verify no new plan. Request again and choose **Replace weekly plan**.
2. Open AI Coach and use **Plan with Coach**. Enter “Yesterday's workout was too difficult. I have only 15 minutes today, no equipment, and I want something easier. Explain it in Bengali.” Select **Adjust my next workout using my preferences and log on this device**. Choose **Review preferences** and **Preview sample workout**. With no actual log, there must be no invented activity. Review the 15-minute Bengali explanation, exercise prescriptions and gentler volume. This preview still leaves the active week unchanged.
3. Choose **Apply to next workout**. Open the movement guide. Leave the camera off. Manually record 12 minutes in Planner. Compare Overview, the completed session and Progress. Request the next workout with context enabled and verify the recorded minutes and next unfinished slot. Disable context and compare. Clear test data in Settings or close the private window. Stop the process with Ctrl+C.

### How decisions are made

A coach message or explicit goal can open the same review from Overview, Coach, Planner or Progress. The only allowed intent is a workout proposal. A bounded local parser extracts supported constraints and explanation language, checks fitness scope and ambiguity, and returns typed data. Review and edit the inputs before generating. This is rule-based language coverage. It will miss some natural phrasing. No autonomous tools or arbitrary model navigation.

The opt-in context step uses plan preferences and a recent recorded session locally. It targets the first unfinished slot. Where minutes are missing, recorded time can inform an easier request. The user can override the choices. Only ordinary planner fields go to the existing planner. The separate live path uses one bounded 105B selection with reasoning_effort set to "none" and max_tokens 1024. Mock plans are deterministic. Reviewed catalog movements, valid equipment, mode and prescription limits are checked before application. A short authored explanation can use Bengali, Hindi or English. Names and detailed instructions may still be English. Full Translate, search, adaptation, review and speech remain separate user actions.

Approval can replace the week while preserving recorded activity or adjust just the next slot in memory until completion, reload or week change. Planner offers guidance, manual recording and a supported matching training setup. No automatic camera start. Weekly progress uses actual logs. The visual changes concentrate on the next action, progress gauges, contextual Coach cards, selection feedback and setup guidance. Training shows framing evidence without implying measured accuracy. Prior experimental evidence does not justify replacing production detection. No vision algorithm change or new accuracy claim.

## Architecture and trust boundaries

Use one origin per access mode. The [two-stage image](../Dockerfile) builds with Node 24, lockfile install without lifecycle scripts, TypeScript, Vite and the local pinned model. It copies the compiled UI, local model, WASM, notices, reviewed catalogs and FastAPI runtime to Python 3.13 slim. The [allowlist](../.dockerignore) excludes private audio, checkpoints, videos, evaluation sets, local configuration and credentials. Runtime dependencies use exact versions with pip check. Base image tags can move. Resolve and record image digests, run a current dependency and image scan and retain the tested artifact for rollback before publishing.

    HTTPS / WSS → single TLS ingress → serve.py → Hosted
      ├─ hash-routed index, allowlisted built assets, health probes
      ├─ public origin → injected demo providers only
      └─ private origin → consent + session → usage ledger → existing API → fixed providers

One process per service. The [entry point](../backend/serve.py) binds the container port, caps concurrency at 40 and keep-alive at 5 s, limits WebSocket messages to 2,048 bytes and queue depth 8, and permits 55 s for graceful shutdown. No forwarded-header trust or application access logs. The [ASGI gate](../backend/app/hosted.py) applies exact Host and HTTPS Origin checks, route/method allowlists, no credentialed cross-origin access and no redirects into alternate API spellings. Queries are denied except for [bounded public demo navigation tags added in Phase 11.2](PHASE_11_2.md#public-links). Only expose port 443 behind a trusted proxy. The private container hop is HTTP and cannot itself establish external TLS. Keep the origin port unreachable from other tenants and the internet. Block plain HTTP submissions at ingress. Never expose the development factory, Vite or a second port.

The app uses hash URLs such as `/#ai-coach`. Unknown routes return an error. Only fingerprinted JS, CSS and fonts get one year of immutable caching. HTML, API output, audio, unversioned assets and errors use no-store. Keep the edge from overriding these headers. HSTS, framing denial, nosniff, same-origin resource isolation and restrictive CSP are applied at the boundary. The browser may connect only to its own origin and its exact WSS host. No inline scripts, external fonts or remote model requests. Camera and microphone permissions remain separate.

### Access and privacy

* **Demo** requires `REPSENSE_ACCESS=demo` and `REPSENSE_MODE=mock`. Do not configure secrets or private mounts. Anonymous visitors receive a random secure cookie for isolated mock job ownership and request counters. Visitor counters expire after 20 idle minutes, cap at 256 per limiter and have a shared burst ceiling. These controls cannot stop distributed abuse. Apply edge rate and bandwidth limits. Treat demonstrations as fictional, including imported examples and test tones.
* **Private review** requires `REPSENSE_ACCESS=reviewer` with `REPSENSE_MODE=live` on a different host. Static public resources and probes carry no private data. Every API and managed socket requires a valid session. Use random 32-byte invitations encoded as 64 lowercase hex characters. Issue a different invitation privately to each reviewer. The runtime map holds only SHA-256 digests of the exact invitation text and opaque aliases. Invitations are reusable until revoked. Enforce a private browser window per reviewer. Never put invitations in links, logs or frontend configuration.
* Consent and exact origin are mandatory for login. Ten attempts per minute globally. A new login replaces that subject’s session. The `__Host-repsense` cookie uses HttpOnly, Secure, SameSite Strict, Path=/ and absolute 20-minute expiry. The ledger stores a hash. A session-specific view value binds writes and job reads to the loaded page. Logout clears the server session and requests browser data clearing. End live review and close all private windows. Revocation requires removing the alias, invalidating its sessions and replacing its invitation. Neither hosted mode loads or saves browser journals or workout preferences.
* A job requires both session ownership and its own high-entropy capability. Uploads require confirmation, explicit mode, MIME and length checks. JSON is limited to 8,192 bytes, sheets to 900,000 bytes, short PCM clips to 6 s and discussion input to 12 s. Signed media access retains exact HTTPS destination checks, no redirects or credential forwarding to storage. Keep upstream headers and signed URLs private. The coaching response cap is 65,536 bytes. Bounded reads reject unexpected compression. Jobs expire within 480 s of submission with at most 12 held locally, a 180 s processing deadline and local cancellation on discard or shutdown. Restart loses the in-memory results. Local cancellation cannot guarantee provider cancellation or deletion.
* Managed voice uses consent, an exact-origin and session-bound 20 s ticket, single use, a 45 s call deadline and periodic session revalidation. The public profile denies sockets. Local hands-free coaching uses separate speech and chat routes.
* Short request events contain only a server-generated correlation ID, event category, status and elapsed milliseconds. Match `X-Request-ID` with the event, including authentication, authorization, limit, upstream, unavailable and timeout categories. For async jobs separately record only the displayed sanitized failure stage, category and optional status. Avoid request dumps, HAR files, speech, documents and raw exception traces. Disable body, header, cookie and query capture at the edge too. Restrict log access and retention. Protect the ledger as sensitive metadata.

Review references include [OWASP session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html), [CSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html) and [WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).

### Durable cost controls

[The ledger](../backend/app/ledger.py) uses [SQLite immediate transactions](https://www.sqlite.org/lang_transaction.html) on one writable persistent **local** filesystem. Use exactly one instance and worker. Jobs, supplemental process counters and voice tickets are process-local. An authenticated operation reserves its full reviewed maximum before dispatch, including an entire job lifecycle or voice call. Sockets reserve before opening the provider connection. Rejections after reservation, cancellations, timeouts and unknown outcomes keep the debit. No paid retries. Concurrent reservations release on completion, including background task completion, with a 240 s crash lease. HTTP has a 35 s outer deadline. A disabled, missing, locked or invalid ledger denies spend. Startup never initializes it.

| Scope | Global | Per alias |
|---|---:|---:|
| Rolling 60 s | 16 | 8 |
| Rolling 24 h | 100 credits | 40 credits |
| Active reservations | 2 | 1 |

The lower of the allocation and these ceilings applies. Per-operation lifetime ceilings are in `OPERATIONS`. Examples include 40 coach requests, 20 plans and one each for import, dub, independent review and managed call. Existing provider limits can stop work earlier. Usage indicators include shared process totals and are not invoices.

* Set `REPSENSE_BUDGET_MILLI` to a positive integer in thousandths of a credit. Allocate only the unspent amount after prior and external commitments, never more than 1,100,000. Keep the original allocation across restarts. Existing debits already count against it.
* `REPSENSE_COSTS_MILLI` is a JSON object keyed by the exact operation suffixes in `OPERATIONS`, with positive integer upper bounds for the entire action. Omitted operations cannot dispatch. Obtain a written conversion from billed units to credits, cover maximum input and output, rounding, taxes, all calls in a compound operation, silence and remote job charges. Verify account caps and disable unrelated use. **Do not enter example prices or rely on this ledger to constrain another client.** If a ceiling cannot be justified, omit that operation. An empty policy prevents startup.
* Stop admission at ingress and set `UPDATE control SET enabled=0 WHERE id=1;` in a trusted local SQLite administration session to pause new spend. Check readiness fails. Stop the service for an emergency, review in-flight work with the provider and reconcile reservations. Never delete usage or roll back the disk to reset quota. If lost, block live access until all uncertain spend has been reconciled. Retire reviewer records under an explicit retention policy after the review.

## Owner deployment runbook

These steps require separate owner action. Start with an isolated, private Linux build machine. Use the complete reviewed source tree with the Docker allowlist, including the new files. Never upload a working directory or private checkpoint as the build context to a remote builder.

### Credential-free image and staging

Run from the reviewed repository root on Linux with a local Docker daemon. This smoke check publishes only to loopback. The reserved DNS name is for the local Host header test only. No keys, private mounts or outbound network are required by the application.

```sh
set -eu
docker build --pull -t repsense:11 .
docker run --rm --network none repsense:11 python -m pip check
docker run --rm --network none repsense:11 python -c 'import os; assert os.getuid()==10001'
docker run -d --name repsense-stage --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --memory=512m --cpus=0.5 --pids-limit=100 --cap-drop=ALL --security-opt=no-new-privileges \
  -p 127.0.0.1:10000:10000 -e REPSENSE_HOST=stage.invalid -e REPSENSE_ACCESS=demo \
  -e REPSENSE_MODE=mock repsense:11
probe() {
  curl -fsS --retry 6 --retry-connrefused --retry-delay 1 -H 'Host: stage.invalid' \
    http://127.0.0.1:10000/readyz -o /dev/null
  curl -fsS -H 'Host: stage.invalid' http://127.0.0.1:10000/api/health
  curl -fsS -H 'Host: stage.invalid' http://127.0.0.1:10000/ | grep -q 'content="demo"'
}
probe
docker restart -t 60 repsense-stage
probe
docker stop -t 60 repsense-stage
docker rm repsense-stage
```

Only the free readiness probe repeats while the container starts. Use an approved vulnerability scanner against the resolved image. Check OS packages, Python dependencies and frontend lock, retain scan results and digest, and resolve or explicitly review relevant advisories. Stage behind private TLS with the actual hostname before opening traffic.

### Preferred public demo host

For a judging window, budget for a single always-on Render Starter web service. [Render pricing](https://render.com/pricing.md) lists $7/month for 0.5 CPU and 512 MB. The $0 tier is a cold-start risk. The demo needs no disk. A separate paid instance plus 1 GB at $0.25/GB-month would add about $7.25 before traffic, builds, taxes or provider usage. [Persistent disks](https://render.com/docs/disks) are mounted at runtime on one instance. These are sizing assumptions for small reviews, not load-test results. [Railway Hobby](https://docs.railway.com/pricing/plans) starts at $5/month including $5 usage with variable additional usage. Render is simpler for predictable demo compute billing.

1. After staging acceptance, select **New → Web Service** using a reviewed, owner-approved source revision. Use the repository root, Docker runtime, `./Dockerfile`, default image command, one instance, automatic deploys off. Prefer promoting the identical scanned image by digest from an owner-approved private registry when available. If rebuilding, repeat verification for the resulting image. Do not publish artifacts without permission.
2. Set only `REPSENSE_ACCESS=demo`, `REPSENSE_MODE=mock`, `PORT=10000` and `REPSENSE_HOST` to the exact assigned lowercase DNS name without protocol, port, path or wildcard. Use the assigned onrender.com hostname initially. If assigned after creation, keep the service closed until configured and redeploy. Do not trust incoming headers to select it. [Render web services](https://render.com/docs/web-services) expect the server on all container interfaces. Keep secrets out of the build. [Docker builds on Render](https://render.com/docs/docker) may receive environment variables as build arguments.
3. Set [health check](https://render.com/docs/health-checks) path `/readyz`. Confirm its Host matches the single allowed hostname. Changing to a custom domain requires coordinated configuration and a new check. Reject aliases. Verify [managed TLS and redirects](https://render.com/docs/tls), no bare origin access, no external scripts, an edge body limit of 1 MB, request rate limits, restricted logging, a 60 s shutdown allowance where configurable and no edge retries of POST or WebSocket requests. If the provider cannot enforce the required isolation, restrict access until a suitable ingress is in place.
4. After assigning the real value to `$DemoHost`, run the following PowerShell checks. Expect 204, 204, mock and 32,044 bytes. Check no-store on index, API and audio and immutable only on fingerprinted assets. Verify model and WASM MIME, keyboard and mobile navigation and the full mock loop. Try two isolated private profiles. Check activity disappears on refresh and cannot cross profiles. Confirm no outbound provider traffic or microphone/camera activation. Restart and repeat. Monitor memory and rejected requests during a small concurrent rehearsal. Roll back to the previous scanned **demo** image or close traffic on failures.

```powershell
$DemoHost = Read-Host 'Exact approved demo hostname'
if ($DemoHost -notmatch '^[a-z0-9-]+(\.[a-z0-9-]+)+$') { throw 'Hostname only' }
$base = "https://$DemoHost"
(Invoke-WebRequest -UseBasicParsing "$base/healthz" -MaximumRedirection 0).StatusCode
(Invoke-WebRequest -UseBasicParsing "$base/readyz" -MaximumRedirection 0).StatusCode
(Invoke-RestMethod "$base/api/health" -MaximumRedirection 0).mode
(Invoke-WebRequest -UseBasicParsing "$base/api/academy/source/press" -MaximumRedirection 0).RawContentLength
```

### Separate private reviewer host — blocked until approved

Use a different, firewalled single Linux host with a persistent local volume, TLS reverse proxy and a prebuilt image. Do not convert the demo service or inject secrets into its build. The following is an owner-only template for an isolated Docker host. No valid policy, runtime secret, account setting or authorization is supplied.

1. Provision `/srv/repsense/data` on the durable mounted disk, mode 0700, UID and GID 10001. Confirm the mount and backups independently. **Only for the first empty volume** initialize once. Refuse initialization after any ledger loss.

```sh
docker run --rm --network none --mount type=bind,src=/srv/repsense/data,dst=/data \
  repsense:11 python -m app.ledger /data/review.db
```

2. In an owner-managed runtime secret manager provision `REPSENSE_HOST`, `REPSENSE_ACCESS=reviewer`, `REPSENSE_MODE=live`, `PORT=10000`, `SARVAM_API_KEY`, `REPSENSE_BUDGET_MILLI` and `REPSENSE_COSTS_MILLI`. Set `REPSENSE_REVIEWERS` to a JSON object mapping one to ten distinct lowercase invitation digests to unique pseudonyms matching `[a-z][a-z0-9_-]{1,31}`. Do not reuse pseudonyms across people. Keep optional product switches off. Use a temporary root-only secret-manager projection at `/run/secrets/repsense-runtime` in Docker env-file format, one assignment per line with compact JSON and no shell quotes. Restrict host and Docker administrator access. Do not echo values, use a build argument, put a key on the command line or export container configuration.
3. If separately authorized for reviewers, restore the private Academy package offline. Supply the original ZIP in `/srv/repsense/private-input` as `academy-private.zip`, read-only to UID 10001. Prepare a separate empty, writable `/srv/repsense/academy` owned by 10001. Verify package SHA-256 `7ddd36c149901543e3acbe3676e748d9e228adda0228f8353144878e04c9c6a9` and the checkout pins. Leave private media absent until distribution is approved.

```sh
docker run --rm --network none \
  --mount type=bind,src=/srv/repsense/private-input,dst=/srv/backend/.tmp,readonly \
  --mount type=bind,src=/srv/repsense/academy,dst=/srv/backend/academy \
  repsense:11 python package_academy.py install
docker run --rm --network none \
  --mount type=bind,src=/srv/repsense/academy,dst=/srv/backend/academy,readonly \
  repsense:11 python package_academy.py verify
```

4. For authorized narration set `REPSENSE_PRIVATE_AUDIO=on` and add the **read-only Academy mount only** from the verify command before the image name below. Without it expect no private narration. For dubbing, require provider approval of the precise Azure Blob host, separate feature authorization and the pins. A service without the prerequisites must leave dubbing disabled.

```sh
docker run -d --name repsense-review --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m \
  --memory=512m --cpus=0.5 --pids-limit=100 --cap-drop=ALL --security-opt=no-new-privileges \
  --stop-timeout=60 -p 127.0.0.1:10001:10000 --env-file /run/secrets/repsense-runtime \
  --mount type=bind,src=/srv/repsense/data,dst=/data repsense:11
```

5. Route only the approved HTTPS hostname through a trusted proxy to `127.0.0.1:10001`. Preserve exact Host, Origin and WebSocket upgrade, prevent cross-origin access, enforce the ingress controls above and allow at least 60 s socket timeout. Verify unauthenticated API 401 and WebSocket denial, private login, logout, expiry, old-tab rejection, ledger persistence and disabled readiness. Use an isolated injected provider test environment for successful provider and concurrency tests. Never spend credits as a deployment probe. On rollback stop the old process first, retain the latest ledger, revoke invitations and verify schema compatibility before resuming. Do not start multiple revisions concurrently.

## Remaining Sarvam acceptance

Check [workspace retention](https://docs.sarvam.ai/api/platform/data-retention) in Indus → Settings → Workspace → Data policy before any private submission. The default may keep data indefinitely. Verify workspace defaults, the Model APIs override and product-specific recordings, sharing, deletion and retention. Do not assume Model APIs zero retention covers Voice Agents or Studio. Keep recordings and public recording URLs off. Confirm entitlement, applicable rates and any account restrictions privately.

| Product | Independent evidence still required |
|---|---|
| [Content Studio](https://docs.sarvam.ai/creative/api/dubbing/overview) | The owner generated all three Shubh lessons. Earlier Hindi failure remains unattributed. Obtain API and preset entitlement, rights and exact signed storage authorization from Sarvam. A dashboard playground cannot establish them. No guessed hostname. After separate one-job approval use the [local one-shot steps](PHASE_9_1.md#minimal-wall-push-up-diagnostic). Choose Wall push-up → Hindi, review consent and generate once. Verify actual exported audio. Preserve preset, cloning off and HTTPS pins. Record only time, stage, category, optional HTTP status and playability. Stop on failure. |
| [Managed Voice Agents](https://docs.sarvam.ai/voice-agents/deploy/sdks/python) | In Indus create one state with the [reviewed instructions](COMPANION_INSTRUCTIONS.md), English and Hindi, interruptions and a preset. Disable tools, memory and outbound features. Confirm SDK access, retention and exact WSS host. Approve a specific platform version and supply organization, workspace, app, version, host and matching `fitness-v1:<version>` acknowledgement via the [activation block](PHASE_9_2.md#managed-voice-agents). Enter Voice Companion, select language, consent, start once, check greeting, interruption and End. Signed URL acquisition is server-side. Managed audio can precede transcript moderation. The hands-free Coach is separate. |
| [Indus Cowork](https://docs.sarvam.ai/changelog/2026/11/30) | Progress → Weekly review for Cowork → Inspect exact export → Download summary is a manual handoff. Use fictional data first. Confirm entitlement, private visibility, MCP protocol compatibility and per-user sign-in. A separately approved authenticated HTTPS server must map an authenticated subject to a single confirmed `reviewed_week` read, expiring in 60 s. In the custom connector flow add the URL, select authentication, sign in, test and attach through Agent Builder. Verify wrong-user, expired, revoked and replayed grants fail. The existing prototype remains unmounted. There is no public connector URL. |

[All eleven product paths](SARVAM_PRODUCTS.md#eleven-product-tracker) and [prior activation instructions](PHASE_10.md) retain the original owner evidence. The eight prior successes were 105B, Token Factory, Prism, Saaras, Bulbul, Dictate, Translate and Document AI. These do not establish deployment readiness. No product was invoked for scoring.

## Verification record

All 585 previous checks were retained. 370 pytest tests, 231 Vitest tests in 17 files and 4 vision checks passed, **605 total**. Ruff lint and format, pip check, Biome including both capture scripts, npm dependency tree, TypeScript and both production builds passed. Existing warnings concerned the Starlette TestClient HTTPX integration and SDK/Pydantic deprecation. Vision verification covers offline invariants. Camera accuracy, real speech and managed provider interoperability remain unmeasured.

Offline cases included untrusted action types, constraints and history permission, confirmation, rejection, missing records, multilingual context, mode mismatch, forged origins, unknown paths, session replacement and expiry, job isolation, unauthenticated and wrong-owner sockets, concurrent reservations, restart persistence, pause, timeouts, retained charges and log redaction. Injected doubles exercised protected routes. No real reviewer credentials or upstream connections were involved.

A short dependency review found the locked Vite 8.4.6 above the fix for [GHSA-5wmx-27cc-3x7g](https://github.com/vitejs/vite/security/advisories/GHSA-5wmx-27cc-3x7g). The Starlette 1.11.2 pin covers the checked [1.11.0](https://github.com/Kludex/starlette/security/advisories/GHSA-g2cf-gvmv-xqv6), [1.11.1](https://github.com/Kludex/starlette/security/advisories/GHSA-r9ph-x68w-rx5r) and [1.11.2 fixes](https://github.com/Kludex/starlette/security/advisories/GHSA-c375-xmjr-3hg8). This was a targeted advisory review. A complete vulnerability scan, penetration test and external audit remain open.

**Clean Windows install** — An isolated copy of the Docker allowlist built with 117 freshly installed npm packages from the integrity-checked lock, install scripts off. A separate Python 3.13 target installed all 26 exact wheels. With normal site packages excluded, the hosted demo factory passed two start/stop cycles, mock planning, readiness, routing, cache and media checks. All 24 output files matched the working build, excluding the two unused original PNGs omitted from packaging. All 24 routes served successfully. Asset hashes other than the dynamically annotated index matched. Both WASM loaders, the pinned Lite model and the clean tone were available. Checked dependency metadata under Windows and projected Linux markers for 21 runtime packages.

**Linux unverified** — No Docker, Podman or installed WSL distribution available. This was a source allowlist simulation and Windows ASGI test. Actual Docker glob semantics, Linux wheel selection, UID/mounts, native libraries, proxy behavior, private TLS/WSS, cold boot, disk recovery, real resource use and graceful termination require staging.

**Browser** — Isolated Windows Headless Chrome 159 with mock loopback and physical devices denied. Exercised 1440 × 980, 820 × 1024 and 390 × 844. The sample proposal was rejected without writing, a three-session week was accepted, then the Bengali no-history request led to mini squat and wall push-up with one set of four. A manual 12-minute entry produced 1/3, 33% and an opt-in prompt for workout 02. Inspected responsive screens, overflow, keyboard focus, reduced motion, Hindi, the existing voice simulation, journal deletion, sample PDF, mock dub and training setup. No external resource requests were observed in the loop. A separate browser check confirmed same-origin fetch POST includes the origin under the referrer policy. Browser measurements use the local mock preview. The externally hosted access boundary was tested separately in-process.

### Repeat the offline checks in PowerShell

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\backend'
$env:REPSENSE_MODE = 'mock'
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe -m pip check
Set-Location ..\frontend
npm.cmd run lint
.\node_modules\.bin\biome.cmd check public/voice-capture.js public/companion-capture.js
npm.cmd test -- --maxWorkers=2
npm.cmd ls --all --offline
npm.cmd run build
Set-Location ..
node --test frontend/checks/vision/verify.mjs
```

The last command uses the owner's existing local vision verification files. They remain outside the proposed Git change set. The reviewed code archive includes the unchanged historical source checks and no evaluation recordings.

### Performance comparison

Same [Phase 10.1 methodology](PHASE_10_1.md#performance-evidence) with a fresh profile, production build, 1440 × 980, DPR 1, 1.2 s settle, 2.5 s activities, synthetic pointer/scroll and ten navigations. The final pair rebuilt the UI from the verified Phase 10.1 archive, then ran Phase 11 on the same local mock backend, in sequence. Values in milliseconds include harness overhead. Navigation p90 measures click to second frame.

| Activity | Historical 10.1 at 4× | Rebuilt 10.1 → 11 at 1× | Rebuilt 10.1 → 11 at 4× |
|---|---:|---:|---:|
| Landing idle | 200 | 70 → 65 | 380 → 328 |
| Pointer | 390 | 106 → 118 | 560 → 499 |
| Scroll | 574 | 164 → 148 | 603 → 549 |
| Idle Coach | 239 | 62 → 56 | 403 → 182 |
| Ten navigations | 1,400 | 436 → 501 | 1,325 → 1,251 |
| Navigation p90 | 58 | 27 → 36 | 48 → 42 |

In the paired 4× run, pointer style recalculation fell from 32 to 25 ms with zero layout in both. Idle pages showed zero animations and zero style or layout work. Both builds had 2.9 MiB post-GC navigation heap, no long tasks and no sampled frame interval over 33.4 ms. Native pointer and navigation costs increased in this pair. Historical idle and pointer timings were lower even for the rebuilt control. Differences do not isolate a treatment effect.

Across five Phase 11 samples including the final wording change, 4× pointer ranged from 289–518 ms, scroll 456–674 ms and idle Coach 182–449 ms. Four navigation p90s were 42–43 ms. One run overlapping installation reached 108 ms with two long tasks. Native navigation p90 ranged from 22–36 ms. The results support retaining the lightweight effects with a real laptop check before judging. They do not establish a speedup on every device. Local paired raw output is in `.tmp/101-phase11control.json` and `.tmp/101-phase11paired.json`.

Initial encoded resources rose from 916,414 to 922,842 bytes (+0.70%). Main JS gzip rose from 134.38 to 135.51 kB and CSS from 20.45 to 21.14 kB. Opening proposals loads another 4.05 kB gzip. No new continuous background effect or camera-time animation was added.

### Local handoff

Base `4cc594c`. The ignored foundation snapshot `.tmp/phase11-foundation.zip` has SHA-256 `0be880ea0d97982e38950a295202188f0cb0df48779a8e6e3056d1983e016e95`. The final source archive and detached digest are `.tmp/phase11-reviewed.zip` and `.tmp/phase11-reviewed.sha256`. These are local recovery aids only. The separate Academy pack remains unchanged. No deployment, publication, account changes, commits or pushes were performed.

### Files proposed for the owner’s next commit

Review only this delta. Keep the local archives, browser evidence, installed packages, private media and all ignored vision material outside Git.

```text
.dockerignore
Dockerfile
README.md
backend/app/companion.py
backend/app/feature_client.py
backend/app/hosted.py
backend/app/jobs.py
backend/app/ledger.py
backend/app/main.py
backend/app/planning.py
backend/app/proposal.py
backend/app/sarvam.py
backend/app/voice.py
backend/serve.py
backend/tests/test_hosted.py
backend/tests/test_proposal.py
docs/PHASE_11.md
docs/SARVAM_PRODUCTS.md
frontend/src/App.tsx
frontend/src/Shell.tsx
frontend/src/access.ts
frontend/src/api.ts
frontend/src/cinema.css
frontend/src/main.tsx
frontend/src/planner/PlanTools.tsx
frontend/src/planner/Planner.tsx
frontend/src/planner/Proposal.test.tsx
frontend/src/planner/Proposal.tsx
frontend/src/planner/Reflections.tsx
frontend/src/planner/journal.ts
frontend/src/planner/useJob.ts
frontend/src/training/Training.tsx
frontend/src/voice/agentSession.ts
frontend/src/voice/api.ts
```
