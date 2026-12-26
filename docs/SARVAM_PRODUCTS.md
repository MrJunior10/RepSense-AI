# Sarvam integration decisions

Nine product paths implemented locally with offline tests. The owner reports three product approvals, ten language approvals and 102 points. Only general 105B coaching has owner-reported live evidence here. The new paths await live acceptance and organizer decisions. See the [Phases 5–7 checklist](PHASE_7.md).

## Costs and access

Check the [current rate card](https://docs.sarvam.ai/api/getting-started/pricing) and dashboard before any paid acceptance. Estimates use published pay-as-you-go rupee rates, excluding applicable taxes, plan discounts and rounding. Do not assume hackathon credits, rupees and separate platform allowances are interchangeable. The project-wide ceiling remains 1,100 credits. A 105B request with 500 input and 100 output tokens is about ₹0.0075 at ₹10/₹25 per million. A 500-character translation costs about ₹1 at ₹2 per thousand. No balance was queried.

## Implemented product paths

|Product|Use and evidence|Still pending|
|---|---|---|
|[Sarvam 105B](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2)|General and summary coaching plus constrained plan selection. Owner previously checked Hindi and Bengali general text.|Live summary and weekly selections.|
|Saaras|Explicit short speech input and allowlisted commands. Injected HTTP and recording tests.|Live speech review.|
|Bulbul|Explicit playback of answers and selected workout cues. Mock audio is synthetic.|Live speaker and language review.|
|[Sarvam Translate](https://docs.sarvam.ai/api-reference/text/translate-text)|Approved English planner cues, separate from exercise quantities. Offline HTTP checks and a labeled Hindi sample.|Verify target scripts, meaning and retention of line markers.|
|[Token Factory embeddings](https://docs.sarvam.ai/api/token-factory/embeddings-api)|`embeddinggemma-2` ranks public moves for a query. Eligibility is deterministic. Tests use controlled vectors. At ₹2 per million input tokens, 1,000 tokens would cost about ₹0.002.|Confirm ranking on real queries, caching, price and separate eligibility from 105B.|
|[Prism](https://docs.sarvam.ai/api/token-factory/decisions-api)|Typed modification choice and a review step. ₹4 per million input tokens gives about ₹0.002 for 500 tokens.|Check real classification quality, probabilities, refusal cases and eligibility.|
|[Dictate](https://docs.sarvam.ai/api-reference/dictate/clip)|Short journal clip with context and vocabulary. Separate editable suggestion. Six seconds about ₹0.05 before any rounding at ₹0.50/min.|Check account access, script quality, corrections and eligibility separately from Saaras.|

## New offline implementations

|Product|Workflow and public API estimate|Still pending|
|---|---|---|
|[Document AI](https://docs.sarvam.ai/api-reference/doc-ai/job/extract)|One confirmed sheet → structured Basic Extract → editable review → confirmed local weekly plan. About ₹1 per page.|Confirm account capabilities, retention discrepancy, real extraction fidelity and organizer eligibility for Extract.|
|[Content Studio](https://docs.sarvam.ai/creative/api/dubbing/overview)|Single-speaker original audio → preset voice dub → WAV export. Public API ₹40 per minute per target, under eight seconds here.|Confirm usage rights, billing pool, account access, signed storage host, voice, export and language quality. No owner media.|

## Two remaining proposals

Account access and event eligibility need owner or organizer confirmation. No external workspaces, credentials or platform actions were used.

|Product and use|Platform, access and indicative cost|Frontend and backend|Offline proof → owner-approved live acceptance and eligibility risk|
|---|---|---|---|
|[Cowork and Managed Agents](https://docs.sarvam.ai/managed-agents/features/schedules) · optional weekly recap and multilingual editorial review|The earlier Cowork guide redirected. Sarvam documents Managed Agents with a [server-side bearer credential](https://docs.sarvam.ai/managed-agents/authentication), authorized workspace, agent and channel. Scheduling uses `POST https://chat.sarvamclaw.sarvam.ai/v2/crons`. No verified Cowork unit price or confirmed product equivalence.|Only consider a paused workflow after consent. Preview a deliberately selected weekly aggregate or public catalog excerpt. No raw journal, media, private dataset or automatic export. Require review before sharing.|Test fixture recaps, consent cancellation and paused schedules. Confirm Cowork entitlement, retention, cap and organizer mapping first. If approved, check one manually triggered private draft and its deletion.|
|[Voice Agents](https://docs.sarvam.ai/voice-agents/deploy/sdks/web) · supervised check-in|Committed version, organization, workspace, app, account allowance and backend signer.|SDK supports proxy signing. Preserve self-only networking with a reviewed session relay. Separate microphone consent, hard time cap, immediate stop.|Verify entitlement, streaming terms, retention, permitted relay and price. No integration implemented.|

Organizer clarification is required before counting [Managed Agents](https://docs.sarvam.ai/managed-agents/overview) as Cowork. See the [proposed Phase 8 gates](PHASE_7.md#phase-8-proposal-only).
