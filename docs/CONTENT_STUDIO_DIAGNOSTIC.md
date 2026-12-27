# Content Studio · one Hindi wall push-up diagnostic

**NO-GO for dubbing with the original Zira recording.** Do not check the rights box until the source is cleared. The earlier failure predates stage reporting. No charge shown, a funded account and a visible playground cannot establish where the request stopped or whether the public API is enabled.

## Source decision

[prepare_academy.ps1](../backend/prepare_academy.ps1) takes the three English scripts in [tutorials.json](../frontend/src/planner/tutorials.json), selects Microsoft Zira Desktop through System.Speech, calls SetOutputToWaveFile and Speak, and prints file hashes. It uses local synthesis without recording or network calls. All three local hashes matched [academy.py](../backend/app/academy.py). Mono 16-bit PCM at 22,050 Hz was verified for heel (7.448 s), press (6.764 s, 298,318 normalized bytes) and roll (7.273 s).

Microsoft documents [Windows voices](https://support.microsoft.com/en-us/accessibility/windows/narrator/appendix-a-supported-languages-and-voices) and [writing WAVs](https://learn.microsoft.com/en-us/dotnet/api/system.speech.synthesis.speechsynthesizer.setoutputtowavefile). The [Windows 11 OEM license, section 2](https://www.microsoft.com/content/dam/microsoft/usetm/documents/windows/11/oem-%28pre-installed%29/UseTerms_OEM_Windows_11_English.pdf) covers software use. I found no affirmative grant specific to Zira Desktop output covering external adaptation, public playback or redistribution. The applicable license channel and supplemental rights are unknown. This does not establish a prohibition. Azure Speech licensing cannot establish rights to these files. Sarvam [Terms section 7.3](https://www.sarvam.ai/terms-of-service) require permission for the input.

## Bulbul source replacement

**Conditional GO for owner-run synthesis only.** [Commercial licensing](https://docs.sarvam.ai/api/getting-started/commercial-licensing) covers Bulbul v3 audio and Content Studio dubbing used in finished apps when the owner's account is charged credits. Eligible verified-user free credits count. Verify that any special hackathon or evaluation terms permit the intended use. Keep private evidence of account usage for both steps. No entitlement or credit balance was checked here.

The [EULA](https://www.sarvam.ai/eula) assigns generated output rights. [Terms of Service](https://www.sarvam.ai/terms-of-service) sections 7.3, 10.2 and 17.3–17.4 require rights to the input, preserve third-party rights and limit standalone audio distribution. Together with [WAV input support](https://docs.sarvam.ai/creative/api/dubbing/overview), this supports using the owner's original scripts and qualifying English output as input to non-cloning dubbing. This is an interpretation of those grants. No separate blanket permission naming this exact chain was found. Use approved presets only, preserve provenance, disclose synthetic narration and keep exports for integrated use. Do not distribute isolated audio files without express permission. Review any special account terms first.

### Before generating

In [Indus](https://indus.sarvam.ai/) choose the workspace associated with the intended API key. Check billing, remaining credits and Settings → Workspace → Data policy. Inspect both the workspace default and the Model APIs override for Bulbul. Content Studio currently inherits the default. The org Owner can configure retention prospectively. Treat an unset default as potentially indefinite. [Workspace policy](https://docs.sarvam.ai/api/platform/data-retention) takes priority for this operational decision over the general privacy-policy estimate.

Run this single command in an interactive PowerShell console. No running app, dubbing configuration, environment key or external storage hostname is required for generation.

```powershell
& 'D:\Downloads\repsense-ai\backend\.venv\Scripts\python.exe' -I -B 'D:\Downloads\repsense-ai\backend\generate_academy.py' --generate
```

1. Type `GENERATE` to confirm the paid batch. Enter the key only at the hidden console prompt. Do not put it in command history, files or chat. The [authoring script](../backend/generate_academy.py) uses only process-local live settings and never starts FastAPI.
2. Up to three sequential [text-to-speech](https://docs.sarvam.ai/api-reference/text-to-speech/convert) POSTs send only the reviewed English scripts for press, heel and roll, one per request. Settings are `bulbul:v3`, `shubh`, `en-IN`, 16 kHz WAV. No microphone, cloning, uploads, dubbing, redirects or retries. At ₹3 per 1,000 characters the 237 characters cost about ₹0.71 before rounding and taxes on pay-as-you-go.
3. Original files remain in place. Before sending, the script verifies and copies the three Zira files, scripts and prior pins under `backend/academy/bulbul-v3-shubh/originals/`. The entire batch directory is ignored. It reserves one batch exclusively so a second invocation cannot repeat charges. First failure stops processing. Do not delete the folder or repeat a failed run. Check usage and preserve any staged files for review.
4. New WAVs must be distinct, canonical 16 kHz mono 16-bit PCM, 1–8 seconds, at most 500,000 bytes and have sufficient signal. Files with extra metadata are held for review instead of stripping provenance. Technical checks cannot establish spoken accuracy. After all three pass the Academy verifier, one atomic replacement of [the edition manifest](../backend/app/academy_sources.json) activates the three new SHA-256 pins. Never publish a manifest without arranging authorized private asset delivery.
5. Expect three duration and SHA-256 lines followed by an activation notice. Check usage, restart an older backend build if applicable and reload Exercise Academy in mock mode. Listen to each English source against its original text. Verify complete words, natural pace and no clipping. A missing or tampered active WAV is rejected. No automatic fallback to Zira. Keep the original edition private.

### Separate storage check before dubbing

TTS returns inline audio. Dubbing alone uses signed transfers. The Public signed URLs switch under Voice Agents is unrelated. Leave it unchanged. The [create reference](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/create-dub) and [export reference](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/export-status) illustrate signed `api.sarvam.ai` destinations. I found no dashboard control verifying a workspace-specific Azure account for dubbing. Inspect any existing official workspace integration instructions for both upload and export authorities. For external storage, require confirmation of the exact hostname from Sarvam through an authenticated support channel. Configure only the hostname in the private backend runtime. Never derive authorization from an example, returned URL or a successful TTS call. Stop if the required hosts are unknown or incompatible with the existing policy. The local readiness label reports configuration only.

## Contract and differences

| Area | Verified public contract and RepSense behavior |
|---|---|
| API | [Create](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/create-dub) uses `POST https://api.sarvam.ai/dubbing/jobs` with backend `api-subscription-key`. No second public base was verified for `https://studio.sarvam.ai/api/dubbing`. Do not forward the key there. The [API FAQ](https://docs.sarvam.ai/creative/api/dubbing/faq) points to the reference and account-linked key management. Playground access alone proves no workspace entitlement. |
| Input | [Overview](https://docs.sarvam.ai/creative/api/dubbing/overview) allows WAV, MP3 or M4A, including when the signed path ends in .mp4. Content detection follows start. Audible speech and at least 1 s are required. Starter 2 GB / 1 h, Pro 3 GB / 1 h, Business 4 GB / 4 h. RepSense has stricter local PCM caps. |
| REST body | `{"src_lang":"en-IN","target_langs":["hi-IN"],"export_options":["audio"],"voice_cloning":false,"voice_id":"ishita","num_speakers":1,"editor_flow":false}`. SDK parameter names differ. [Preset guide](https://docs.sarvam.ai/creative/api/dubbing/how-to/choose-a-voice) confirms the single-speaker setting. Multiple speakers force cloning. Require explicit false for cloning and processing_started before any upload. |
| Transfer | Require a successful envelope, job ID and signed upload URL. Raw WAV PUT uses `Content-Type: audio/wav` and `x-ms-blob-type: BlockBlob`. No subscription key, cookies, redirect following or automatic retries on signed transfers. |
| Processing | [Start](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/start-dub) once via POST to `/jobs/{job_id}/start` under the dubbing base. GET [live-status](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/live-status). [Lifecycle](https://docs.sarvam.ai/creative/api/dubbing/job-lifecycle) lists not_started, queued and in_progress as nonterminal, and completed, failed, partial_failure and deleted as terminal. Poll every 5 s for at most 36 rounds within 180 s. Only completed advances in this one-target workflow. |
| Export | GET [export-status](https://docs.sarvam.ai/api-reference/creative-agents-dubbing/export-status) with limit 10. Wait for the completed Hindi audio entry with is_stale explicitly false. GET its signed URL, validate ≤5 MB, 1–30 s mono/stereo 16-bit PCM WAV at 8–48 kHz, strip ancillary chunks. These are local acceptance limits. Sarvam documents WAV without guaranteeing this exact encoding. |
| Storage | Public examples use signed api.sarvam.ai paths. RepSense checks HTTPS, path, job binding on those paths and a single nonempty sig. An additional Azure Blob authority must exactly match one independently confirmed account hostname configured privately in `REPSENSE_DUB_STORAGE_HOST`. No fixed external account name is published in the reviewed contract. Never guess one from tests, trust an arbitrary returned host or paste a signed URL. Confirm the upload and export destinations. If either falls outside the policy, stop. |
| Billing | [API FAQ](https://docs.sarvam.ai/creative/api/dubbing/faq) lists ₹40 per source minute per target, whole-second billing on pay-as-you-go with editor off. Seven seconds would cost about ₹4.67, eight about ₹5.33 before tax. Check actual tariff, rounding, usage and the project credit ceiling privately. Studio allowances and API usage are distinct evidence. |
| Retention | [Workspace data policy](https://docs.sarvam.ai/api/platform/data-retention) warns of indefinite storage until configured, prospective changes and no separate Content Studio override. The [privacy policy](https://www.sarvam.ai/privacy-policy) lists a general 30-day default after last access. Verify the actual workspace policy before upload and assume potential indefinite retention until confirmed. Download link expiry around 24 h does not erase files. Local DELETE releases RepSense state only. No per-job remote deletion endpoint was verified. Check provider controls and the privacy policy's verified deletion request process, subject to applicable exceptions. |

## Controlled run after clearance only

First review existing job history and usage privately by approximate time and workspace. If it identifies the cause, skip a new submission. Verify source rights, retention, public API access and permitted destinations. The [official API FAQ](https://docs.sarvam.ai/creative/api/dubbing/faq) links Sarvam's Discord for quick public contract questions. Ask only about the supported API and storage policy. Handle account-specific details privately. No paid preflight or playground comparison is needed.

Use an owner-controlled private PowerShell with the existing backend credential supplied securely, port 8000 available and the existing frontend running. Use a fresh shell without any unverified storage override. If a specific additional host has been independently authorized it must already be configured. The single command starts one loopback worker. Startup submits nothing.

```powershell
& { Set-Location -LiteralPath 'D:\Downloads\repsense-ai\backend' -ErrorAction Stop; $env:REPSENSE_MODE='live'; $env:REPSENSE_DUBBING='on'; $env:REPSENSE_DOCUMENT_AI='off'; $env:REPSENSE_GEMMA='off'; $env:REPSENSE_COMPANION='off'; $env:REPSENSE_VOICE='off'; .\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers }
```

1. Reload [RepSense](http://127.0.0.1:5173). Verify Live mode. Go to Exercise Academy → Lesson 03 · Wall push-up → Dub language → Hindi. Confirm the disclosure, correct source and storage notice. A configured host does not prove authorization. Stop on invalid, unavailable, off or spent status.
2. Only after clearance, check **I have rights to send this lesson and authorize one paid dub.** Click **Generate dub** once. Stay on the page for up to 195 seconds. Leaving only stops local work.
3. Expect **Processing complete**, a playable Hindi WAV and a download option. Verify meaning and preset playback privately, discard the local result and reconcile usage. On any failure stop. Do not restart to bypass the one-attempt allowance.
4. Record only approximate time and timezone, displayed stage, allowlisted category, numeric HTTP status if displayed, and playable WAV yes/no. No screenshots of dashboards, network dumps, job IDs, capabilities, URLs, headers, bodies, logs or media. HTTP may be absent for a successful HTTP envelope carrying a failed job or a local check.

| Category | Interpretation |
|---|---|
| authentication, access, billing, provider_limit | API 401, 403, 402 or 429 respectively. Verify key scope, entitlement, balance or limits privately. |
| request_rejected, invalid_response, provider_http, provider_failure | Request validation, response contract, other HTTP result or service failure. Check the reported stage. |
| cloning_unconfirmed | The create response did not explicitly confirm cloning off. Upload is blocked. |
| storage_unconfigured, storage_host, signed_url | Transfer blocked locally. Verify the exact permitted destination and signed path with Sarvam. |
| storage_http | Signed transfer failed. Check expiry or permissions. A storage 403 does not establish API denial. |
| job_failed, partial_failure, job_deleted | Provider processing failed, partly failed or reported deletion. Review the existing job privately. |
| export_failed, stale_export, invalid_audio | Export or output validation failed. Check the existing file or export before considering further work. |
| timeout, transport, local_failure | Deadline, connection or local processing issue. Upstream completion and cost can still be possible. |

The confirmed change only corrects status handling. Previously not_started and deleted produced invalid_response. No historical evidence connects either to the reported incident.

## Bulbul authoring verification

The offline suite passed 330 backend, 226 frontend and 4 archived vision checks (560 total). Ruff, Biome, TypeScript and the production build passed. Fourteen new authoring checks use temporary files and injected transports. They cover script and source pins, request shape and ceiling, no retries or redirects, unchanged originals, partial failure, hidden-input safeguards, atomic activation, byte preservation and the Academy playback route. Local preflight verified the actual scripts and legacy WAV hashes without making a request. No fresh Bulbul audio, usage, commercial entitlement or dubbing result has been verified live.

## Earlier diagnostic verification

39 backend job checks and 6 frontend job checks passed. The full suite including those checks passed 316 backend, 226 frontend and 4 vision checks (546 total). Ruff lint and formatting, Biome, TypeScript and production build passed. Existing dependency warnings and the archived vision style suggestion remain. The prior 175-file Phase 9.2 checkpoint hash was reverified. No live calls, account inspection or media replacement were performed.
