# Sarvam integration decisions

The owner reports 140 points, 55/70 for products, eight approved products and ten approved Indian languages. The nine published paths at `f90e92e` include Token Factory embeddings. Phase 8 is local. Official approval is separate from live acceptance. Earlier 105B general coaching has owner-reported live evidence. No Phase 5–8 live verification is inferred. See [owner setup, spend limits and acceptance](PHASE_8.md).

## Costs and access

Check the [current rate card](https://docs.sarvam.ai/api/getting-started/pricing) and dashboard before any paid acceptance. Estimates use published pay-as-you-go rupee rates, excluding applicable taxes, plan discounts and rounding. Do not assume hackathon credits, rupees and separate platform allowances are interchangeable. The project-wide ceiling remains 1,100 credits. A 105B request with 500 input and 100 output tokens is about ₹0.0075 at ₹10/₹25 per million. A 500-character translation costs about ₹1 at ₹2 per thousand. No balance was queried.

## Eleven-product tracker

|Product|Local status|Official approval reported by owner|Verification still needed|
|---|---|---|---|
|Sarvam 105B|Implemented and offline verified, earlier general text live|Approved|Plan selection and summary|
|Prism|Implemented and offline verified|Approved|Check probabilities and refusals|
|Saaras|Implemented and offline verified|Approved|Live clip transcription|
|Bulbul|Implemented and offline verified|Approved|Speaker and language quality|
|Dictate|Implemented and offline verified|Approved|Reflection quality and consent|
|Mayura / Sarvam Translate|Implemented and offline verified|Approved|Check meaning, numbering and scripts|
|Document AI|Implemented and offline verified|Approved|Extract fidelity and retention discrepancy|
|Content Studio|Implemented and offline verified|Approved|Rights, signing, billing, export and listening|
|[Token Factory](https://docs.sarvam.ai/api/token-factory)|Published EmbeddingGemma 2 retrieval plus local [Gemma 4 31B](https://docs.sarvam.ai/api/token-factory/models/gemma-4-31b) independent plan review|Unconfirmed, five points missing|Confirm eligibility and verify both paths separately|
|[Voice Agents](https://docs.sarvam.ai/voice-agents/deploy/sdks/python)|SDK protocol bridge implemented locally, integration-ready with live access blocked|Unconfirmed|Entitlement, agent version, WSS host, retention and live conversation|
|[Indus Cowork](https://www.sarvam.ai/products/indus-cowork)|Local export, original manual package and unregistered connector tool only|Unconfirmed|Organizer eligibility, price and authorized Cowork run|

Approval of eight products does not explain why Token Factory received no points. [Managed Agents CLI](https://docs.sarvam.ai/managed-agents/cli/commands) expressly separates Cowork-built agents from Managed Agents. Neither a local file nor a proposed connector demonstrates a connected Cowork product. No additional points claimed.

## Published path details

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
|[Document AI](https://docs.sarvam.ai/api-reference/doc-ai/job/extract)|One confirmed sheet → structured Basic Extract → editable review → confirmed local weekly plan. About ₹1 per page.|Confirm account capabilities, retention discrepancy and real extraction fidelity.|
|[Content Studio](https://docs.sarvam.ai/creative/api/dubbing/overview)|Single-speaker original audio → preset voice dub → WAV export. Public API ₹40 per minute per target, under eight seconds here.|Confirm usage rights, billing pool, account access, signed storage host, voice, export and language quality. No owner media.|

## Phase 8 acceptance

Review [the new contracts, dashboard setup, blocker list and organizer questions](PHASE_8.md). No paid action, account connection, publication or scoring change is implied.
