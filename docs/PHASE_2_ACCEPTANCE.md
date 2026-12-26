# Phase 2 acceptance · Windows

**Historical squat evidence.** See the [Phase 4 owner feedback](HACKATHON_TRACKER.md#owner-feedback-on-phase-4) and start with the [short Phase 4.1 check](OWNER_ACCEPTANCE.md). The automated suites, local browser checks and build do not establish real-world counting reliability. Use the [Windows setup](../README.md) and the [evaluation worksheet](EXERCISE_VALIDATION.md). Start a fresh mock backend and frontend. Confirm the header says **Mock mode**. No key is needed. Do not run the paid smoke tool.

## Owner observations before refinement

The owner independently saw working video, a green skeleton, changing knee angles and counts on complete squats returning to standing. Ten attempts before successful calibration went uncounted. The owner felt a squat was necessary for calibration. Moving farther back to fit the entire body helped. An initial tracking error cleared after leaving and returning. The browser also reported blocking an SDK logging request. No hardware, controlled tally, failure trace or accuracy percentage was supplied.

Inspection confirmed that an upright hold is required. There is no squat-to-calibrate transition. The old display called the waiting state Calibrating even with no valid standing anchor. It also did not clearly separate ready from counting. Framing is a plausible contributor. The original error grouped inference and application failures under one graphics message, so the actual cause of that attempt cannot be reconstructed.

## Short Phase 2.1 retest

1. In mock mode, start the camera and press **Start workout** before stepping back. Check that **Counting off** appears. Move far enough back to see both feet and shoulders. Turn sideways.
2. Stand comfortably upright for about 1.3 seconds. Check that the bar fills only while stable. Wait for **Counting reps**. In another attempt, calibrate before pressing Start workout and check that Ready alone does not start counting.
3. Compare a few comfortable full cycles with an independent tally. Wait for the return to standing. Check a partial cycle and a tracking interruption separately. Do not force depth. Stop for pain, dizziness or unusual discomfort.
4. Pause and resume, repeat the hold and end. Check the camera indicator, summary and optional mock reply. If an inference failure occurs, note the displayed stage and delegate only. Try the offered CPU start after the camera shuts down. Never share raw logs or video.
5. Check the browser network panel. Blocked metrics can appear. Any successful external telemetry or upload during tracking needs investigation. Do not disable the policy.

## Owner webcam check

Use a comfortable, clear space and one person in frame. Stop exercising if you experience pain, dizziness or unusual discomfort. Do not force depth or movement speed to satisfy the counter.

1. Open [RepSense AI](http://127.0.0.1:5173/). Check that the camera indicator stays off. Confirm the text coach can give a sample reply without permission.
2. Choose **Start workout** or **Live Training**. Expect **Camera off**, a labeled illustration, the privacy notice and bodyweight squat. Pick a target higher than the short test set.
3. Press **Start camera**. Allow video only. Verify a real mirrored preview replaces the illustration and permission is never requested for audio. Wait for the local model to load.
4. Place the camera near hip height. Stand side-on in good light with shoulders through shoes visible. Check that the overlay follows the correct joints when moving gently and after resizing the window. Press **Start workout** before stepping back if necessary. Hold still for about 1.3 seconds until active. Confirm the timer starts only after calibration.
5. Perform a small number of comfortable, controlled bodyweight squats. Return to your starting stance each time. Have an observer tally separately.
6. Compare each count to the independent tally. A complete qualifying cycle should count once after standing. Record misses or duplicates. Check knee and hip estimates only appear with reliable joints.
7. Stand still for ten seconds. Confirm no extra count. Check small posture changes also leave the count unchanged.
8. If comfortable, make a small partial bend and return. Record any unexpected increment. The recognition threshold is a heuristic.
9. Step out of frame. Confirm tracking loss, blank angle readings and a reposition cue. Return to a steady standing hold before continuing.
10. With a helper if available, briefly obscure the camera during a movement without moving the device or obstructing the participant. Return to standing comfortably. The incomplete interrupted movement must not count. Confirm a subsequent complete cycle can count.
11. Select **Pause**. Check the timer and counter freeze. The camera preview remains on. Resume and hold still for calibration. Confirm no paused movement is credited.
12. Select **End** before hitting the target. The preview should disappear and the camera indicator should switch off. In a separate brief run, check automatic completion with a target of one if comfortable.
13. Inspect actual reps versus target, active duration excluding pauses, interruptions and means for qualifying reps. With zero reps, expect no movement averages. No coaching request should have happened.
14. Choose a reply language and click **Get session coaching** in mock mode. Expect a local count-based sample. Confirm in browser Network that the single coaching POST includes just the aggregate workout, language and mode. No media, landmarks or free text. Check rates and sizes without copying sensitive request data.
15. Check the camera light and browser capture indicator are off and the pose worker exits. Restart should leave the camera off. Try **Stop camera**, **Reset**, changing tabs and navigating to AI Coach in separate runs. Confirm capture stops, CPU activity settles and returning never restarts the camera automatically.

## Recovery and privacy checks

- Deny a camera request and verify the recovery message. Allow it in site settings and select **Retry camera**. If a separate camera is available, test busy and disconnect cases. If not, mark those manual scenarios untested.
- Cancel while waiting for permission or model load. A late grant must release its tracks. Reopen and ensure a single preview with no duplicate counts.
- Hiding the page while active should end capture and retain the visible summary on return. Navigating out of training clears the session. Reset explicitly discards the current set.
- During capture, inspect browser Network for same-origin model and runtime loads and local development traffic only. Watch for successful third-party metrics, frame requests or repeated coaching calls. Any such traffic blocks acceptance. Keep personal captures and network traces out of Git.
- Check keyboard navigation and a narrow viewport. Current desktop testing used the Windows ChatGPT in-app browser and an emulated phone width. A physical phone, camera permission experience and non-worker fallback on real hardware remain unverified. Do not expose Vite to the LAN for a phone test.

## Local evidence

| Check | Result |
| --- | --- |
| Phase 1 before changes | 81 backend, 11 frontend, lint, format and build passed |
| Phase 2 regression | 112 backend and 51 frontend tests passed. Includes simulated HTTP, mocked lifecycle, synthetic movement and React UI tests. |
| Phase 2.1 regression | 112 backend and 61 frontend tests passed, including the standing hold, cropped legs, interrupted calibration, partial-cycle feedback, resizing, GPU failure, explicit CPU retry, worker shutdown, CSP and summary allowlisting. |
| General coaching | Desktop home and camera-off setup inspected. Target changed 10 to 9. Narrow 390 × 844 layout and Bengali sample response observed. |
| Session coaching | Temporary, labeled development harness supplied four synthetic cycles to the real session and summary code. FastAPI mock returned a Hindi 4/4 response only after submission. Harness removed after the check. |
| Local model | Windows in-app browser, GPU worker delegate. One 960 × 540 canvas run initialized in 255 ms. Ten blank frames took 748 ms including waits. Twenty repeated illustration frames yielded 20 poses, last sample visible. Mean detector latency 19.6 ms and effective diagnostic rate 25.3 frames/s including waits. Hardware and physical GPU unspecified. |
| Webcam and billing | Codex did not use a webcam, run a paid request or check account balance. The owner used a physical webcam separately. Prior owner-confirmed Hindi and Bengali live results were for Phase 1 text. |

A second check with the final connection policy loaded the GPU worker in 469 ms, ran ten blank frames in 964 ms and returned 20 poses on 20 repeated illustration frames, with 22.3 ms mean detector latency and 24.4 frames/s including waits. Both page and worker responses carried camera, microphone and connection restrictions.

The development [runtime check](POSE_ENGINE.md) bypasses the adaptive live scheduler. Its timings are specific to the run and cannot predict sustained workout performance. Keep Phase 2 under evaluation until the owner records the manual results.
