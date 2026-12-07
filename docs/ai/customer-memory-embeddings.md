# Customer memory embeddings (pgvector)

Status: code + migration delivered, **flag OFF**. Verified on a local Postgres 16 + pgvector 0.6.0 only (not on the Supabase project).
Real-embedding quality: **NOT RUN** (no `COHERE_API_KEY` in the build environment) — run the eval below before enabling.

## What it does
- `customer_memory_embeddings` stores one 1024-dim vector per `customer_memory` row (same dimension as `site_kb_chunks`).
- `match_customer_memory(user, phone, embedding, model, k, min_sim)` returns the top-k memories of **one customer of one tenant**.
- **Existing feature using it:** `saveCustomerMemoryFact` (vapi-webhook, used by the `save_customer_memory` tool and post-call auto-extraction).
  Before inserting, a semantic near-duplicate check replaces/augments the old `ilike '%first 40 chars%'` check ("Prefers mornings" vs
  "Likes to be scheduled in the morning"). New rows get an embedding.
- Nothing changes while `CUSTOMER_MEMORY_EMBEDDINGS` is unset. Any failure (no key, timeout, provider error, wrong dimension) falls back to the old behaviour.

## Configuration (edge function `vapi-webhook`)
| Env | Default | Meaning |
|---|---|---|
| `CUSTOMER_MEMORY_EMBEDDINGS` | off | `on`/`true`/`1` enables embedding + semantic dedupe |
| `CUSTOMER_MEMORY_DEDUPE_THRESHOLD` | 0.95 | cosine similarity at/above which a new fact is dropped as a duplicate (0.5–1). **Provisional — tune with the eval.** |
| `CUSTOMER_MEMORY_EMBED_TIMEOUT_MS` | 1500 | embedding timeout inside a live call (200–10000) |
| `COHERE_API_KEY`, `COHERE_EMBED_MODEL` | existing | embedding provider (already used by the knowledge base) |

## Design decisions
1. **Exact per-customer search, not HNSW.** A customer has ≤ 20 memories (cap in vapi-webhook), so the function filters to that customer first
   (materialized CTE) and sorts exactly. HNSW post-filters by tenant and can return too few rows; it is only worthwhile for tenant-/network-wide
   similarity queries that do not exist yet. The HNSW index was added as requested but **costs ~7.8 KB/row (781 MB per 100k rows, measured)** and
   4 min 12 s to build 100k rows. `DROP INDEX customer_memory_embeddings_hnsw;` is safe until such a query exists. TODO(owner): decide.
2. **No denormalised tenant columns.** Tenant and phone come from the parent row via join, so they cannot disagree; deleting a memory (cap pruning,
   tenant deletion, erasure) cascades to the embedding.
3. **Tenant isolation:** RLS select policy mirrors `customer_memory` (`auth.uid() = user_id`); only the service role writes; the function is
   SECURITY INVOKER (an authenticated caller passing another tenant id gets nothing); anon cannot read or execute. Edge code passes the
   server-resolved `tenant.userId`, never caller input.
4. **Model is stored and filtered** (`p_model`) so vectors from different models are never compared.
5. **Dedupe drops data, so it is conservative.** A false positive loses a distinct fact ("Prefers mornings" vs "Prefers afternoons").

## Privacy / legal
- Fact text (≤ 300 chars, may contain names/addresses/health or access details) is sent to Cohere when the flag is on; the phone number is not.
- TODO(counsel): Cohere processing of end-customer data in the DPA / sub-processor list (`src/lib/subprocessors.ts` purpose text updated; region is `[VERIFY]`);
  whether embeddings are personal data; erasure handling (they are deleted with the memory row).
- Ownership register: `customer_memory_embeddings` added as `derived` (reviewed). Regenerate the markdown: `npm run data:register`.

