# Sarvam integration decisions

Phase 10 is local, based on the owner’s `e67037a` checkpoint. The last owner report was 140 points, 55/70 for products, eight approved products and ten approved Indian languages. No new account checks or points are claimed. See [operator setup and remaining gates](PHASE_10.md). All Phase 10 acceptance evidence is offline.

## Costs and access

Check the [current rate card](https://docs.sarvam.ai/api/getting-started/pricing) and dashboard before any paid acceptance. Estimates use published pay-as-you-go rupee rates, excluding applicable taxes, plan discounts and rounding. Do not assume hackathon credits, rupees and separate platform allowances are interchangeable. The project-wide ceiling remains 1,100 credits. A 105B request with 500 input and 100 output tokens is about ₹0.0075 at ₹10/₹25 per million. A 500-character translation costs about ₹1 at ₹2 per thousand. No balance was queried.

## Eleven-product tracker

|Product|Local status|Official approval reported by owner|Verification still needed|
|---|---|---|---|
|Sarvam 105B|Owner verified planning and multilingual coaching, including Phase 9.1 follow-ups.|Approved|Automatic voice, new guardrails and session summary|
|Prism|Owner verified adaptation, including one 94.8% classification|Approved|Broader ambiguity and refusal cases|
|Saaras|Owner verified English and Bengali recognition|Approved|Consented discussion clips on the separate bounded route, accents and turn boundaries|
|Bulbul|Owner heard English and Bengali synthesis and generated three English Shubh lessons. Pinned files verified locally.|Approved|Per-turn playback in the new UI|
|Dictate|Owner verified editable journal transcription|Approved|Additional speakers and scripts|
|Mayura / Sarvam Translate|Owner verified Bengali cues, names and targets|Approved|Other languages and larger samples|
|Document AI|Owner verified extraction of four exercises in the fictional PDF|Approved|Compare every numerical field and confirm retention|
|Content Studio|Earlier Hindi wall push-up dub failed. Offline lifecycle fixtures passed. New Bulbul input untried.|Approved|Establish the failed stage, check access, signed storage and actual export|
|[Token Factory](https://docs.sarvam.ai/api/token-factory)|Owner verified both EmbeddingGemma 2 retrieval and [Gemma 4 31B](https://docs.sarvam.ai/api/token-factory/models/gemma-4-31b) review|Unconfirmed|Organizer scoring and eligibility, broader retrieval and review quality|
|[Voice Agents](https://docs.sarvam.ai/voice-agents/deploy/sdks/python)|Separate Companion rehearsal. SDK protocol, transcript interruption and version gate tested offline|Unconfirmed|Entitlement, agent version, WSS host, retention and live conversation|
|[Indus Cowork](https://www.sarvam.ai/products/indus-cowork)|Local export, private skill and unmounted MCP subset verified with fictional data|Unconfirmed|Organizer eligibility, protocol and identity compatibility, private host approval and authorized Cowork test|

Approval of eight products does not explain why Token Factory received no points. [Managed Agents CLI](https://docs.sarvam.ai/managed-agents/cli/commands) expressly separates Cowork-built agents from Managed Agents. Neither a local file nor a proposed connector demonstrates a connected Cowork product. No additional points claimed.

## Path details and additional coverage

|Product|Use and evidence|Still pending|
|---|---|---|
|[Sarvam 105B](https://docs.sarvam.ai/api-reference/chat/chat-completions-v2)|General and summary coaching plus constrained plan selection. Owner previously checked Hindi and Bengali general text.|Live summary and hands-free continuity.|
|Saaras|Explicit short speech input and allowlisted commands. Injected HTTP and recording tests.|Follow-up capture and transfer.|
|Bulbul|Explicit playback of answers and selected workout cues. Mock audio is synthetic.|Per-message playback.|
|[Sarvam Translate](https://docs.sarvam.ai/api-reference/text/translate-text)|Approved English planner cues, separate from exercise quantities. Offline HTTP checks and a labeled Hindi sample.|Verify target scripts, meaning and retention of line markers.|
|[Token Factory embeddings](https://docs.sarvam.ai/api/token-factory/embeddings-api)|`embeddinggemma-2` ranks public moves for a query. Eligibility is deterministic. Tests use controlled vectors. At ₹2 per million input tokens, 1,000 tokens would cost about ₹0.002.|Confirm ranking on real queries, caching, price and separate eligibility from 105B.|
|[Prism](https://docs.sarvam.ai/api/token-factory/decisions-api)|Typed modification choice and a review step. ₹4 per million input tokens gives about ₹0.002 for 500 tokens.|Check real classification quality, probabilities, refusal cases and eligibility.|
|[Dictate](https://docs.sarvam.ai/api-reference/dictate/clip)|Short journal clip with context and vocabulary. Separate editable suggestion. Six seconds about ₹0.05 before any rounding at ₹0.50/min.|Check account access, script quality, corrections and eligibility separately from Saaras.|

## Document and dubbing paths

|Product|Workflow and public API estimate|Still pending|
|---|---|---|
|[Document AI](https://docs.sarvam.ai/api-reference/doc-ai/job/extract)|One confirmed sheet → structured Basic Extract → editable review → confirmed local weekly plan. About ₹1 per page.|Verify numerical fields and clarify retention.|
|[Content Studio](https://docs.sarvam.ai/creative/api/dubbing/overview)|Single-speaker original audio → preset voice dub → WAV export. Public API ₹40 per minute per target, under eight seconds here.|Confirm usage rights, billing pool, account access, signed storage host, voice, export and language quality. No owner media.|

## Phase 8 acceptance

Review [the new contracts, dashboard setup, blocker list and organizer questions](PHASE_8.md). No paid action, account connection, publication or scoring change is implied.
