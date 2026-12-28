# Phase 11.2 · Desktop density and public links

**GO for owner review of the existing mock deployment.** The owner reports that Render deploys every push to main. Only the owner should commit and push after acceptance. **NO-GO for live mode.** The [private review requirements](PHASE_11.md#separate-private-reviewer-host--blocked-until-approved) still apply. No deployment or Render change was made.

## Layout

[Desktop CSS](../frontend/src/density.css) starts at 1200 CSS pixels. It uses shared spacing, title, rail and control sizes. The main controls keep a 44 px minimum at default text size. The sidebar, header, page gutters, forms, planner, library, Academy, journal and privacy panels use less space. The landing photograph and headline retain their scale. The illustration can shrink with screen height while the camera canvas keeps its original geometry. Coach puts planning beside the heading and gives message history more room. No change to animation, audio, sensing, model assets or navigation code.

At 1366 × 768, the following measurements are in displayed pixels, rounded. The middle column converts native Chrome CSS measurements at 80% back to displayed pixels. Smaller top offsets place content higher.

| Measurement | 11.1 at 100% | 11.1 at 80% | 11.2 at 100% |
|---|---:|---:|---:|
| Sidebar width | 242 | 194 | 208 |
| Header height | 70 | 56 | 58 |
| Overview hero height | 666 | 544 | 570 |
| Planner grid top | 222 | 187 | 178 |
| Training stage top | 353 | 291 | 273 |
| Coach discussion bottom | 914 | 740 | 642 |
| Activity columns bottom | 846 | 686 | 679 |

The revised laptop view shows the weekly summary, next workout, reflections and the beginning of movement selection. The guide controls, camera action, discussion start and chart labels now fit within their respective first screens. Longer conversations and forms still scroll.

## Public links

The [hosted gate](../backend/app/hosted.py) used to reject every nonempty query before routing. Only public mock GET requests for `/` and `/index.html` can now carry tags. Hash destinations stay in the browser. Each of `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term` and `utm_id` may appear once with a literal lowercase name. Maximum 512 raw bytes overall and 96 decoded ASCII characters per nonblank value. Labels allow letters, digits, spaces, dots, underscores, hyphens and tildes. A plus represents a space. Valid percent escapes decode once to the same alphabet.

The gate discards the query before constructing the application request. No redirect, reflection, analytics or storage. The address bar and browser history can retain the original URL. Continue to exclude queries from proxy logs. Unknown, repeated, malformed, oversized and encoded control or delimiter inputs fail closed. Host, raw path, Origin and fetch rules still apply. Reviewer navigation, authentication, assets, probes, APIs and sockets keep their query ban.

## Evidence

- **641 checks passed** on Windows. Pytest 395 including 25 additional [hosted cases](../backend/tests/test_hosted.py), Vitest 242 in 18 files, vision scoring invariants 4. Existing session, ownership, concurrency, debit and redaction tests passed. Ruff lint and format, pip check, npm dependency listing, Biome including both worklets, TypeScript, production build and verification of the three authorized Shubh WAVs passed. No dependencies or lockfiles changed.
- Two local runs of `serve.py` with the compiled UI and a loopback-only Uvicorn socket verified the configured bind, identical clean and tagged demo documents, asset loads, mock health, 204 probes, the 32,044-byte sample and negative cases. Existing deprecation warnings concern Starlette TestClient, SDK Pydantic fields and the Uvicorn WebSocket implementation.
- Headless Chrome 159, isolated profiles and injected mocks. The landing page and ten destinations passed document width checks at 1366 × 768, 1440 × 900, 1440 × 980, 1920 × 1080, 768 × 1024, 820 × 1024, 1024 × 768, 360 × 800, 390 × 844, 430 × 932, 844 × 390 and 320 × 640. At 1440 × 900, verified native 125%, 150% and 200% zoom with effective viewports of 1152 × 720, 960 × 600 and 720 × 450. No horizontal document overflow or external HTTP resources observed. The original mobile help button extends into its gutter and the Academy decorative rings bleed into the card edge. Inspected controls and text remained reachable.
- Exercised all ten navigation buttons at desktop, tablet and phone widths. Checked the drawer, collapsed rail, Bengali follow-ups and latest-message scroll position, sample discussion correction, pause/resume, tone playback, Companion rehearsal, import, Academy playback, planning, journal, chart selection and deletion. A disposable 12-minute entry moved the goal to 33% and back to zero on removal. Checked all four guides, both lunge directions, keyboard pause, replay, reduced-motion steps and removal of the guide during a stubbed camera permission wait.
- The local screenshot viewer is `.tmp/phase112-comparison.html`. It includes desktop comparisons, tablet and phone views and representative enlarged views. Full active-state examples include `.tmp/p112-flow-wide-coach.png`, `.tmp/p112-motion-desktop-progress.png` and `.tmp/p112-motion-desktop-guide3.png`. Evidence stays outside Git. Screenshots were visually sampled. These tests measure browser behavior only.

## Performance

The original and revised local production builds used the same Phase 11.1 harness at 1440 × 980, with a 1.2 s settle, 2.5 s samples and ten navigation clicks. Initial encoded resources increased from 936,827 to 941,861 bytes. Main JS remained 137.75 kB gzip and lazy Training JS 13.07 kB gzip. No new animation loop or external request.

| Metric in ms, original → revised | Native CPU | 4× slowdown |
|---|---:|---:|
| Scroll frame interval p95, first pair | 6 → 6 | 7 → 10 |
| Scroll frame interval p95, median of three repeats | 6 → 6 | 6 → 6 |
| Navigation p90, median of three repeats | 19 → 22 | 117 → 117 |
| Navigation main-thread time, median of three repeats | 484 → 492 | 2,205 → 2,447 |
| Companion frame interval p95, first pair | 6 → 6 | 6 → 6 |
| Squat preview frame interval p95, first pair | 7 → 6 | 8 → 7 |

First-pair throttled scroll task time rose from 851 to 1,298 ms. With the build order reversed, the repeat medians were 757 to 483 ms throttled and 133 to 173 ms native. No repeated scroll sample had a long task. Throttled navigation had 16 to 25 long tasks across the three repeats, with zero at native speed. One long task during the first native Companion sample did not recur. Check page switching on the judging laptop before releasing. The small sequential samples include browser overhead and do not establish a general speedup or device frame rate. Raw files are `.tmp/101-p112-{before,after,base,new}.json`.

## Owner acceptance

Run from PowerShell using the installed project environments. Run each check to completion and stop on failure.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run lint
.\node_modules\.bin\biome.cmd check public/voice-capture.js public/companion-capture.js
npm.cmd ls --depth=0 --offline
npm.cmd test
node --test checks/vision/verify.mjs
npm.cmd run build
Set-Location -LiteralPath '..\backend'
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe package_academy.py verify
```

From the same backend directory verify the hosted factory against the production build. This uses an in-process HTTPS test origin and never contacts a provider.

```powershell
@'
import os
from fastapi.testclient import TestClient
from app.hosted import create_service
os.environ.update(REPSENSE_ACCESS="demo", REPSENSE_MODE="mock", REPSENSE_HOST="stage.invalid")
with TestClient(create_service(), base_url="https://stage.invalid") as c:
    clean = c.get("/")
    tagged = c.get("/?utm_source=chatgpt.com")
    assert clean.status_code == tagged.status_code == 200
    assert clean.content == tagged.content and b'content="demo"' in clean.content
    assert c.get("/api/health").json()["mode"] == "mock"
    assert c.get("/healthz").status_code == c.get("/readyz").status_code == 204
    assert c.get("/api/health?utm_source=chatgpt.com").status_code == 400
    assert c.get("/?utm_source=%0A").status_code == 400
    print("Hosted mock checks passed")
'@ | .\.venv\Scripts\python.exe -B -
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

Open the [local preview](http://127.0.0.1:8090/#overview) in a fresh private window. Repeat the [mock rehearsal](PHASE_11_1.md#owner-rehearsal) at 100%, check 125%, 150% and 200% with keyboard navigation, then stop with Ctrl+C. The preview exercises the UI. The preceding hosted check exercises the URL policy. The ignored vision fixtures and private audio verification require the existing owner checkout.

## Checkpoint and review scope

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai'
$actual = (Get-FileHash -Algorithm SHA256 -LiteralPath '.tmp\phase112-reviewed.zip').Hash
$expected = ((Get-Content -LiteralPath '.tmp\phase112-reviewed.sha256' -Raw).Trim() -split '\s+')[0]
if ($actual -ne $expected) { throw 'Checkpoint mismatch' }
$actual
git status --short
git diff --check
```

Review only these seven files against `87c0c38`. The two new files require direct inspection because plain Git diff omits untracked files.

```text
README.md
backend/app/hosted.py
backend/tests/test_hosted.py
docs/PHASE_11.md
docs/PHASE_11_2.md
frontend/src/density.css
frontend/src/main.tsx
```

The credential-free Linux deployment is owner-reported. This local review did not rebuild Linux, inspect the public service, exercise real devices or verify any live Sarvam integration. After an owner-authorized release, verify the clean and tagged public roots, exact-host probes and mock indicator before sharing. If they fail, stop rollout and restore the last accepted mock revision.
