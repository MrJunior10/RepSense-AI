# Local pose engine

## Operating envelope

Use one person, good light and a fixed, level camera. Follow the [selected exercise guide](../README.md) for orientation and required joints. Allow room for movement. The detector tracks a single pose and cannot establish identity or separate users. Setup examples illustrate framing. The squat example shows a lowered position, while squat calibration always starts standing.

## Runtime and distribution

- The [Google web guide](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/web_js) describes the Tasks Vision API. The project pins [@mediapipe/tasks-vision 1.5.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) and its lockfile integrity. Install with `npm.cmd ci`. Do not mix WASM and JS versions.
- Google's [Pose Landmarker Lite FP16 bundle, version 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) is stored unchanged in `frontend/public/models/pose_lite_v1.task`, 5,777,746 bytes. Lite reduces the compute requirement for a first device trial. The [model card](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) lists Apache-2.0. The project includes the [license](../frontend/public/models/LICENSE.txt). Preserve attribution and applicable notices, include the license when redistributing, and mark modified files if changed. See [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0).
- Vite checks the model digest and copies both regular and module WASM loaders, binaries, LICENSE and NOTICE from the installed SDK into ignored `public/mediapipe/`. Vite includes these in `dist`. The development middleware serves the module loader as untransformed JavaScript. The browser resolves the model and runtime under the same origin, without a CDN.
- Inspect network activity and review the SDK notice, consent obligations, third-party licenses, model rights, Sarvam terms, fonts, icons and generated artwork before distribution or commercial claims. Do not assume a generic static server provides the Vite security headers.

Verify from the project root with PowerShell.

```powershell
Get-FileHash -Algorithm SHA256 .\frontend\public\models\pose_lite_v1.task
```

Expected SHA-256 is `59929E1D1EE95287735DDD833B19CF4AC46D29BC7AFDDBBF6753C459690D574A`. If missing, restore the reviewed file or obtain the exact linked version from Google and compare the digest before use.

## SDK usage logging

