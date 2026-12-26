# Phase 3 acceptance and owner-only smoke checks

**Status** — Implemented and tested offline. Physical microphone and live provider checks are pending. The owner's physical Phase 2.1 webcam retest was deliberately postponed and is still pending. No squat or camera is needed for either speech smoke check.

## Free local checks

1. Start in [mock mode](../README.md). Open AI Coach. Confirm mock voice is labeled and there is no microphone prompt.
2. Choose **Try sample transcript**, edit the question and verify the coach receives nothing until **Get coaching**. Check the selected language and **Play mock tone**. Expect a brief tone, never spoken Bulbul audio.
3. When ready for physical exercise, follow the [separate setup checklist](PHASE_2_ACCEPTANCE.md). In Live Training, enable Voice coach, choose the language and view Supported commands. During an active workout use **Run sample** to pause, resume, request actual counts or status and mute. Check the frozen timer, standing recovery and manual buttons.
4. Verify muted events stay silent, volume works, and navigation, reset and end release audio. End before a delayed result returns and confirm it cannot change another workout. Camera and audio must remain off on return.
5. With voice disabled on the backend, reload. Manual workout and text coaching should still work. For failures check the message and manual controls. Do not lower browser security protections.

## Paid checks for the owner only

Use a trusted machine, one browser tab and an isolated backend. Check available credits and current pricing privately first. Stop the mock backend in its own terminal. Use a separate PowerShell session with `SARVAM_API_KEY` already injected by the owner into the backend process environment. Never place it in source, the frontend, screenshots or chat. Keep the frontend in a different, credential-free terminal. Do not enable workout audio during these checks.

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
$env:REPSENSE_MODE = 'live'
$env:REPSENSE_VOICE = 'on'
$env:REPSENSE_STT_LIMIT = '1'
$env:REPSENSE_TTS_LIMIT = '1'
$env:REPSENSE_TTS_MODEL = 'bulbul:v4-flash'
$env:REPSENSE_TTS_SPEAKER = 'shubh_enhi_ads'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

In the credential-free terminal, start `npm.cmd run dev` from `D:\Downloads\repsense-ai\frontend` if needed. Open [local voice status](http://127.0.0.1:5173/api/voice). Check enabled, live, the expected model/speaker and zero attempts. This is local configuration only. It does not validate the key.

### Independent Saaras check · one STT call

Open [RepSense](http://127.0.0.1:5173/), reload and choose **AI Coach**. Use English. Press **Record question** and permit microphone only. Check the elapsed recording indicator. Stop and cancel once to confirm the mic turns off with no attempt. Record a short nonpersonal phrase such as “How should I warm up?” Stop or wait six seconds. Confirm the mic is off, then choose **Send clip** once. Check the editable transcript and that STT attempts increased by one. Do not click Get coaching for this isolated test.

### Independent Bulbul check · one TTS call

This optional command in a separate credential-free **Windows PowerShell** window sends a fixed generic phrase to the local backend. It plays the returned WAV from memory without writing a file. No STT, camera or LLM is needed. Run once only if you intend to spend one TTS request.

```powershell
$body = @{mode='live'; language='en'; text='Set complete. Take a comfortable rest.'} | ConvertTo-Json
$reply = Invoke-WebRequest -UseBasicParsing -Method Post -Uri 'http://127.0.0.1:5173/api/voice/synthesize' -ContentType 'application/json' -Body $body
if ($reply.Headers['Content-Type'] -notlike 'audio/wav*') { throw 'Unexpected audio format' }
$stream = [System.IO.MemoryStream]::new([byte[]]$reply.Content)
$player = [System.Media.SoundPlayer]::new($stream)
try { $player.PlaySync() } finally { $player.Dispose(); $stream.Dispose(); Remove-Variable reply }
```

Verify intelligible playback, one TTS attempt and unchanged LLM count. If either check fails, stop and review account usage. Capture only service, status, language, model, counts and pass/fail. Never share raw requests, transcripts or recordings.

### Optional combined acceptance · separate budget

Instead of the independent TTS check, the owner may explicitly budget one 105B call and use **Get coaching** after reviewing the Saaras transcript, followed by **Listen to response** once. Confirm the selected language, Stop audio and absence of automatic submission. The one-request voice caps do not cap the LLM. Live training cues require separate approval and a suitable budget. Verify permission denial, timeout, navigation cancellation, speech quality and playback device support separately. No physical or live result is assumed here.

Stop the live backend after the test. Close its private shell. Restart the [mock configuration](../README.md) and reload to verify Mock mode. Do not deploy this loopback setup.
