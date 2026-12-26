# Short owner check · Phase 4.1

The owner previously observed a 3/3 squat set. Push-up setup caused fatigue and curl counts were unreliable. The revised experience and side lunges still need physical checks. Stop for discomfort, pain, dizziness or fatigue. Skip any unsuitable movement.

## Free · mock mode

Start the [Windows terminals](../README.md#try-it-on-windows) and verify **Mock mode**. One person, steady camera, good light. No recording. Limit this first pass to a few minutes.

- [ ] **Without exercise** — Home offers training and AI Coach. Open **Talk to AI coach** and try the editable sample transcript. Check one explicit mock reply and tone. No microphone prompt. If voice is off, note the exact status and follow [voice discovery](VOICE.md#capability-check).
- [ ] **Curl** — choose your own left or right arm. Place that side toward the camera at elbow height. Confirm shoulder, elbow and wrist are visible. Set target one and press **Start workout**. Relax the arm down for about 0.6 s. Wait for **Counting reps**. Try one easy unweighted curl and return. Confirm the selected arm, summary and camera off.
- [ ] **Push-up framing** — place the camera low and side-on. Check the six required joints at rest. There is no need to hold the top during camera setup. Only if comfortable, press **Start workout** first, then try one short top hold on hands and toes. The minimum is 0.36 s and four stable samples. Expect **Counting reps** once both conditions are met. If counting does not start promptly, rest and stop. A single full cycle is optional. Do not repeat attempts to make the counter advance.
- [ ] **If comfortable** — one side-view squat after 1.3 s standing. Side lunges can wait for a separate check. If tested, face forward, feet planted, 0.9 s centered, one return per side.
- [ ] **If anything fails** — stop the camera or end the set. Before restarting or switching, open **Local diagnostics**, copy the text and note expected versus detected reps. Clipboard history may retain copied text. No video, audio, screenshots, transcripts, account details or developer logs needed.

## Optional follow-up · mock mode

- [ ] **Partial and loss** — use an easy unweighted curl with a target above your tally. Try a small partial, then briefly hide the arm mid-cycle. Expect no count, an interruption, hidden angle and a new hold before counting resumes. Use **Pause** and **Resume** to check frozen time and recalibration.
- [ ] **Switching and cleanup** — cancel a switch with recorded reps and check they remain. Confirm a switch and check camera off, voice disabled and no previous count or command. Restart manually. Check **Stop camera**, target completion and hiding the tab turn off the camera indicator. Reopen and retry. If a GPU failure offers CPU recovery, use that button once. Leave untriggered failure paths pending.
- [ ] **Summary** — check exercise, count/target, active time, interruptions and the matching movement estimate. Zero reps should show no averages. Request a mock session tip explicitly in Hindi or Bengali. In Network, check only aggregate fields on the coaching POST. No frames or landmarks.
- [ ] **Mock voice** — enable during a short set. Use **Run sample** for pause, resume, status, count and mute. Check event tones, mute, reset and visual controls. In **AI Coach**, try the editable sample, request a reply and play the mock tone. Mock samples use no microphone or speech provider.

## Separate owner-only live checks · credits required

- [ ] **Prepare** — only if separately authorized and budgeted. Check pricing and balance privately. Follow the [isolated live startup with one attempt per speech service](VOICE_ACCEPTANCE.md#paid-checks-for-the-owner-only). Keep the frontend credential-free, workout voice off and camera off. Reload and verify the live mode and zero attempts. No automatic replay. Stop after any failure and check spend.
- [ ] **Microphone and Saaras** — in AI Coach choose Hindi. Record and cancel once. Verify the microphone indicator clears and zero submissions. Record a short Hindi question, e.g. “मैं वार्म अप कैसे करूँ?” Stop or wait six seconds. Check that the mic is off before **Send clip**. Send once. Check the editable transcript against the utterance and exactly one recognition attempt. Do not request coaching.
- [ ] **Bulbul** — use the [standalone in-memory TTS procedure](VOICE_ACCEPTANCE.md#independent-bulbul-check--one-tts-call) once. Replace its English body line with the following Bengali phrase. Check intelligibility, pacing, single synthesis attempt and audio cleanup. Skip the English example and the optional combined check.

```powershell
$body = [Text.Encoding]::UTF8.GetBytes((@{mode='live'; language='bn'; text='সেট শেষ। একটু বিশ্রাম নিন।'} | ConvertTo-Json))
```

- [ ] **Scope and cleanup** — one Hindi recognition and one Bengali synthesis check leave Bengali recognition, Hindi synthesis, live commands, live workout coaching and all other untested combinations pending. Review those only under a separate budget. Stop the live backend, close its private shell, restart mock and reload. Confirm both device indicators are off.

Record only build, device/browser, exercise, expected versus observed counts, interruption counts and non-sensitive pass/fail notes in the [worksheet](EXERCISE_VALIDATION.md). For speech retain only language, service, model, status and attempt counts. No transcripts, keys or raw logs.
