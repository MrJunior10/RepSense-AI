# RepSense AI roadmap

[Phase 9.2](PHASE_9_2.md) adds bounded automatic discussion and fitness safeguards. The owner verified [Phase 9.1](PHASE_9_1.md) conversational coaching. Automatic speech, dubbing, managed integration acceptance, vision and public hosting safeguards remain open.

Phase 9 delivers the ten-destination local workspace, mock audio fixes and isolated weekly connector. See [offline evidence and acceptance gates](PHASE_9.md). Provider approvals, account configuration and deployment remain separate decisions.

Phase 8 adds a Gemma reviewer, a gated Voice Agents relay and a private weekly summary for manual Cowork use. See [acceptance and remaining gates](PHASE_8.md). Production recognition stays at Phase 4.1. The Cowork connection and organizer eligibility remain open.

## 1. Multilingual text coaching

Deliver the mock-first browser experience, a production-buildable frontend, typed API and a bounded Sarvam 105B provider.

**Acceptance criteria**

- Follow the Windows README from a clean install. Both services start, health reports mock, and a browser submission returns a sample in the selected language.
- All eleven local reply languages have deterministic tests. Invalid input, rate limits, provider errors and mode changes have explicit outcomes.
- Automated tests, lint, format and build checks pass. The frontend contains no key or provider authentication logic. Git excludes private files.
- The documented manual smoke check is ready for the owner's separate paid test. Offline coverage does not establish live availability.

## 2. Private movement tracking

One exercise first. Side-view bodyweight squats use browser-local MediaPipe landmarks to derive joint angles, movement states and repetitions. The owner observed the basic webcam workflow. A controlled count comparison remains open.

**Acceptance criteria**

- Camera access starts only with consent. Denial, poor visibility, tracking loss and stop controls work. Stopping releases the camera.
- A network inspection confirms no video or raw landmarks leave the browser. No raw footage is saved.
- A labeled fixture set covers complete, partial and interrupted reps. Document count errors and latency on a target Windows laptop before relying on counts. The owner approved synthetic Phase 4 development while physical acceptance remains pending. Withhold cues when confidence is inadequate.
- Home, Live Training and AI Coach are keyboard accessible. An explicit start, stable calibration, start or cancel, pause, resume, end, target completion and reset all have defined behavior. Timer excludes pauses, loss discards partial reps and navigation stops capture.
- Summary displays actual counts, elapsed active time, interruptions and qualifying observations. Only a separate action sends validated aggregates. Both inputs share the 105B provider, stale-mode guard, limits and redaction. All eleven mock reply choices work.
- Pass offline tests and production build. Complete the [webcam checklist](PHASE_2_ACCEPTANCE.md) and record failures or limitations using the [evaluation protocol](EXERCISE_VALIDATION.md) before broader claims.

## 2.1. Calibration and camera refinement

- Use actual joint visibility and hold progress to distinguish body search, upright stance, calibration, ready and counting. Explain interrupted or incomplete cycles. Preserve the complete-cycle thresholds.
- Separate capture, model, inference and display errors. Require a deliberate retry after failure and offer CPU recovery for GPU inference failure.
- Keep SDK metrics blocked, validate summary allowlisting and test stale frames, worker cleanup and standing calibration offline.
- Record the initial owner trial separately from automated evidence. Repeat the [short owner check](PHASE_2_ACCEPTANCE.md) on the refined interface. No validated count accuracy or device matrix yet.

## 3. Multilingual voice trainer

Saaras recognition and Bulbul synthesis are implemented with deterministic offline fixtures. See the [acceptance checklist](VOICE_ACCEPTANCE.md). Owner testing of the Phase 2.1 refinements was deliberately postponed. Independent live speech checks remain pending.

**Acceptance criteria**

- Start capture explicitly and limit each clip to six seconds. Require separate consent to send. Allow pause, resume, completed and remaining counts, status and mute. Keep start and end manual. Ambiguity, noise, denied permission and provider failure leave manual controls available.
- The coach avoids repeating the same spoken cue on every frame. Transcription and synthesis have explicit request budgets, cancellation and visible failure states.
- Test the editable voice question → 105B → optional Bulbul response. No transcript auto-submission or retained recordings. Seek independent speech and fluency review in all eleven languages. No continuous listening or translation service.

## 4. Multi-exercise intelligence

The [registry and analyzers](POSE_ENGINE.md#phase-4-exercise-profiles) extend the local trainer to floor push-ups, single-arm curls and alternating fixed-stance side lunges. Bodyweight squat recognition is retained.

**Acceptance criteria**

- Select a supported exercise, configure a target, hold its start position and count only qualifying full cycles. Confirm before discarding a recorded active set. Clear stale capture, voice and results on switch.
- Test interrupted and invalid movement, alternating sides, distinct observations, voice control, aggregate-only coaching and strict validation offline.
- Keep the [combined owner checks](OWNER_ACCEPTANCE.md) open until the owner reports results. Resolve observed counting or privacy issues before recommending a broader trial.

## 4.1. Accuracy, calibration and product experience

Separate framing from start readiness, shorten the floor push-up hold, select an anatomical curl arm and keep squat recognition intact. Expose optional local diagnostics. Separate Home navigation from AI Coach and distinguish voice capability failures. The [owner checks](OWNER_ACCEPTANCE.md) and independent physical evaluation remain open. No new service or planning scope.

## Future option · Workout history and progress

Introduce a versioned SQLite repository for consented workout summaries and actual progress.

**Acceptance criteria**

- Saved summaries survive restarts, migrations preserve prior records and deleting history removes associated summaries.
- Counts and streaks reconcile with recorded sessions across time zones and missed days. Empty histories show empty states.
- Repository tests cover isolation, invalid data and transaction failure. No raw media is persisted.

## 5. Personalized fitness platform

Use declared preferences to build a repeating two- or three-day week. Offer explicit 105B exercise selection and Sarvam Translate for plan cues. Keep manual history and progress local.

**Acceptance criteria**

- Validate structured outputs against exercise and workload constraints. Users can change or decline a plan.
- Test empty history, actual manual entries, optional browser persistence, data deletion, unchanged exercise quantities and provider failure. No history is sent for planning.
- Keep planning separate from diagnosis. Do not imply clinical accuracy. Only evaluate Prism if a specific user problem and measurable benefit emerge.

## 6. Intelligent fitness ecosystem

Use Token Factory embeddings for discovery, Prism to classify change requests and Dictate for editable journal suggestions. Require separate consent for recording, submission and persistent storage. See the [product tracker](SARVAM_PRODUCTS.md). No vision work.

## Future release candidate · separate approval required

Prepare a reliable demonstration and review readiness for an approved public launch.

**Acceptance criteria**

- Verify accessibility, responsive layouts, offline degradation, service budgets, authentication and shared rate limiting. Document rollback and secret rotation.
- Record a consented demo showing real capability and any simulated sections honestly. Reproduce installation on a second Windows machine.
- Obtain explicit approval for commits, GitHub publication, paid verification and deployment as applicable.