## Verified (executed locally)
| Check | Result |
|---|---|
| Migration applies, re-applies (idempotent), on Postgres 16 + pgvector 0.6.0 | PASSED |
| pgTAP `customer_memory_embeddings.test.sql` (18 assertions: RLS, write lock-down, cross-tenant, model filter, ranking, cascade, anon) | PASSED 18/18 |
| Vitest `customer-memory/embeddings.test.ts` (12) and node:test eval metrics (4) | PASSED |
| `deno check` of the helper and of the exact wiring snippet against `SupabaseClient` | PASSED |
| `deno check` of the whole `vapi-webhook/index.ts` | BLOCKED — the uploaded snapshot has a syntax error in `_shared/fraud/guard.ts:101` (not part of this change) |
| Supabase `supabase test db` / real project | NOT RUN |

## Latency / size (synthetic, local, 100k random 1024-d vectors, 100 tenants × 100 customers × 10 facts)
| Measure | Value |
|---|---|
| `match_customer_memory`, 10 candidates, in-DB | 0.17 ms avg over 200 calls (first call 2.5 ms incl. plan) |
| Unfiltered HNSW top-5 (`ef_search` 40) | ~9 ms |
| HNSW recall@6 vs exact on **random** vectors | 0.217 — worst case (random high-dim data has no structure); real text embeddings are not measured. Another reason not to rely on HNSW for per-customer lookups |
| Table incl. TOAST / indexes (100k rows) | 541 MB / 785 MB (HNSW 781 MB) |
| Embedding call latency (Cohere) | NOT RUN — measure with the eval (`embedBatchLatencyMs`). Added to the tool call when enabled, bounded by the 1.5 s timeout |

Network/provider latency dominates: the feature adds up to `CUSTOMER_MEMORY_EMBED_TIMEOUT_MS` to `save_customer_memory`. If that is too slow for live calls,
move embedding after the response (follow-up, TODO(owner)).

## Cost model (fill in)
`monthly_cost = new_memory_facts_per_month × avg_tokens_per_fact × price_per_token`
- `avg_tokens_per_fact`: ≤ 300 chars ≈ ≤ 75 tokens (rule of thumb, 4 chars/token; measure with your provider).
- `price_per_token`: TODO(owner) take from your current Cohere plan; not looked up here.
- Dedupe makes one embedding call per candidate fact, whether or not it is kept. Storage ≈ 5.4 KB/row table + HNSW 7.8 KB/row if kept.

## Evaluation (small labeled set)
`eval/customer-memory/labeled-set.json`: 48 synthetic memories (6 customers), 32 queries (28 answerable, 4 not), 20 duplicate pairs incl. 10 hard negatives.
```bash
node scripts/eval/customer-memory-retrieval.mjs --provider lexical                  # offline baseline (no semantics)
COHERE_API_KEY=... node scripts/eval/customer-memory-retrieval.mjs --provider cohere --out eval/customer-memory/last-run.cohere.json
```
| Run | recall@1 | recall@3 | MRR | duplicates |
|---|---|---|---|---|
| lexical TF-IDF baseline (executed) | 0.393 | 0.643 | 0.555 | no safe threshold; treats "wants parts returned" / "does not want parts returned" as identical (similarity 1.0) |
| Cohere embeddings | NOT RUN | NOT RUN | NOT RUN | NOT RUN |

**Release gate before `CUSTOMER_MEMORY_EMBEDDINGS=on`:** run the Cohere eval; set `CUSTOMER_MEMORY_DEDUPE_THRESHOLD` to a value with 0 false positives on the hard negatives
(the script prints the lowest such threshold); if none exists, leave dedupe off. TODO(owner): extend the labeled set with real (consented, redacted) examples.

## Rollout / rollback
1. Apply the migration. 2. Deploy `vapi-webhook`. 3. Run the eval with a real key. 4. Set the env flag for one test tenant account, check `customer_memory_embeddings` rows appear
and duplicates are skipped. 5. Widen. Off-switch: unset the env var. Full rollback: `supabase/rollback/20290313000000_customer_memory_embeddings.rollback.sql` (deletes only derived data).

## Known limits
- Existing memories have no embedding until backfilled (TODO(owner): backfill job); they are still covered by the old text check.
- Check-then-insert is not atomic: two simultaneous near-identical facts can both be stored (harmless, pruned by the 20-row cap).
- Mid-call recall by meaning is not wired (it would add a tool and prompt-injection surface; `match_customer_memory` is ready for it). Open decision.
