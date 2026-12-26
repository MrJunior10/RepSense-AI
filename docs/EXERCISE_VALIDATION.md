# Exercise validation

Start with the [short owner check](OWNER_ACCEPTANCE.md). The [Phase 4 owner report](HACKATHON_TRACKER.md#owner-feedback-on-phase-4) includes a 3/3 squat display, fatigue during push-up setup and poor curl counting. No independent side-lunge result, controlled error tally, Phase 4.1 physical retest or live speech check is available.

## Evidence boundaries

| Level | Input and expected behavior | Status |
| --- | --- | --- |
| Algorithm | Synthetic pixel positions normalized to frame dimensions, simulated timestamps, full and partial cycles, jitter, pauses, camera shift, loss and recovery | Automated, see `frontend/src/training/squat.test.ts` and `cycle.test.ts` |
| Capture and UI | Mocked permission, track, playback, frame callback, worker fallback, failure and cleanup. Synthetic cycles drive the React controls and summary. | Automated, see camera, detector and Training tests |
| Browser runtime | Real Tasks Vision on a blank stream and repeated generated illustration. Last body sample visible with a drawn overlay. | Observed locally, no person or physical webcam |
| Owner observation | Physical webcam, visible green skeleton, changing knee angles, qualifying cycles counted after standing | Owner-reported Phase 2 experience. Ten initial uncounted attempts before calibration. No controlled accuracy result. |
| Camera and session accuracy | Independent tally of a consenting person's actual movements in the target environment | Controlled trial and Phase 4.1 retest pending |
| Coaching | Deterministic mocks in eleven reply languages, local HTTP validation and injected V2 transport | Covered offline. Live workout prompt and native speaker quality review pending |

## Fixture design

The test-only `fixtures.ts` defines a two-segment leg with equal projected segment lengths. Known bend determines hip height, knee translation and shoulder position. Scale pixels to a 960 × 540 image. Tests change dimensions to catch aspect ratio errors. A complete synthetic cycle sampled at 45, 65, 110 and 160 ms intervals counts once per case. Repeating timestamps, static or small movements, partial depth, isolated spikes, unrealistic speed, interrupted reps and paused movement contribute zero. Loss tests also check a later full cycle can count. Controlled fixtures cannot model all projection, device or human variation.

[New synthetic fixtures](../frontend/src/training/fixtures.ts) model a pivoting torso and bending elbow over a planted hand, a left forearm rotating about an elbow and a front-view lateral shift with planted feet. Complete cycles at 50, 80 and 125 ms/frame, both lunge directions, repeated sides, tracking gaps, camera translation, still-image jumps, right-only curls, stationary torso and stationary knees exercise different failure modes. The original squat fixtures and threshold tests remain in place.

[Phase 4.1 regressions](../frontend/src/training/refinement.test.ts) use generated geometry only. Seven cases first reproduced limitations of Phase 4 and passed after revision. They check a brief stable top hold, a modest push-up cycle at three cadences, a cropped hip during a curl, a shorter projected forearm and recovery timing. Additional cases cover reflected coordinates with independent arm movement, −10° and +12° camera roll, competing visible sides, sparse or delayed samples and an expired return. These are examples of reproducible failure modes. There is no trace linking them to a particular owner attempt.

[Mock UI tests](../frontend/src/training/Training.test.tsx) use jsdom, injected camera callbacks, synthetic coordinates and stubbed HTTP. They check the start gate, calibration after pause, stale callbacks, confirmation, explicit submission, voice start and completion even when synthesis fails. They do not test real camera latency or actual speech.

## Field protocol

1. Use the [manual checklist](PHASE_2_ACCEPTANCE.md) with mock mode and one consenting participant. Use a second observer or independent hand tally. Avoid video or identifying notes. Pick a target above the number of intended movements when testing failures so automatic completion does not cut the trial short.
2. Before each trial agree what counts as a complete, comfortable cycle using the [exercise-specific rules](POSE_ENGINE.md#phase-4-exercise-profiles). For side lunges tally each alternating return separately. For curls score only the selected arm. Mark deliberate partials and interrupted movements separately. Never change the reference tally to match the app. Never push for deeper movement.
3. Establish the specified camera view, then vary one condition per short trial if comfortable. Vary distance or lighting within the supported view. Include an idle interval, deliberate partials, an interruption and a pause. End the trial for pain, dizziness, unusual discomfort or tracking you cannot restore. Record a failed setup even when no exercise occurred.
4. For each movement match at most one counter increment to a completed return. Mark extra increments including duplicates, partials and idle increments as false positives. Mark complete expected movements without an increment as misses. Record tracking losses separately. Do not infer errors from final totals alone because misses and extras can cancel.
5. Compare the independent tally with the displayed summary. Reconcile detected = expected − missed + false positives. Compare active time to an independent stopwatch excluding setup, pauses, tracking loss and recalibration. Retain the build identifier and any threshold changes beside each trial.
6. Review failures by scenario, then add synthetic regressions for observed failure patterns. Repeat with fresh trials after changes. Report sample size, conditions and counts before considering any aggregate accuracy claim. Withhold an accuracy percentage until real evaluation supports it.

## Blank owner worksheet

Use one row per trial. Leave unknown values blank. Keep personal observations private. Store local working notes under the ignored `.tmp/` folder if needed.

| Trial / build | Device, browser, camera | Orientation, height, distance | Light, background, obstructions | Scenario | Expected reps | Detected reps | False positives | Missed reps | Observed / reported interruptions | Active time delta | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | | | |

No controlled trial rows have been collected. The [owner observation](PHASE_2_ACCEPTANCE.md) predates this worksheet's use. Keep attempts made before counting was active separate from active-session misses. Record time to first successful calibration, stalls and retry outcomes in Notes. Any false positive during idle, pause or known interrupted movements, or any unexplained camera persistence, requires investigation. Track practical misses without pressuring the participant to change their range.
