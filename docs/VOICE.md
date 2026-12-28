# Voice trainer and AI Coach

**AI Coach discussion** is optional. See [Phase 10](PHASE_10.md#ai-coach) for consent, automatic submission, interruption, correction, cleanup, limits and owner acceptance. The six-second manual recording and workout controls below remain available. The separate managed Voice Companion uses a different consent and agent configuration.

## How it works

**Mock** is the normal development mode. It uses a selected, fixed English transcript and a one-second nonverbal test tone. It never requests a microphone or calls Sarvam. Mock input tests interpretation and UI, without claiming recognition. Voice commands are available in an active or paused workout. The standalone AI Coach supports a sample question.

**Live** requires both a live backend and explicit `REPSENSE_VOICE=on`. Only the backend reads its runtime credential. Audio and coaching requests can consume credits. Voice coach starts unchecked. Enabling it authorizes short generic workout cues and requested count/status speech. Microphone permission is a separate action. AI Coach uses its reply language for speech too. Its manual transcript replaces the current draft and stays editable until **Get coaching**. **Listen to response** separately requests audio. General questions never control a workout.

| Same-origin route | Validated behavior |
| --- | --- |
| GET `/api/voice` | Returns enabled state, mode, model, speaker and process-local attempt counts. No upstream request. |
| POST `/api/voice/sample` | Mock only. Fixed sample ID, language, expected mock mode. No captured audio. |
| POST `/api/voice/transcribe` | Live only. `audio/wav`, `X-RepSense-Mode` and `X-RepSense-Language`. Fixed length up to 192,044 bytes. Returns transcript, language and mode. |
| POST `/api/voice/synthesize` | JSON with text, language and expected mode. Returns one validated audio/wav with a mode header. |
| POST `/api/coach` | Existing question or workout contract. Voice commands never use this route. |

## Capability check

The header reports text mode. The separate local `GET /api/voice` needs no microphone or provider call. FastAPI reads `REPSENSE_VOICE` at startup. Mock mode defaults on with `model=mock` and `speaker=test-tone`. Explicit `off` yields disabled and null settings, even with healthy mock text. Live speech defaults off. Restart after a backend configuration change.

The client now separates loading, explicit disablement, missing route, bad settings, unavailable backend, connection failure and mode mismatch. **Check voice again** repeats only the local capability check. Reload after mode changes. If the route is missing, check the updated backend and the Vite proxy. The earlier UI collapsed all outcomes into a single warning. The original owner configuration and exact cause remain unknown. Live recording support and browser permission are checked only on a recording action. Mock samples require neither.

## Provider contracts

- [Saaras model](https://docs.sarvam.ai/api/api-guides-tutorials/models/saaras), [REST guide](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/rest-api) and [reference](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe). POST `https://api.sarvam.ai/speech-to-text` as multipart with `file` (clip.wav), `model=saaras:v4`, `language_code` and `mode=transcribe`. Require a matching returned language and 1–500 usable transcript characters. Fail closed for null or unexpected language. Translation mode can produce English but its paraphrases have no verified command accuracy. Use local full-phrase matching in the original language.
- [Bulbul model](https://docs.sarvam.ai/api/api-guides-tutorials/models/bulbul), [REST guide](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/rest-api) and [reference](https://docs.sarvam.ai/api-reference/text-to-speech/convert). POST `https://api.sarvam.ai/text-to-speech` as JSON with `text`, `language_code`, `model`, `speaker`, `speech_sample_rate=16000` and `output_audio_codec=wav`. Accept exactly one base64 item in `audios`. Require a mono 16-bit 16 kHz PCM WAV up to 90 seconds. Strip ancillary chunks. Unexpected formats fail closed.
- Set `REPSENSE_TTS_MODEL` and `REPSENSE_TTS_SPEAKER` on the backend only. The explicit default pair is `bulbul:v4-flash` with `shubh_enhi_ads`. Also permitted on v4 Flash is `simran_en_customer`. The optional `bulbul:v3` uses `shubh` by default or `ritu`. The REST default when model is omitted is v3, and SDK defaults can differ. Always supply both and reject mismatched pairs. The selected persona's pronunciation across languages requires review.
- Both speech providers use `api-subscription-key`, HTTPS, 4-second connect, 12-second operation and 15-second total timeouts, no redirects, no environment proxies and no retries. Browser speech timeout is 18 seconds. Invalid audio, malformed responses, transport failures and 402/429/503/504 produce sanitized failures. Live failures never switch to mock.
- The existing [V2 chat contract](ARCHITECTURE.md) remains `sarvam-105b`, `reasoning_effort="none"` and `max_tokens=1024`.

## Languages and commands

The same [app language registry](../frontend/src/api.ts) drives both selectors. [Backend mapping](../backend/app/voice.py) follows [Sarvam REST language support](https://docs.sarvam.ai/api/getting-started/supported-languages). English en-IN, Hindi hi-IN, Bengali bn-IN, Tamil ta-IN, Telugu te-IN, Marathi mr-IN, Gujarati gu-IN, Kannada kn-IN, Malayalam ml-IN, Punjabi pa-IN and Odia **od-IN**. App and HTML use `or` for Odia. Realtime STT uses a different code and is outside this implementation.

All eleven have documented STT/TTS support, local phrases and offline command tests. The owner previously confirmed English and Bengali manual speech. Automatic discussions still require live acceptance. All translations need fluent-speaker review.

See **Supported commands** in Live Training or [the exact phrases](../frontend/src/voice/phrases.ts). Commands include Pause workout, Resume workout, How many repetitions have I completed, How many repetitions remain, What is my current workout status and Mute coach. English and a few code-mixed variants such as “pause karo” accompany each selected language. Only one complete normalized allowlisted match is accepted. No arbitrary actions, start, reset, end, unmute, permissions or configuration changes. Pause and resume invoke the same guarded control as the manual buttons. Queries use actual session state.

## Phase 4 workout events

All four exercises use the same command interpreter, playback queue and attempt budgets. The registry selects one localized start phrase in place of the generic start for each new exercise. Resume, recovery and status language works for standing and floor positions. A switch cancels pending input, releases the player and deselects voice coaching. No per-frame speech, per-rep LLM requests or uploaded pose data. Mock tones verify event flow only. Review the [combined owner checklist](OWNER_ACCEPTANCE.md) for remaining checks.

## Privacy and limits

- Same-origin camera and microphone permissions are independent. Video capture requests audio off. Audio capture requests video off. No recording on startup, wake words or browser recognition services. The existing CSP blocks third-party connections including SDK telemetry.
- Manual live capture requires AudioWorklet and 16 kHz Web Audio support. Stop or the six-second cutoff releases tracks, closes processing and holds a temporary mono WAV in memory. Minimum accepted duration is 0.2 seconds. **Cancel** discards it. Only **Send clip** submits it. **Ignore result** after submission cannot recall data or reverse charges. Navigation, hiding the page, session end, language changes and stale commands cancel work. No audio files, raw pose sequences or transcript logs are written by RepSense. Live data is subject to Sarvam's own policies.
- Speech pauses during capture and review. Only one clip plays at a time with one pending cue. Higher priority controls interrupt older cues. Repeated cues have 1.8-second suppression, tracking loss 12 seconds, ordinary cues a 2.2-second cooldown. Stale queued announcements expire. The fifth rep, one remaining and completion are selected milestones. Manual end clears announcements. Target completion permits only its final rest cue. Visual controls remain usable on audio failure.
- An in-memory cache holds at most eight fixed cues per player, keyed by mode, text, language, model, speaker, codec and sample rate. No personalized count answers or AI replies enter the cache. Navigation releases playback URLs and cache. Mute suppresses speech. Disable the voice coach to also cancel input. Set `REPSENSE_VOICE=off` and restart the backend to disable all speech routes.
- Local limits default to 6 live recognition attempts (4 in mock) and 8 synthesis attempts per rolling minute, with process ceilings `REPSENSE_STT_LIMIT=12` and `REPSENSE_TTS_LIMIT=24` (each configurable 1–100). TTS input is capped at 800 characters. The existing LLM allowance is eight requests per minute. Counts include failed provider attempts. Mock requests have their own local test counts. Restarts reset counters. These are single-process safeguards, not account billing caps.
- See [rate limits](https://docs.sarvam.ai/api/getting-started/rate-limits) and [current pricing](https://docs.sarvam.ai/api/getting-started/pricing). For a controlled owner trial, compare usage and spend before and after, isolating STT seconds, TTS characters and LLM prompt/completion tokens. Apply the account's actual plan, rounding and taxes and reconcile to provider usage. Divide observed spend by completed workouts in that window. Do not infer costs from request counts or assume the original 1,100 credits remain.
