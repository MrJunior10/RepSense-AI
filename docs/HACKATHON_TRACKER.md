# Hit the Gym · evidence register

Owner update for published Phase 7 commit `f90e92e` — 140 points, 55/70 product points, eight approved products, ten approved Indian languages, 31/50 project quality, 10 feedback points, one streak day and one approved social post. Nine published product paths. The reason for five missing Token Factory points remains unconfirmed. Phase 8 matches cached origin/main at `e167cea`. Public availability is unverified. Phase 9 is local. See [product-by-product status](SARVAM_PRODUCTS.md) and [acceptance](PHASE_9.md).

| Milestone | Evidence |
| --- | --- |
| Phase 1 | 81 backend and 11 frontend tests passed before implementation. Owner verified one Sarvam 105B integration, Hindi smoke check (164 prompt, 40 completion, 0 reasoning, 204 total) and Bengali in the browser. |
| Phase 2 | Local side-view squat engine, opt-in coaching, privacy controls, working navigation and summary implemented. Owner separately observed working webcam tracking. |
| Phase 2.1 | Refined standing calibration, counting and framing cues, interrupted-cycle explanations and explicit CPU recovery. Original squat thresholds retained. A later owner squat set is recorded below. A controlled retest remains open. |
| Phase 3 | Implemented optional voice controls, multilingual cues, editable speech questions and reply playback. Physical microphone, live speech access and quality checks pending. |
| Phase 4 | [Four exercise profiles](POSE_ENGINE.md#phase-4-exercise-profiles), exercise-aware coaching and selected voice cues. Independent observations below. |
| Phase 4.1 | Framing at rest, revised holds and arm measurements, local diagnostics, separated Home and AI Coach, explicit voice service status. [Short owner check](OWNER_ACCEPTANCE.md) pending. |

## Owner feedback on Phase 4

- Squats displayed **3/3**, 27 s active, 2.58 s mean repetition time and one interruption. Summary and mock coaching worked. Camera status showed off. This single observation does not establish accuracy or independently confirm device shutdown.
- Push-up calibration and recognition caused fatigue. Curl counts were poor. There was no movement trace or tally of misses and extra counts. Specific causes in that session remain unknown. Side lunges have no independent physical test.
- Home duplicated the question form. The dedicated coach had unused space and navigation felt disconnected. Review the updated flow on a laptop and narrow screen, including keyboard use and reduced motion.
- Mock mode showed an ambiguous voice warning. Verify sample transcription and tone without microphone permission. Note the new status if unavailable. Live Saaras and Bulbul remain unverified.
- For the revised build, begin with one unweighted curl and push-up framing at rest. Stop a failed setup promptly. A sanitized [diagnostic snapshot](POSE_ENGINE.md#local-diagnostics) can explain a missed transition. Controlled trials, hardware cleanup, comfort and counting reliability remain open for all four exercises.

## Judging evidence

These criteria each carry up to 10 project points under the supplied rules. The leaderboard contributes 10% of the final score. Judges' full review contributes 90%. No score has been assigned here.

| Criterion | Implemented evidence | Still needed |
| --- | --- | --- |
| Does it work? | [Offline exercise tests](EXERCISE_VALIDATION.md), Windows build and earlier owner squat observation | Physical comparison for all profiles, recovery and independent reproduction |
| Sarvam depth | Coaching, speech input, playback, translation, exercise embeddings, reviewed adaptation and dictated reflections. | Live verification and organizer credit remain separate. |
| Usefulness | Four starting positions, explicit counting status, return cues, interruption recovery and optional summary guidance | Observe independent users and review missed reps and tip usefulness |
| Originality | Local movement analysis, alternating-side memory and exercise-specific observations inform user-requested multilingual feedback without sending frames | Validate the complete workflow with target users |
| Polish | Keyboard exercise picker, labeled setup examples, per-exercise holds, discard confirmation and cancellation of old camera and voice results | Physical mobile and assistive technology checks |

## What has been verified

| Product | Implementation and automatic evidence | Independent verification |
| --- | --- | --- |
| Sarvam 105B | V2 general and aggregate coaching. Existing request, privacy and failure tests retained. | Owner verified Phase 1 Hindi and Bengali text. Live summary still open. |
| Saaras v4 | Explicit bounded clip → REST transcription → allowlisted command or editable question. Injected multipart and mocked microphone tests. | No live transcription, physical mic or account verification. English mock samples are fixtures. |
| Bulbul v4 Flash | Localized event text or a selected reply → REST synthesis → validated WAV. Injected serialization, audio validation and playback tests. | No live synthesis, speaker quality or account verification. The mock test tone is synthetic. |
| Sarvam Translate | Weekly cue translation with quantity protection | Live review pending |
| Token Factory | Exercise embeddings and constrained alternative ranking | Live review pending |
| Sarvam Prism | Typed adaptation choices with uncertainty and confirmation | Live review pending |
| Dictate | Context-aware journal composition with explicit save | Live review pending |

The owner reports ten approved languages. Live general coaching was previously checked in Hindi and Bengali. Native-speaker review across speech, translation and Dictate is still needed.
- **Owner-tested Phase 2.** The owner saw camera access, real-time green skeleton, knee-angle changes and counts on full cycles returning to standing. Ten initial attempts occurred before successful calibration. Fitting the full body helped. The owner reported confusion about starting posture and an intermittent tracking error that cleared after navigation. This is one person's uncontrolled experience, with no accuracy claim.
- **Local browser checks.** The Windows browser showed the genuine local GPU worker overlay on generated artwork, a Bengali general mock response and a Hindi summary mock response from a labeled synthetic session. See [acceptance evidence](PHASE_2_ACCEPTANCE.md). No webcam was used in automation.
- **Automated evidence.** Phase 2 passed 112 backend and 51 frontend tests. Phase 2.1 passed 112 backend and 61 frontend tests, Ruff lint and formatting, Biome, TypeScript and Vite production build. New cases include natural standing, loss of the hold, incomplete cycles, camera readiness, explicit CPU recovery and privacy boundaries. The controlled physical checklist remains open.
- **Phase 3 automated evidence.** 152 backend tests and 93 frontend tests passed (245 total). Ruff lint and formatting, Biome including the capture worklet, TypeScript and the production build passed. React and injected transport tests exercise the UI and provider boundaries offline. No live or physical media request made by Codex.
- **Phase 4 automated evidence.** 169 backend and 153 frontend tests passed, 322 total. Ruff checks and formatting, pip dependency checks, Biome including the microphone worklet, TypeScript and the production build passed. Synthetic fixtures exercise controlled and invalid cycles. Mock UI tests cover switching, delayed commands and playback failure. Injected transports check the exercise prompts and V2 request. The squat analyzer and squat test file match Phase 3 byte for byte. No new hardware, live API or scoring evidence.
- **Phase 4.1 automated evidence.** Backend 170 passed. The full frontend run passed 172 of 173. A timer assertion also matched the new microphone notice. After limiting that assertion to the recording status and testing the notice separately, all 11 tests in the affected file passed. All 343 distinct checks have passing results across these runs. Ruff lint and formatting, pip dependency checks, Biome including the worklet, TypeScript and the Vite build passed. Mock UI and synthetic motion only. The squat analyzer matches Phase 4 byte for byte. No new physical, paid or competition evidence.
- **Phase 5.** Camera-independent weekly training, optional local logs and translation. The reviewed source checkpoint predates the new Phase 6 paths.
- **Phase 6.** Search and swap, workout adjustment previews and a separate editable journal. 212 backend, 186 frontend and four existing harness checks passed offline. TypeScript and the production build passed. No additional leaderboard credit claimed.
- **Repository.** Owner established a [public baseline](https://github.com/MrJunior10/RepSense-AI). Local checkpoints earn no commit points. No publication in this phase.

## Historical planning worksheet · superseded by the owner update above

**Earned** means organizer-confirmed. No award is verified. **Submitted** means a recorded submission with evidence. None is recorded here. **Estimated** is conditional evidence only. **Planned** is the owner's scenario subject to the competition window and organizer acceptance. The estimate excludes unverified stage eligibility, judges' scores, and everything requiring publication or activity that has not happened.

| Category and rule | Earned | Submitted | Estimated potential from local evidence | Planned |
| --- | --- | --- | ---: | ---: |
| Latest stage only, Started 10, Building 30, Shipped 50 | — | — | — | 50 |
| First 3 meaningful Sarvam products at 10 each, then 5 per additional product | — | — | 10 | 35 |
| Indian languages at 2 each, up to 10 | — | — | 4 | 20 |
| Daily qualifying commit 5, plus 15 for a five-day streak | — | — | — | 40 |
| Public working application | — | — | — | 10 |
| Working demo video | — | — | — | 10 |
| Clear setup README | — | — | 5 | 5 |
| Product feedback submitted | — | — | — | 10 |
| Social updates 4 each, maximum 5 per day. Plan two per day for five days. | — | — | — | 40 |
| Five project criteria, maximum 50 | — | — | — | 45 |
| **Total** | **Unverified** | **None recorded** | **19 conditional** | **265** |

The conditional 19 is arithmetic for one integration, two previously tested Indian languages and a README. These need competition verification, including a public repository. It is not a leaderboard balance. The target assumes enough qualifying days. Do not backdate activity. Earlier first updates or posts have tie priority under the supplied rules.

## Submission checklist

- [ ] Confirm current dates, rules, evidence requirements and qualifying stage with the organizer. Record actual submission dates, links, receipts, points and organizer feedback here without exposing personal details.
- [ ] Run the [webcam evaluation](EXERCISE_VALIDATION.md), review coaching quality, check available credits privately and confirm consent for any later paid test.
- [ ] Obtain separate approval for a local commit, public repository and push. Review staged files, licenses, exclusions and all history before publication. Only genuine qualifying daily changes count.
- [ ] Review authentication, abuse prevention, HTTPS, spending cap, privacy and redistribution rights before any approved public application. Produce a working, consented demo video.
- [ ] Use the registered competition email for **Send an update**. Tag both @SarvamAI and @SarvamForDevs on qualifying social posts, then register post URLs through the competition form. Keep receipts. Submit useful product feedback separately. Nothing here has been sent.

## Drafts for owner review

**Social update 1**

My first ten squats didn’t count because calibration wasn’t complete. RepSense AI now shows when to stand still, when the hold is complete and when counting actually starts. Next up is a controlled webcam retest. #HitTheGym @SarvamAI @SarvamForDevs

**Social update 2**

Should an AI coach need your workout video? RepSense AI keeps it on device. You choose whether to share a set summary for coaching. I tested the flow in Hindi with a local mock and checked the 105B request offline. @SarvamAI @SarvamForDevs

**Send an update**

I tested a short squat set and saw 3/3. Push-up setup was tiring and curls missed the mark. RepSense now checks framing before exertion and lets me select the working arm. The revised counting logic has offline coverage. Physical retesting and live speech checks are next.

## Phase 9 · local evidence

The ten product paths include the gated Voice Agents bridge. Token Factory has two uses within one product. Cowork remains a manual package plus an isolated connector experiment. No new points, approvals, hardware outcomes or live checks are inferred. See [the owner findings, regression evidence and pending steps](PHASE_9.md).

## Phase 9.1 · owner-reported live acceptance

The owner reports working 105B planning and multilingual coaching, Gemma review, EmbeddingGemma search, Bengali translation preserving targets, Prism adaptation, English and Bengali Saaras and Bulbul, editable Dictate and four extracted exercises in Document AI. Numerical comparison is incomplete. Hindi wall push-up dubbing failed. Voice Agents and Cowork have no live evidence. [Follow-up coaching, diagnostics and release assessment](PHASE_9_1.md) distinguish the new offline results from those earlier observations. No change to points or official approvals is assumed.

## Phase 9.2 · local discussion mode

Owner-confirmed Phase 9.1 conversation. Automatic turns, correction, policy and managed transcript handling have offline evidence only. No change to reported points or approvals. See [the test record and release decision](PHASE_9_2.md).
