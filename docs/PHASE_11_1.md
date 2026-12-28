# Phase 11.1 · Motion and interaction acceptance

**GO for local owner acceptance.** The [Phase 11 deployment gates](PHASE_11.md) remain open. No change to provider contracts, permissions, reviewer controls, billing controls, the Docker image definition or recognition logic. The previous source archive remains intact. This phase has no new dependencies.

## Owner rehearsal

Use the existing project environments. Run this in a separate PowerShell window. The loopback ASGI factory injects mock coaching and speech. No key, microphone or camera is needed.

```powershell
Set-Location -LiteralPath 'D:\Downloads\repsense-ai\frontend'
npm.cmd run build
if ($LASTEXITCODE) { throw 'Build failed' }
Set-Location -LiteralPath '..\backend'
.\.venv\Scripts\python.exe -m uvicorn app.demo:create_demo --factory --host 127.0.0.1 --port 8090 --no-access-log --no-proxy-headers --ws none
```

1. Open [AI Coach](http://127.0.0.1:8090/#ai-coach) in a fresh private window. Verify **Mock mode** and **Mock discussion**. Consent to the sample, then choose **Start discussion → Use sample utterance**. Watch the state, rotating dial and test-tone pulse. Choose **Wrong transcription? Edit message**, edit the question and send the correction. Pause, resume and end or choose **Type instead**. The sample never listens. Try typing a follow-up.
2. Choose **Plan with Coach → Easier · বাংলা** and opt in to adjusting the next workout. Review the choices and preview the sample. Reject once to verify no change. Repeat and apply explicitly. The original [adaptive loop walkthrough](PHASE_11.md#try-the-complete-loop) also covers week replacement.
3. In **Live Training** keep the camera off. Select squat, push-up, curl and alternating side lunge. Verify pause, play and replay, including Space on the focused button. Switch the selected curl arm. Look for a stationary upper arm, fixed hand and toe contacts on floor push-ups, a complete squat return and a return to center between lunge sides. With reduced motion enabled, use **Next pose** and **Replay**. No exercise performance or owner exercise test is required.
4. In **Voice Companion** consent to **Rehearse the controls without audio**. Start the demo, check the 45-second dial, mute and unmute. End the session. Start another rehearsal and leave the tab. Confirm the session closes. The demo has no microphone, provider connection or synthesized speech.
5. In **Progress & Insights** first check zero activity. In Planner log a disposable 12-minute session against the default three-workout week. Return to Progress. Verify 1/3, 33%, 12 minutes and the next unfinished slot. Use Tab and Space on another week to inspect it. Remove just that disposable entry and confirm a return to zero. Check the phone menu and repeat with OS reduced motion on. Close the private window and stop the terminal with Ctrl+C.

## Implementation and limits

- **Coach.** A separate layered SVG lens, radial marks, elliptical filaments, scan and pulses respond to actual discussion and typed-request states. The landing orb is unchanged. Transcription and audio preparation use inward motion. Thinking scans. Listening and playback expand. Correction and pause dim. An error changes tint and preserves the existing explicit recovery controls. The last frame returns to rest. Idle has no continuous clock.
- **Amplitude.** The existing endpoint detector supplies RMS from its authorized 40 ms microphone blocks. Playback reads at most 320 samples at the existing 16 kHz decoded buffer playhead. A visible active nucleus samples at most 25 times per second. Only the scale of that element changes. No second audio graph, media permission, audio storage or new upload. The mock tone can drive playback visuals. The waveform timing is indicative, not calibrated acoustic output. No live microphone was exercised.
- **Instructional previews.** A lazy training chunk renders an original Canvas surface bounded between 640 × 400 and 960 × 600. A single 4.2 s cycle, or 8 s for a lunge pair, ends at rest. Elapsed frame time drives eased joint angles with a minimum 30 ms drawing interval and an 80 ms catch-up bound. The guide intentionally draws at roughly 30 Hz on common displays. Identical held poses skip repainting. React updates only when the labeled step changes. Squat depth is illustrative. The side-profile push-up uses a straight shoulder–hip–ankle chain and fixed hand with solved elbow position. Curl holds the upper arm fixed. The frontal lunge projects the flexed leg toward the viewer and constrains pelvis height with the extended leg. The opposite leg alternates after recentering. These are instructional projections, with no pose input, form score or recognition claim.
- **Companion.** A separate signal dial reflects authorization, connection, listening, speaking, muted and closed states. It uses a monotonic deadline, a numeric countdown and an animated marker on the remaining-time arc. The radial outline represents remaining time. The central symbol is decorative and does not measure a caller. Mock and live labeling remain separate. Hiding the tab ends sessions as before.
- **Insights.** Weekly minutes and four-week minutes interpolate from their prior displayed values to actual logged totals. Screen readers have the final values throughout. The completion arc and selectable chart reflect the recorded week, including zero. Comparisons use the previous displayed week when available. The contextual action respects the plan and current adjustment, and still requires confirmation. No synthetic history is added.
- **Rendering.** Layered gradients, narrow translucent edges and restrained highlights carry depth across the core, call panel, movement preview, proposals and progress. No new backdrop blur, global pointer updates, third-party animation package or persistent idle loop. Visibility and intersection checks suspend the long-running effects. Reduced motion and up to four reported logical processors favor static guidance. Starting camera setup removes the demonstration. Existing capture suppression remains in place.

## Verification

**616 checks passed** including the prior 605. Pytest 370, Vitest 242 in 18 files, vision invariants 4. Ruff check and format, pip check, npm dependency tree, Biome source/config and both worklets, TypeScript, Vite production build and verification of the three authorized Academy WAVs passed. Two existing backend warnings concern Starlette TestClient and SDK Pydantic deprecations. No changes to package versions or lockfiles.

The 11 new tests cover all four motion paths, left/right alternation, microphone frame energy, play/pause/replay/cleanup, static steps, Coach phase mapping, Companion deadline and counter updates. Existing injected media tests now assert the new listening and speaking visuals and removal of the guide at camera startup. The low-position test samples the midpoint of the actual hold. The initial check sampled before its start.

Headless Chrome 159 ran the compiled local preview at 1440 × 980, 820 × 1024 and 390 × 844. No horizontal overflow on the ten destinations. Confirmed the empty week, intermediate counter values on entry and deletion, 12-minute settled total, 33% gauge, normalized bar growth, selection and return to zero. Inspected both lunge directions and all four guides. Keyboard pause and replay, reduced-motion steps and guide removal during a stubbed permission wait passed. The landing label and Companion dial now have distinct CSS selectors. Mock checks included discussion, correction, pause/resume, Bengali follow-ups, Planner, import, journal, Academy playback, manual handoff and Companion controls. No external resource requests in the targeted flow. No physical devices, provider calls or owner data were used.

### Performance

The left value is the preserved Phase 11 build. The right value is the Phase 11.1 candidate before the final motion adjustments. Local Headless Chrome 159, 1440 × 980, DPR 1, fresh profiles, same mock server, 1.2 s settle, 2.5 s activities and ten navigation clicks using the [previous measurement method](PHASE_10_1.md#performance-evidence). This is one sequential pair with harness overhead, native and 4× CPU throttling. Training compares the former static panel with the active illustrated guide. Companion compares the old demo timer with the new dial. Raw runs are local in `.tmp/101-paired111base.json` and `.tmp/101-paired111new.json`.

| Scenario | Native task ms | 4× task ms | 4× frame p95 ms | 4× post-GC JS heap MiB |
|---|---:|---:|---:|---:|
| Landing idle | 71 → 68 | 268 → 215 | 6 → 6 | 2.8 → 3 |
| Pointer | 141 → 134 | 527 → 432 | 6 → 6 | 2.9 → 3 |
| Scroll | 184 → 208 | 726 → 698 | 6 → 7 | 2.9 → 3 |
| Idle Coach | 68 → 87 | 223 → 248 | 6 → 6 | 3 → 3.1 |
| Ten navigations | 490 → 512 | 2338 → 2350 | — | 3.1 → 3.2 |
| Active Companion demo | 63 → 140 | 268 → 533 | 6 → 6 | 3.1 → 3.2 |
| Training setup | 72 → 191 | 306 → 760 | 6 → 8 | 3.1 → 3.3 |

Navigation p90 from click through two animation frames was 43 → 34 ms native and 131 → 158 ms at 4×. Across the table scenarios, observed long tasks totaled 7 → 7. Sampled frame gaps above 33.4 ms totaled 3 → 1. A separate 4× mock discussion sample during the test tone measured a frame interval p95 of 11 → 23 ms and 0 → 0 long tasks. These are browser frame intervals, not a measurement of pose detection or the Canvas repaint rate. They are not a device-wide FPS guarantee.

#### Final focused retest

The full matrix above was recorded just before the last animation optimization. After observing the additional cost of moving the SVG stroke and redrawing held poses, the final build animates the timing marker via transform, changes the arc once per displayed second, skips static drawings, sizes the canvas to the panel and avoids recoloring the entire lens during playback. The final 4× pair compared the preserved Phase 11 build with the optimized Phase 11.1 build. It measured three ten-navigation sequences, the active rehearsal and guide, and a mock turn with local tone playback. See local `.tmp/101-focus111base.json` and `.tmp/101-focus111final.json`.

| Scenario | Phase 11 → final 11.1, main-thread ms | Frame interval p95 ms |
|---|---:|---:|
| Idle Coach | 258 → 296 | 6 → 6 |
| Active Companion | 271 → 343 | 6 → 6 |
| Squat setup | 292 → 664 | 7 → 8 |

The three 4× navigation p90s were [383, 81, 165] → [291, 116, 110] ms. Their median was 165 → 116 ms. The mock tone’s frame p95 was 9 → 8 ms. The animated core produced 19 distinct transform samples during the playback window. Total long tasks in the focused scenarios including the discussion were 15 → 22. All 22 final long tasks occurred during navigation. Guide-view post-GC JS heap was 3 → 3.3 MiB. GPU memory was not measured.

The first timer-marker run reached 880 ms of task time during the demo. The final CSS plays the rehearsal connection pulse once, shortens the marker transition to 180 ms and skips empty chart growth. The final test measured 343 ms. During real receive and emit states, signal rings still follow the connection state. Native scrolling cost more in the full run. Throttled pointer and scroll processing were lower in that pair. A prior pre-optimization run yielded 48 → 46 ms at 4× for navigation p90. The much wider later range on both builds makes a consistent navigation improvement or a universal 60 FPS claim unsupported. Check navigation on the judging laptop. The guide has a real rendering cost over the old still image and independently limits its draw cadence.

Initial encoded resources were 922,842 → 936,827 bytes. Gzipped initial JS was 135.51 → 137.75 kB. The Training module remains lazy with 13.07 kB JS and 0.81 kB CSS gzip. The last adjustment was CSS only. Biome, TypeScript, production build, the frontend suite and focused browser checks were repeated afterward.


### Local evidence

Ignored files in `.tmp` include `final111-{desktop,tablet,mobile}-{coach,call,empty,progress,guide0,guide1,guide2,guide3,opposite}.png`. Indices 0–3 are squat, push-up, curl and lunge. `p111-experience.webm` shows the sample conversation, Companion and a progress reveal. `p111-guides.webm` shows all four movements. Both are silent 896 × 664 VP8 captures from the local mock page. Chrome decoded 133 frames in the 13.3 s conversation and progress clip and 274 frames in the 23.5 s exercise clip. Additional final-build captures include `p111-tone.png`, `p111-call.png` and `p111-pose0.png` through `p111-pose3.png`. Recording cadence is lower than interactive rendering. These files are excluded from the source archive and Git.

### Local checkpoint and Git review

The source-only archive is `.tmp/phase111-reviewed.zip` with detached digest `.tmp/phase111-reviewed.sha256`. Verify using `Get-FileHash -Algorithm SHA256 .\.tmp\phase111-reviewed.zip` from the repository root. Keep all pre-existing archives, private audio, local evidence, evaluation material, dependencies, runtime state and generated builds outside Git. No files were staged or committed.

The working tree still includes the preceding uncommitted Phase 11 work against `4cc594c`. Review the [Phase 11 list](PHASE_11.md#files-proposed-for-the-owners-next-commit) as well. The first list is the byte-level change since the verified Phase 11 archive. The second list is the complete recommended union against Git, with overlapping files listed once.

#### Phase 11.1 changes (23 files)

```text
README.md
docs/PHASE_11_1.md
frontend/src/App.tsx
frontend/src/Signature.test.tsx
frontend/src/cinema.css
frontend/src/main.tsx
frontend/src/motion.ts
frontend/src/planner/Counter.tsx
frontend/src/planner/Planner.tsx
frontend/src/signature.css
frontend/src/training/ExercisePicker.tsx
frontend/src/training/SetupExample.tsx
frontend/src/training/Training.test.tsx
frontend/src/training/Training.tsx
frontend/src/training/guide.css
frontend/src/training/poses.ts
frontend/src/training/renderGuide.ts
frontend/src/voice/Companion.tsx
frontend/src/voice/DiscussionPanel.test.tsx
frontend/src/voice/DiscussionPanel.tsx
frontend/src/voice/IntelligenceCore.tsx
frontend/src/voice/discussion.ts
frontend/src/voice/discussionAudio.ts
```

#### Git delta (51 files)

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
docs/PHASE_11_1.md
docs/SARVAM_PRODUCTS.md
frontend/src/App.tsx
frontend/src/Shell.tsx
frontend/src/Signature.test.tsx
frontend/src/access.ts
frontend/src/api.ts
frontend/src/cinema.css
frontend/src/main.tsx
frontend/src/motion.ts
frontend/src/planner/Counter.tsx
frontend/src/planner/PlanTools.tsx
frontend/src/planner/Planner.tsx
frontend/src/planner/Proposal.test.tsx
frontend/src/planner/Proposal.tsx
frontend/src/planner/Reflections.tsx
frontend/src/planner/journal.ts
frontend/src/planner/useJob.ts
frontend/src/signature.css
frontend/src/training/ExercisePicker.tsx
frontend/src/training/SetupExample.tsx
frontend/src/training/Training.test.tsx
frontend/src/training/Training.tsx
frontend/src/training/guide.css
frontend/src/training/poses.ts
frontend/src/training/renderGuide.ts
frontend/src/voice/Companion.tsx
frontend/src/voice/DiscussionPanel.test.tsx
frontend/src/voice/DiscussionPanel.tsx
frontend/src/voice/IntelligenceCore.tsx
frontend/src/voice/agentSession.ts
frontend/src/voice/api.ts
frontend/src/voice/discussion.ts
frontend/src/voice/discussionAudio.ts
```
