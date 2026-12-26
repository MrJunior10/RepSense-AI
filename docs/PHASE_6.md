# RepSense · Phases 5 and 6 acceptance

Seven local integration paths are present. The owner reports three product approvals, ten Indian language approvals and 102 points. No new live result or award is assumed. The [integration tracker](SARVAM_PRODUCTS.md) separates these claims.

## Run the offline demo

Use PowerShell from the existing checkout. The commands assume free ports and already installed dependencies. Use separate terminals and a clean browser profile. No physical exercise, camera or microphone is needed.

```powershell
Set-Location 'D:\Downloads\repsense-ai\backend'
$env:REPSENSE_MODE = 'mock'
$env:REPSENSE_VOICE = 'on'
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

```powershell
Set-Location 'D:\Downloads\repsense-ai\frontend'
npm.cmd run dev
```

Open http://127.0.0.1:5173 and check **Mock mode**. Use the same host and port when reloading. All provider data in this walkthrough is simulated.

1. **My week → Edit preferences.** Set Build strength, Beginner, 15 minutes, Light dumbbells and Mon · Thu. Apply locally. Expect two sets of six, Monday mini squats and wall push-ups, Thursday heel raises and curls. Open preferences and use sample picks. The provider label should identify the sample.
2. **Translate plan.** Select Hindi and translate. Switch days. Verify English names, exact counts and timed warm-up and cool-down remain alongside the static Hindi cues. Hide translation.
3. **Find exercises.** Select Replace Wall push-up under Search scope. Try Alternatives to push-ups and Search library. Choose a result, dismiss it, then explicitly apply a swap. Review Monday. Only compatible replacements appear. Check search from AI Coach separately. It uses its own query field and does not submit a coaching question.
4. **Adapt workout.** Choose I don't have dumbbells, then Review change. Confirm only after checking the proposed movements. Check that no weights remain. Try a time request with 10 minutes. Dismiss, then request again and apply. Confirm the daily banner and Undo adjustment. Try a recovery day, check logging is paused, then undo. A safety example such as “I feel dizzy” should show caution without a change button. Unsupported text should request clarification. Wait for the local minute window to reset if needed.
5. **Manual activity.** In the disposable profile enter 12 test minutes, log once and check the current week and history. Confirm the one-entry-per-day guard. Select Save on this browser and reload. Remove the test entry with the trash control and Confirm. The chart should return to zero. Stop saving, confirm, then verify that reload restores defaults. Clear planner data removes the template and log. It leaves Journal intact.
6. **Journal.** Type a reflection. Try sample reflection, review it, Add to draft, edit it and choose Review entry. Only Confirm save writes an entry. The activity chart must stay unchanged. Save journal on this browser, reload, delete the entry and confirm. Test Clear journal and Confirm removal. Check that My week preferences survive journal deletion. Only use disposable test text.
7. **AI Coach and Live Training.** Check an editable sample transcript, a mock answer and the synthetic playback tone. Visit Live Training without starting the camera. Camera estimates remain Phase 4.1 and are unsuitable as a source of verified progress.
8. **Review.** Check keyboard operation, narrow screens, Indian scripts and reduced motion. My week → Request counts → Check counts reads only local counters. Leaving an unsaved draft clears it. Check browser storage for only deliberately saved planner and journal data.

## Provider boundary

|Local route|Contract|Requests per minute / live process ceiling|
|---|---|---|
|`POST /api/plan` and `POST /api/plan/translate`|[Phase 5](PHASE_5.md) preferences and cue translation. Four distinct eligible IDs in lower/upper pairs.|4 / 20 combined|
|`POST /api/exercises/search`|Mode, 1–200 character query, level, equipment, four plan IDs and optional replacement target. Up to five eligible ID results.|6 / 30|
|`POST /api/plan/adapt`|Mode and 1–200 character request. Returns intent, review status, optional time and selected option probability. Local safety responses bypass the provider allowance.|5 / 20|
|`POST /api/journal/dictate`|Live voice only. Same-origin canonical WAV, mode and language headers. Returns editable finished text only.|3 / 10|
|`POST /api/journal/sample`|Mock voice only, English fixture, no audio.|3 / min in mock|
|`GET /api/features/usage`|Local search, adaptation and dictation attempts, caps, cache state, validated input token and audio duration totals. No private text.|No provider call|

Each process has its own counters. Attempts include provider failures and may include searches resolved locally. Token and audio totals cover successfully parsed responses only. Restarts reset counters and the public index. These guards do not enforce the owner's overall 1,100-credit budget. Use one backend worker and verify actual cost in the dashboard.

All live requests use server-only subscription header authentication at fixed HTTPS destinations, without redirects, environment proxies or retries. The three added features use a four-second connect timeout, 12-second HTTP timeout, 15-second outbound deadline and 16-second route boundary including index wait. Responses are bounded at 400,000 bytes for vectors and 32,768 bytes for decisions and dictation. JSON input stays below the existing 8 KiB cap. Expected provider mode prevents a stale mock client from invoking a paid operation. The browser renders plain text and checks responses before changing state. Errors omit raw bodies and headers. A cancelled request can still incur a charge.

- **Discovery.** The [Embeddings API](https://docs.sarvam.ai/api/token-factory/embeddings-api) uses `POST /v2/embeddings` and [embeddinggemma-2](https://docs.sarvam.ai/api/token-factory/models/embeddinggemma-2). The cold batch combines eleven original indexed catalog documents and one query, with separate documented search prefixes. Subsequent searches embed one query. Validate model, cardinality, indices, 768 finite floats and approximate unit norm. Normalize and rank by cosine. Only public vectors are held in memory. The provider sees the query and public text, never the planner log. Level, equipment, replacement region and duplicate checks run locally. Mock ranking uses keyword overlap. Retrieval quality in each language remains unmeasured.
- **Adaptation.** [Prism](https://docs.sarvam.ai/api/token-factory/models/sarvam-prism) receives only the request as state plus a fixed eight-option [choice question](https://docs.sarvam.ai/api-reference/decisions/systemone). Validate the probability distribution and winning ID. The [Decisions guide](https://docs.sarvam.ai/api/token-factory/decisions-api) distinguishes top probability from confidence. Below 0.80, abstain. Safety probability of 0.10 or higher also blocks progression. These are conservative application policies without empirical validation. Local symptom terms prompt [general caution](https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/) and skip Prism. Detection is incomplete, particularly for paraphrases and mixed languages. Never use the tool to decide medical fitness. Time requires 10, 15 or 20 in digits plus English minute units. Weekly equipment removal and swaps change the template. Rest, easier, time and upper-body adjustments expire at local midnight or reload. Confirmation is always required. No follow-up LLM call.
- **Reflections.** The [Dictate clip endpoint](https://docs.sarvam.ai/api-reference/dictate/clip) receives multipart `POST /v2/dictate` with `dictate-v1`, explicit language (Odia `or-IN`), [clean style, context and vocabulary](https://docs.sarvam.ai/api/api-guides-tutorials/dictate/best-practices). The original 0.2–6 s, 16 kHz mono PCM limit stays in force. Changing language, cancellation, hiding the page or leaving releases recording state. Degraded or invalid replies are rejected. Raw audio and transcript are never persisted. The user checks the suggestion and edits the draft before saving. Notes are plain text only. No exercise statistics are inferred. The optional `repsense.reflections.v1` browser copy stores up to 100 dated entries of 1,200 characters each, with random local IDs. Browser storage is readable by anyone using that profile. Planner and journal storage require separate opt-ins and separate deletion. Use a single editing tab.

## Deferred live acceptance

The complete offline run passed 212 backend tests, 186 frontend tests and four existing vision harness checks. Ruff, dependency consistency, Biome, TypeScript and the Vite production build passed. The archived vision runner has one pre-existing informational Biome style suggestion. UI checks used jsdom, injected responses and mocked microphone primitives. Interactive visual, hardware, language quality and provider acceptance remain open.

No live calls are authorized by this checklist. After separate approval and a private budget check, the backend operator can use the existing [live setup](../README.md) and enable voice only for explicitly approved speech tests. Verify Live mode after reloading. Stop after any failed request, inspect usage and avoid automatic resubmission.

- Request one structured 105B plan. Review equipment, exercise choices and workload. Translate once and compare meaning, numbering and durations with English.
- Search once with a non-personal phrase. Verify eligible ranked results and the cache flag in local usage. A separately approved second query should use a smaller prompt. Review ranking manually.
- Request one simple Prism change and inspect its probability. Confirm nothing changed before approval. Check refusal behavior in mock mode first.
- For an approved Dictate check, cancel a recording before sending. Separately record a brief non-sensitive reflection, stop, explicitly Send clip, inspect spelling and numbers, edit, then decide whether to save. Keep audio and account details out of evidence. Check [existing voice acceptance](VOICE_ACCEPTANCE.md) separately for Saaras and Bulbul.
- Reconcile actual charges and obtain organizer confirmation independently for each product. No live verification, new submission, additional points or deployment is implied.