The owner reported a blocked request to `odml.pa.googleapis.com`. The installed Tasks Vision 1.5.0 NOTICE distinguishes on-device model inputs from SDK performance and usage metrics. The bundle contains a logging transport. The installed public types (PoseLandmarkerOptions, VisionTaskOptions, TaskRunnerOptions and BaseOptions) and [Google's PoseLandmarker options](https://ai.google.dev/edge/api/mediapipe/js/tasks-vision.poselandmarkeroptions) expose no supported opt-out. An [upstream request](https://github.com/google-ai-edge/mediapipe/issues/6407) discusses the missing control. A proposed option is insufficient evidence of a working flag in the pinned SDK.

Keep the **existing** CSP on the document and worker. `connect-src 'self' ws://127.0.0.1:*` blocks external HTTPS metrics. `worker-src 'self'` restricts workers. Phase 3 allows camera and microphone for self only and forbids geolocation. Camera requests still have audio disabled. The blocked request may appear in developer tools. Do not allowlist Google, intercept SDK internals or hide browser warnings. A blocked attempt does not establish a video upload or the cause of an inference failure.

Source review and offline tests cover application data flow, policy configuration and request serialization. The project has no recording, storage or tracking implementation. On a new deployment the policy would need independent network inspection including the worker. No claim is made about every browser or what a different SDK version could transmit. Recheck the [installed privacy notice](http://127.0.0.1:5173/mediapipe/NOTICE.txt) on upgrades.

## Frame lifecycle

1. Only **Start camera** or an explicit retry asks for `getUserMedia` with audio disabled and a preferred 960 × 540 user-facing video at 30 fps. Camera access can be canceled during permission, playback or model startup. A late permission grant is immediately released.
2. Initialize a module worker where Worker, OffscreenCanvas and ImageBitmap are available. Try GPU then CPU at initialization. If worker setup fails, use the main thread with the same delegate preference. CPU inference may still require browser graphics support. Synchronous main-thread inference can reduce UI responsiveness. Delegate selection never calls Sarvam.
3. Use `requestVideoFrameCallback` when available and an animation-frame fallback. Require increasing media time and pass monotonic performance timestamps in VIDEO mode. Schedule only after one inference finishes. The next minimum interval is 1.35 times measured latency clamped to 50–200 ms. Slow frames are skipped. UI snapshots update at most ten times per second while running, separate from drawing.
4. Worker input is one transferred bitmap. Both sides close bitmap handles. Retain x, y, visibility and optional presence for body indices 11–32 only. Face landmarks, depth, masks and original video do not enter session state. No frames or point sequences are persisted. The on-screen canvas draws only reliable connected joints. It shares source dimensions, centered contain sizing and horizontal mirror with the video, including letterboxing.
5. Pause keeps the local preview while freezing counting, the timer and new inference. Resume clears the movement state. A mute, frame gap over 450 ms, excessive latency or lost required points discards the current cycle. A watchdog stops stalled delivery after about five seconds. A worker frame has a three-second timeout. Playback and initialization have a combined 45-second guard after permission.
6. End, automatic target completion, reset, stop, disconnection, failure, hiding the page and navigation stop capture. Cancel callbacks and timers, abort listeners, stop all tracks, detach the stream, clear the overlay and close the model. Worker shutdown is bounded by a 300 ms termination fallback. A library initialization already running on the main thread can finish asynchronously and is then closed.

Phase 2.1 also requires both video dimensions and usable playback before inference. A resized or unready frame returning asynchronously is discarded. Closing a worker waits for its close acknowledgement or the fallback deadline, ignoring late frame messages. User-facing errors distinguish preview, initialization, inference and overlay/analysis failures without displaying raw exceptions. If a GPU delegate fails during inference, the next user-initiated camera start uses CPU only until leaving training. The failure closes the current session. No camera or network retry is automatic.

## Phase 4 exercise profiles

The [exercise registry](../frontend/src/training/exercises.ts) maps the selection to the existing squat analyzer or an exercise-specific [cycle configuration](../frontend/src/training/cycle.ts). All use the same aspect-correct pixels and visibility/presence filter. These are detection settings for synthetic evaluation, never targets to force.

- **Floor push-up on toes** — frame shoulder, elbow, wrist, hip, knee and ankle on one side. Prefer a start-ready side, score all six landmarks, then lock that side. Use a low camera. The projected wrist–ankle line provides a local reference for shoulder and hip elevation even with modest camera roll. Require a roughly horizontal, extended body with stable hand and ankle, elbow at least 148° and projected shoulder height at least 76% of arm length at setup. Entry needs 19° change with lowering. At peak require 42° change, elbow at most 130°, and shoulder and hip drops at least 9.5% and 4.5% of calibrated arm length. Require reversal and a held return within 16° and 7.5% of the shoulder reference. No supported knee, incline or wall variation. Two-dimensional poses cannot reliably classify all variants.
- **Single-arm bicep curl** — choose the anatomical left or right side before capture. The preview is mirrored after inference. Landmark indices 11/13/15 are left and 12/14/16 are right. Only the selected shoulder, elbow and wrist are required. Use a side view, arm down, initial elbow at least 145°. Normalize vertical wrist travel by projected forearm length. Require 22° flexion change with wrist rise, then 55° change with elbow at most 112° and normalized rise of 0.50. Reverse and return within 16° and 0.18 normalized travel. Excessive upper arm drift or scale change interrupts tracking. No weight is needed. Bilateral and alternating sets are unsupported.
- **Alternating side lunge** — fixed wide stance, front view at hip height, both hips, knees and ankles visible and ordered. Hold center with both projected knees at least 153°. The signal is the absolute horizontal offset of the hip midpoint from the ankle midpoint, relative to ankle spacing. Require an increase of 7 percentage points with lowering, then 15 points with hip drop of at least 8.5% of stance width, outward near-knee movement, shorter projected near leg and a relatively extended opposite leg. Return within 5 points and hold center. Direction follows the mirrored preview. Count one return, then require the other side, including after pause or loss. The first side is free. Reject repeated sides, crossing without a return, foot shifts and ambiguous landmark order. No stepping, forward or reverse variants.

Phase 4.1 checks visibility before starting. The three non-squat profiles use at least four valid samples and average the smoothed starting position and level across an uninterrupted hold. Initial/recovery minima in milliseconds are 360/300 for push-ups, 600/400 for curls and 900/600 for lunges. They use 65 ms exponential smoothing, 85 ms dwell checks and a minimum cycle duration of 650 ms. Timed entry, peak, reversal and return gates suppress duplicates. A gap over 450 ms, missing required joints, large changes of the anchors or a full-stroke jump in one capture discard the cycle. Resume requires a new starting hold. An unfinished non-squat cycle expires after 15 seconds to prevent stale returns. Side labels, perspective, rapid movements and body proportions still need physical evaluation. See [validation](EXERCISE_VALIDATION.md).

## Squat measurement and state

For each side, use shoulder, hip, knee and ankle. Require finite normalized coordinates inside 1–99% of the image, visibility ≥0.6 and presence ≥0.6 where provided. Filter implausible leg proportions and apparent front views by projected shoulder and hip separation when the opposite side is visible. Prefer the valid side with greatest summed visibility and lock it for the hold and rep. This is a quality gate, never a confidence percentage for exercise correctness.

Multiply normalized x by frame width and y by height. At joint B, compute the angle between A−B and C−B using the arccosine of the normalized dot product clamped to [−1, 1]. Reject degenerate vectors. Knee uses hip–knee–ankle and hip uses shoulder–hip–knee. Hip height is ankle y minus hip y divided by projected thigh plus shin length. Smooth angles and height with time-based exponential smoothing, 65 ms time constant. Reset on a large foot translation or apparent scale change.

| State or transition | Current heuristic in `squat.ts` |
| --- | --- |
| Not ready → Calibrating | Need a reliable side with a stable upright stance. Initial knee ≥154°, hip ≥145°, relative height ≥0.85. |
| Standing | Hold for 1,300 ms. After loss of a calibrated side, require a new stable 600 ms hold. Starting an armed set requires a fresh standing sample. |
| Descending | Knee bend from standing ≥18° and relative drop >0.018 for 85 ms. Return early cancels a partial. |
| Bottom | Bend ≥52°, drop ≥0.115 and hip flexion >15° from reference for 85 ms. |
| Ascending | After 85 ms at bottom, regain ≥12° from peak bend and >0.035 of relative height from the lowest position. A second dip can return to Bottom. |
| Rep completed | Hold within 11° knee bend, 0.055 relative drop and 20° hip flexion of standing for 85 ms. Require ≥650 ms since descent. Emit once. |
| Tracking lost or Paused | Discard any pending cycle. Do not complete it on reacquisition. Pause requires a full new standing calibration on resume. |

The original Calibrating state also covers waiting for a suitable stance. The Phase 2.1 display uses a live standing anchor to tell those cases apart. Missing legs, incomplete framing, a small body projection, side angle and unstable position have separate cues. The bar measures elapsed stable hold time. **Counting off** remains visible when the session is unstarted, paused or recovering. An early return from a recognized descent or a rejected short ascent can trigger an incomplete-cycle cue. Movements too small to enter descent cannot reliably be distinguished from ordinary posture changes.

These are adjustable detection heuristics. They do not prescribe a depth, assess safety or validate technique. Perspective, clothes, lighting, body proportions, mobility, device speed and occlusion can all change counts. Comfortable shallow or fast movements can be missed. A camera shift can resemble a movement. Avoid forcing a threshold. Stop for pain, dizziness or unusual discomfort.

## Session and coaching

`Session` keeps only reference and current measurements, finite-state history, sums, counts and active timing. Active time excludes setup, pause, tracking loss and recalibration and is displayed as whole minutes and seconds. Interruptions count distinct tracking-loss episodes while active. Counted time spans confirmed movement onset through the held return. Mean peak change is relative to the calibrated position for each counted rep. Time and movement averages are null without completed reps.

Typed cue events deduplicate repeated types for 1.8 seconds, or 500 ms for reps. Higher priorities suppress lower ones for 900 ms. Tracking loss takes precedence over movement tips. The selected exercise supplies matching setup, return and incomplete-cycle cues. [Optional voice](VOICE.md) sends short event phrases or requested counts via a separate speech endpoint. Camera frames and landmarks stay local. Only **Get session coaching** shares the [allowlisted metrics](ARCHITECTURE.md) and selected language via the existing API.

## Local diagnostics

The collapsed panel exposes current visibility by required joint, selected side, state, calibration, estimated angles or offset, change and travel, thresholds, most recent transition, rejection and tracking issue. Travel units are fractions of arm length, projected forearm length or ankle spacing. Lunge change uses percentage points. A movement too small to enter the state machine can leave the rejection field empty. These are internal gates, never user targets. A manual copy writes a text snapshot to the system clipboard, which can have its own history. The app has no diagnostic upload, raw coordinate history or persistent log. A stopped setup keeps the latest text until reset, switch, restart or navigation.

## Reproduce the browser diagnostic

With the development frontend running, open [the detector check](http://127.0.0.1:5173/checks/pose.html) and press **Run model check**. This isolated page feeds ten blank frames then twenty copies of the local setup image through VIDEO mode, draws the last actual skeleton and reports delegate, initialization, latency and effective rate. The diagnostic bypasses the application's adaptive scheduler. It needs canvas capture and video frame callbacks. It does not measure a person, exercise accuracy or live camera throughput. It is excluded from the normal application build.
