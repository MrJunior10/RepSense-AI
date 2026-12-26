# Manual Sarvam 105B smoke test

**This is an optional, paid check for the project owner.** Keep it out of CI, unit tests and normal startup. It uses one short synthetic question and asks for a Hindi reply. The mock development servers can stay running.

## Before the check

1. Finish [Windows installation](../README.md#first-time-installation). Use a dedicated backend PowerShell session.
2. Confirm that you want to spend credits and review your available balance. The project's total budget is 1,100 credits. The app does not maintain a billing ledger.
3. Independently supply `SARVAM_API_KEY` to **that backend runtime only** using your normal private secret injection method. Keep it out of command history, chat, screenshots, project files and frontend processes. The placeholder is rejected.

## Execute once

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
$env:REPSENSE_MODE = 'live'
try {
    .\.venv\Scripts\python.exe .\smoke_live.py --confirm-live
} finally {
    $env:REPSENSE_MODE = 'mock'
}
```

Close that dedicated terminal after the check so its temporary environment is discarded. No browser, running server or API key argument is involved. Neither the script nor the app reads a local secrets file.

## Interpret the result

- Exit 0 prints `PASS live / hi / … characters including Devanagari.` The script posts to the actual FastAPI app in memory. The provider makes one HTTPS request to Sarvam with `max_tokens: 1024` and `"reasoning_effort": "none"`. The prompt asks for a complete answer of at most 55 words. The check confirms a completed, nonempty response containing Devanagari. It cannot grade the coaching quality or prove language fluency.
- Exit 2 indicates a missing confirmation flag, wrong mode or invalid local configuration. No completion should have been requested.
- Exit 1 indicates a failed integration or language check. A request may have been billed. No automatic retry or mock fallback occurs. Inspect the account usage before authorizing another run.

### Reading token usage

For a parsed completion, including one rejected for `finish_reason=length`, the CLI reports `prompt_tokens`, `completion_tokens`, `total_tokens` and `reasoning_tokens`. The last counter comes from `usage.completion_tokens_details.reasoning_tokens` in the [v2 response](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2). Reasoning tokens are included in the completion count. A positive count would indicate reported reasoning despite the explicit disable setting. A missing or invalid count appears as `unavailable`, distinct from a reported zero.

The earlier test with JSON `null` reported 1,023 reasoning tokens out of 1,024 completion tokens. For the controlled test with `"none"`, check for a complete reply and a reported zero reasoning tokens. If reasoning persists or the answer is still truncated, [Sarvam’s model table](https://docs.sarvam.ai/api/token-factory/models) lists `sarvam-105b-conversations` as an always-off reasoning alternative. Switching models would require a separate decision. The app never switches models or resubmits automatically.

Truncated answers still fail validation. No partial answer or reasoning text is printed.

### Diagnosing an HTTP failure

Read **RepSense HTTP** and **Upstream HTTP** separately. The first is the local FastAPI status. The second is the status received from the Sarvam endpoint, if a complete response was available. Earlier versions printed only the local status. An old 502 by itself cannot establish the upstream cause.

| RepSense HTTP | Upstream HTTP | Meaning |
| --- | --- | --- |
| 502 | 502 with `model_call_failed` | Sarvam reports it could not reach its model backend. A bare 502 without a structured code identifies an upstream gateway failure but cannot identify the failing service. |
| 502 | 400, 402, 404 or 503 | RepSense mapped another status to 502. Check the error code for request format, quota, model ID or provider availability. |
| 502 | 200 | RepSense rejected the completion. The diagnostic distinguishes malformed results, token truncation, filtering, empty output and privacy checks. |
| 502 | No complete response | The HTTP transport failed. No HTTP 502 was observed from Sarvam. |
| 502 | Unknown | RepSense handled an unexpected exception without a provider diagnostic. |
| 503 | 401, 403 or 429 | Access denied or provider limit. Check the code before any further attempt. |
| 504 | No complete response | The client timed out. Connection, read, write, pool and overall deadline failures are reported separately. |

The CLI displays only selected, bounded fields from the [v2 error object](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2). The request ID comes from `error.request_id` or a safe `x-request-id` header when present. Missing or unsafe fields appear as unavailable or redacted. Non-JSON bodies and raw exception messages are never printed. These diagnostics are private to this one-shot check. Browser responses remain generic.

If available, use the request ID and error code to correlate the failure with provider support. See [Sarvam troubleshooting](https://docs.sarvam.ai/api/getting-started/errors-troubleshooting). Never share headers, payloads, raw response bodies or key values.

## Optional live UI session

This is separate from the one-call test. Each submission can cost credits. Stop the mock API first. In a dedicated backend runtime with the key independently supplied, use the [FastAPI start command](../README.md) with `$env:REPSENSE_MODE = 'live'`. Launch the frontend in a different, clean terminal. Reload and confirm **Live · Sarvam 105B** before sending. Stop the live backend, close the secret-bearing session, restart the normal mock command and reload to restore **Mock mode**.
