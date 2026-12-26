# RepSense AI product requirements

**Your Body. Your Language. Your AI Trainer.**

Sarvam AI Hackathon · Hit the Gym

## Problem and audience

A beginner at home may know an exercise by its English name but need the explanation in an Indian language. A runner may want one cue that fits the time and equipment available. RepSense should let either person ask a question, pick a reply language independently, and use a short answer without navigating a chat history.

Phase 1 tested coaching and the Sarvam integration. Phase 2 adds movement context so someone training alone can see a counted set and ask for a short explanation in a familiar language. Phase 3 adds deliberate short voice interactions and optional spoken workout cues. Continuous listening stays out of scope.

## Phase 4 and 4.1 requirements

Choose bodyweight squats, floor push-ups, single-arm curls or alternating side lunges from the [supported movements](POSE_ENGINE.md#phase-4-exercise-profiles). The starting position, camera orientation, movement, event cues and displayed metric must match the selection. Require a new hold on each switch and confirm before discarding a set with reps. Manual controls and local counting must work during provider failures. Share only aggregate observations after explicit request. [Short physical acceptance](OWNER_ACCEPTANCE.md) remains pending.

## Phase 2 requirements

| User need | Testable outcome |
| --- | --- |
| A clear starting point | Home links directly to training, movement setup and a separate coaching page. General AI Coach is still available without camera permission. |
| Control over video | Video starts only on explicit request. Handle missing, denied, busy and disconnected cameras. Stop capture when hidden, ended, reset or unmounted. No camera audio, video uploads or saved frames. |
| A practical solo setup | Select bodyweight squat and a target from 1–50. Show a labeled setup example, side-view instructions, progress and an option to arm counting before standing back. |
| Credible counting | Lock a reliable side. Show the real overlay, movement and approximate angles. A stable calibration and full qualifying cycle are required. Missing joints interrupt counting. No form scores. |
| Control during training | Pause freezes active time and skips inference. Resume requires standing again. End keeps measured totals. Reset discards them. Completion releases the camera. |
| Explain the result | Show reps versus goal, active time, tracking interruptions and averages from complete reps only. A separate action requests coaching. Errors retain the summary. |
| Keep inference affordable | Pose analysis runs entirely in the browser. Both text and summary requests share one bounded provider path and no automatic retries. |

See [manual acceptance](PHASE_2_ACCEPTANCE.md) for open hardware checks. The system is intended for one visible adult in a well-lit side view. Stop for pain, dizziness or unusual discomfort.

## Phase 1 requirements

| ID | User outcome | Acceptance check |
| --- | --- | --- |
| P1 | Know what will answer | The header reports the backend's actual mode. Sending stays disabled until health succeeds. Lost connectivity has an explicit recovery path. |
| P2 | Ask a short question | Type up to 500 characters or select and edit a prompt. A prompt never sends automatically. Empty or unusable questions produce a visible error. |
| P3 | Choose how to read the reply | All 11 languages are selectable independently of the input language. The response carries the selected language code. The UI renders native scripts as text. |
| P4 | Try coaching without credits | With default settings, the same request produces the same local answer. Mock examples are clearly labeled. No outbound provider traffic occurs. |
| P5 | Receive contextual live guidance | When explicitly enabled, Sarvam 105B receives the current question and instructions addressing the chosen language, exercise, time, equipment and experience if mentioned. Output should be brief and practical. |
| P6 | Understand failures | Rejected, timed-out or incomplete calls produce an error, retain the draft and never synthesize a replacement answer. A second submission requires user action. |
| P7 | Use the app privately | No stored media or conversation history, accounts or analytics. Manual planner data stays in memory unless the user saves it locally. No subscription key in browser resources, logs, responses or Git. |
| P8 | Use common devices | All actions have keyboard access, visible focus, readable contrast and reduced-motion support. At phone width the editor and quick prompts stack. |

## Phase 3 voice requirements

Default off for capture and spoken workout cues. Let the user record, discard or submit a short clip, review a question, request audio and use an exact command vocabulary. Keep manual controls available. [Voice requirements and limits](VOICE.md) distinguish local samples from billable services.

## Supported reply languages

English (`en`), Hindi (`hi`), Bengali (`bn`), Tamil (`ta`), Telugu (`te`), Marathi (`mr`), Gujarati (`gu`), Kannada (`kn`), Malayalam (`ml`), Punjabi (`pa`) and Odia (`or`). These are internal application codes. They do not assert support for particular locales by future voice APIs.

## Demo acceptance

1. Start both services in mock mode without credentials. Choose Hindi and use the squat question. Confirm the answer is in Devanagari and labeled as a sample.
2. Edit the question and select Tamil. Ask about a running warm-up. Confirm the reply changes language and topic.
3. Try whitespace and confirm the editor requests a question. Stop the API, reload the page and verify the offline state. Restart the API and reconnect.
4. Run all offline checks in the README. Review the simulated live request and failure coverage. The optional paid check is separate.

## Product boundaries

- The interface uses English labels and locally rendered scripts. Language quality needs review by fluent speakers before public use. The selected live response language is requested through the prompt. The app cannot guarantee model compliance.
- Mock data demonstrates three topics. Basic keyword matching, including a caution for some symptom terms, cannot detect every health issue. It is unsuitable for screening or triage.
- General fitness education only. Do not promise diagnosis, clinical accuracy, injury prevention, visual assessment, or individual medical advice.
- The 1,100-credit budget is managed by the owner. Direct requests are bounded and user-initiated. No scheduled calls, automatic retries or paid smoke tests in automation.
- [My week](PHASE_5.md) offers preference-based weekly planning, opt-in exercise recommendations, cue translation and an erasable manual activity log. All progress charts use recorded entries only. This catalog is independent of the supported camera movements.
- Excluded are additional camera variants, accounts, SQLite history, automatic progression, streaks, persistent recordings, always-on listening, subscriptions, payments and deployment. Show no controls or statistics for unavailable functionality.

## Future validation questions

No instrumentation is installed. Use opt-in studies or consented aggregate records only. Define a cohort, period and denominator before drawing conclusions.

| Metric | Future measurement |
| --- | --- |
| Workout completion | Sets that reach the selected target divided by started sets. Report voluntary ends and technical failures separately. |
| Repeat use | Participants starting a second session within seven days of their first. |
| Retention | Fraction of a consenting first-week cohort that trains again in week four. |
| Rep-count reliability | Match individual counts to independent observations. Report false positives, misses and interruptions per scenario. |
| Coaching usefulness | Optional post-session rating and a short description of the tip the user understood, grouped by language. |
| AI cost per completed workout | Owner-verified provider spend including failed requests divided by completed sets for the same period. Also report coaching uptake. |
| Infrastructure cost per active user | Hosting and operations cost divided by distinct active participants for the period. Keep provider spend separate. |

No commercial readiness or customer traction is established. Review service terms, data handling, model and asset licenses, accessibility and safety with qualified reviewers before distribution.

The scripted cues draw on the [American Heart Association warm-up and cool-down guide](https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/warm-up-cool-down), [Mayo Clinic squat demonstration](https://www.mayoclinic.org/healthy-lifestyle/fitness/multimedia/squat/vid-20084663) and [NHS exercise guidance](https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/).
