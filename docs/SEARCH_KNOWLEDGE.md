# search_knowledge — answering from the business's own knowledge base

Voice tool `search_knowledge` (vapi-webhook) and the written-channel path read `knowledge_articles` through
`public.search_knowledge_articles(...)` (SECURITY INVOKER, hybrid lexical + semantic, fused with RRF).

## Audience contract (enforced in SQL)
| Article audience | Voice (`ai`) | Written (`customer`) | Staff tools (`team`) | `NULL` |
|---|---|---|---|---|
| all | yes | yes | yes | yes |
| ai ("Phone calls only") | yes | no | no | no |
| customer ("Customers only") | no | yes | no | no |
| team (internal) | no | no | yes | no |

Callers: vapi-webhook, `ai`; chat-widget-answer, dm-suggest, autoReply, whatsapp-webhook, `customer`;
live-copilot and the dashboard tester, `team`/`ai`.

## Answer tiers (`_shared/ai-core/epistemicBoundary.ts`)
- `confident`: strict lexical rank 1 agreed by semantic, or cosine >= 0.55, or (no embedding provider) strict lexical rank 1.
- `weak_match`: anything else, including every hit found only by the loose any-word query (`match_mode = 'lexical_loose'`).
- `no_coverage`: nothing found.
Voice states confident answers and hedges weak ones. Written channels send only confident answers, verbatim from the
article (`_shared/knowledge/answer.ts`); otherwise nothing is auto-sent and a human follows up. Weak and missing answers
are recorded in `knowledge_gaps`.

## Embeddings
`COHERE_API_KEY` enables semantic search; without it search is lexical-only. `COHERE_EMBED_MODEL` defaults to
`embed-english-v3.0`; for non-English businesses use `embed-multilingual-v3.0` (also 1024 dimensions). Vectors from a
different model are ignored by search and re-queued by `knowledge-embed` (200 per run) until re-embedded.
The lexical leg uses the `english` text-search configuration.

## Privileges
`record_knowledge_gap` and `touch_knowledge_articles`: authenticated (own account only) and service_role. `knowledge_requeue_model_mismatch`: service_role.
`anon` has no access to any of them.

## Tests
- `npx vitest run supabase/functions/_shared/knowledge supabase/functions/_shared/ai-core/epistemicBoundary.test.ts src/lib/searchKnowledgeMigration.test.ts`
- `supabase test db` (runs `supabase/tests/database/search_knowledge.test.sql`)
