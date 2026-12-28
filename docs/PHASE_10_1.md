# Phase 10.1 · Local acceptance

**GO for owner acceptance and secure hosting engineering. NO-GO for public or paid access.** The mock build is ready for a laptop check. The prior [hosting gates](PHASE_10.md#hosting-decision) still apply, including authenticated identity, per-user cost limits, origin and CSRF protection, private media controls and a clean HTTPS staging review. No changes to Sarvam contracts, model selection, permissions, CSP, credential handling or vision algorithms. Preserve the eight prior owner verifications. Dubbing, managed Voice Agents and external Cowork remain unverified. The mock companion is a rehearsal and the weekly handoff is manual.

## Owner check

Use the installed project environments in PowerShell. This single-origin preview selects mock providers. It needs neither a key nor a media device.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
Set-Location -LiteralPath '..\backend'
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

1. Open [the local page](http://127.0.0.1:8090/) in a fresh private window. Confirm **Mock mode**. Move across the hero, change the sample language and scroll through all three previews. Check for lag on your normal laptop power setting.
2. Choose **Get started**. Switch quickly between Planner, Library, Coach, Progress and Overview. Repeat with the OS reduced-motion preference on and with the narrow menu. Tab through selections and check visible focus.
3. Expand the planner movement guide, select a workout and use a disposable manual log in this private window. Compare the Overview arc with Progress. Select another week and verify the minutes and session count. Try **Biceps** in Library, verify the catalog selection, reset it and open Academy. Check English narration or the labeled clean-install tone. Leave Live Training at the setup guide with camera off.
4. In AI Coach consent to the mock discussion, start, use a sample, correct it, pause, resume and choose **Type instead**. Confirm the orb and controls track the state. Check a typed follow-up. Try Voice Companion demo controls separately. Inspect journal deletion and Settings. Do not enable live services. Close the private window and stop the terminal with Ctrl+C.

## Design and implementation

Both private FELVRA clips were reviewed locally via nine frames apiece before edits. Verdan and Pinea anchor information to a photographic scene and use compact selection panels, circular dials and rounded columns. Fast pans and zooms looked like presentation edits. RepSense uses its own athletic photography, typography, line figures, immediate navigation and short reveals. No reference media is included.

Overview brings the actual week, next workout and reflection together on the training floor. Planner adds an expandable guide and progress. A keyboard-operable figure legend filters existing muscle metadata. Academy pairs selection, playback, language and job feedback with a matching movement drawing. The Coach uses state-driven light and an SVG coil. The managed companion has a distinct connection emblem. The journal shows date, storage scope and draft length. Progress reports active weeks, logged time and a selectable four-week chart. Settings groups processing by consent and location.

## Performance evidence

The worst measured path was pointer movement. The old hero rewrote inherited custom properties for a gradient across its subtree. Style recalculation dominated at 4×. Idle pages also ran ambient and SVG effects and showed recurring layout work. The results measure the combined changes. No individual GPU, blur or React cost was isolated. Modal backdrop effects are limited to open dialogs.

One passive handler now coalesces movement into an animation frame at most every 32 ms and translates one fixed-size highlight. Coarse pointers, reduced motion and devices reporting up to four logical processors skip it. No React update or layout read is needed. The idle orb is still. Only visible active states animate. Listeners, pending frames and observers have cleanup. Capture suppresses training transitions. Live Training loads on demand. Both local photos have WebP versions. Original PNGs stay available, outside the page request path.

A single paired Windows Headless Chrome 159 production run used 1440 × 980 at DPR 1 and a fresh isolated mock profile. With the respective build in place, run `node .tmp/profile101.mjs repeat` from the root using the local harness and a distinct output name. See `.tmp/101-baseline.json` and `.tmp/101-final.json`. The harness waits 1.2 s per view, collects garbage, then measures 2.5 s per activity including harness overhead. It dispatches one synthetic pointer event per animation frame, scrolls to about 1,200 px and back and samples idle Coach. Navigation repeats Planner → Library → Coach → Progress → Overview twice with two animation frames and 160 ms between clicks. CDP CPU throttling changes from native to 4×. Values are milliseconds from Phase 10 → final 10.1.

| Activity | Main thread 1× | Main thread 4× | Frame interval p95 1× | Frame interval p95 4× |
|---|---:|---:|---:|---:|
| Landing idle | 489 → 90 | 1,569 → 200 | 6 → 6 | 6 → 7 |
| Pointer | 1,516 → 181 | 2,500 → 390 | 6 → 6 | 32 → 7 |
| Scroll | 551 → 265 | 1,998 → 574 | 6 → 6 | 9 → 6 |
| Coach idle | 474 → 55 | 1,526 → 239 | 6 → 7 | 7 → 8 |
| Ten navigations | 587 → 594 | 2,106 → 1,400 | — | — |

- Throttled pointer style time fell from 1,529 to 39 ms, layout from 101 to 0 ms and script from 128 to 50 ms. Frame intervals over 33.4 ms fell from five to zero there. Throttled Coach had one such interval in the final run versus zero before. The other sampled loops had none. Animation callbacks cannot establish displayed FPS or GPU drops.
- Click to second animation frame median / p90 went from 16 / 38 to 16 / 29 ms native and 59 / 88 to 34 / 58 ms throttled. Three long tasks during throttled navigation fell to zero. Native navigation task time was slightly higher. These small samples are latency proxies. An earlier optimized pass measured 427 ms for throttled pointer work and 48 ms for navigation p90.
- Idle animations went from four to zero on landing and two to zero on Coach. Element counts went from 201 to 185 and 410 to 383. No child-list mutations occurred in the steady loops on either build. These measurements cannot rule out React renders. Post-GC JavaScript heap after throttled navigation went from 2.8 to 2.9 MiB with 200 listeners on both. On 60 more cycles through Overview, Library, Coach and Welcome, settled landing listeners held at 165 with zero animations. Nodes held at 272 from cycle 20. Post-GC heap edged up from 2.65 MiB at cycle 10 to 2.83 at 60. No accumulating listeners or animations were detected. This short run cannot exclude a slow memory leak. A 4× hover check observed the transform at 16 logical processors and no transform with two emulated.
- Initial encoded resource bodies fell from 4,400,964 to 916,414 bytes. The two photos total 347,952 bytes versus 3,823,980. Main JS gzip fell from 141.09 to 134.38 kB. Deferred training JS adds 10.29 kB on demand. CSS gzip grew from 17.42 to 20.45 kB. Local fonts and vision assets are unchanged. The full build occupies 38.7 MiB including both original images and local vision runtimes.

## Checks and boundaries

352 pytest + 229 Vitest + 4 existing vision checks passed. Ruff check and format, Biome, TypeScript, Vite build, pip check and offline npm dependency tree passed. Existing warnings cover Starlette TestClient and SDK Pydantic deprecations. An unchanged private vision script has an informational template-literal suggestion.

The isolated Chrome run denied devices and external resolution. Landing and ten routes were inspected at 1440 × 980, 820 × 1024 and 390 × 844. No horizontal overflow or external resource loads were observed. Keyboard focus, hover, Hindi sample, reduced motion, mobile navigation, a two-turn Bengali thread, discussion correction, simulated quota stop, journal persistence/deletion, mock import, review, adaptation, lesson playback, preview tone fallback and companion controls were exercised. This does not establish screen reader compatibility, device performance, camera accuracy or live acceptance.

## Evidence and proposed commit

Open `.tmp/phase101-review.html` locally for all 48 screenshots. Compare `phase10-after-desktop-*.png` with `phase101-after-desktop-*.png`. Tablet and mobile use the same naming scheme. `phase101-flow-*.png` uses an isolated test profile with mock data, including one disposable ten-minute workout. The verified source archive is `.tmp/phase101-reviewed.zip` with a sibling digest. It preserves the historical private vision sources separately from the Git proposal. Audio remains in the existing private package.

Review these exact pending files together against `e67037a`, including the uncommitted Phase 10 work. Keep checkpoints, evidence, videos, narration, environments, build outputs and private vision files out of Git. Nothing was staged or committed.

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
docs/PHASE_10_1.md
docs/SARVAM_PRODUCTS.md
docs/VOICE.md
frontend/index.html
frontend/public/sprint.webp
frontend/public/squat.webp
frontend/src/ActivityArt.tsx
frontend/src/App.test.tsx
frontend/src/App.tsx
frontend/src/CoachOrb.tsx
frontend/src/Landing.tsx
frontend/src/Shell.tsx
frontend/src/api.ts
frontend/src/cinema.css
frontend/src/main.tsx
frontend/src/planner/Academy.tsx
frontend/src/planner/Features.test.tsx
frontend/src/planner/FocusMap.tsx
frontend/src/planner/PlanTools.tsx
frontend/src/planner/Planner.tsx
frontend/src/planner/Reflections.tsx
frontend/src/premium.css
frontend/src/styles.css
frontend/src/training/ExercisePicker.tsx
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
