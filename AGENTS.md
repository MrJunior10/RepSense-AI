# RepSense AI engineering guide

Build only the approved roadmap phase. Inspect existing work and plan changes first. This is a Windows project. Use PowerShell, npm.cmd and the project Python 3.13 virtual environment. Avoid global installs. Never remove unrelated work, commit, push, deploy, publish or spend API credits without explicit user approval.

## Privacy and cost
- Default to deterministic mock coaching. Tests must run offline with injected providers or HTTP transports. Never make live calls in automated checks, startup, health checks or the browser.
- Never ask for, look for, display, log or check in credentials. Only backend runtime configuration in live mode may read SARVAM_API_KEY. No frontend variables for secrets. Keep .env files, keys, recordings, logs and databases ignored. Keep .env.example synthetic.
- Verify model IDs, auth, parameters and response shapes against official Sarvam docs before changing integrations. Use a fixed HTTPS host, finite timeouts, small token limits, request size limits and rate limits. No automatic retries or silent fallback. The total project budget is 1,100 credits.
- Keep prompts, replies, provider bodies, headers and exception details out of logs and errors. Validate untrusted data on both boundaries. Render output as plain text.
- Phase 3 keeps camera processing local. Never send or retain video, landmarks or face data. Camera and microphone require separate user actions. Only explicit workout coaching sends the aggregate summary. Never claim medical accuracy, injury prevention or a diagnosis.
- Keep mock speech synthetic and labeled. Live speech requires REPSENSE_MODE=live and REPSENSE_VOICE=on. Only Send clip forwards up to six seconds of validated mono PCM. No permanent clips, private audio caches, transcript logging or automatic retries. Commands must match the whole allowlisted utterance. Never add voice-driven camera, microphone, session-end or security controls.
- Use mocked media devices and injected HTTP transports. No physical webcam, microphone, live browser testing or paid smoke tests by the agent. Keep the CSP and self-only permissions. Exercise the mock voice UI and run Biome on frontend/public/voice-capture.js alongside the frontend scripts.
- Retain the tested V2 contract for sarvam-105b with the literal reasoning_effort string "none", max_tokens 1024 and one request. Never use JSON null to disable reasoning. The owner checks remaining credits.

## Quality
- Keep the FastAPI boundary, typed domain models and provider implementations separate. Use a repository abstraction before introducing SQLite. Keep the browser on same-origin /api routes.
- Design mobile-first for keyboard users and Indian scripts. Keep provider state visible. Show actual functionality and truthful error states. Avoid fabricated metrics.
- Pin the Tasks Vision SDK, model digest and local WASM assets together. Preserve licenses, privacy notices and connection restrictions. Keep synthetic fixtures and the illustration check outside the application entry point. Follow docs/PHASE_2_ACCEPTANCE.md before reporting webcam behavior or count reliability.
- Update docs and locks alongside changes. From backend run .\.venv\Scripts\python.exe -m pytest and .\.venv\Scripts\ruff.exe check . plus ruff format --check . using the same executable. From frontend run npm.cmd run lint, npm.cmd test and npm.cmd run build. Exercise the mock UI and inspect Git exclusions. Report actual results and limitations.
