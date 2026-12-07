/*
  # Customer memory: semantic embeddings + tenant-safe retrieval (pgvector)

  Adds semantic search over `customer_memory` (durable per-customer facts the AI learns from calls).

  1. Extension `vector` (already created by 20280401000000_site_assistant_knowledge.sql; idempotent here).
  2. `customer_memory_embeddings`  one 1024-dim embedding per memory row (Cohere embed-*-v3.0 = 1024 dims,
     same dimension as `site_kb_chunks`). No denormalised tenant columns: tenant and phone always come from
     the parent `customer_memory` row, so they cannot disagree. Deleting a memory (the 20-per-customer cap, a
     tenant deletion, GDPR erasure) cascades to its embedding.
  3. RLS: the owner can read their own embeddings (same rule as `customer_memory`); only the service role writes.
  4. HNSW index (cosine). NOTE: the per-customer lookup below touches at most ~20 rows, so the planner correctly
     prefers the btree lookup + exact sort. The HNSW index is for tenant-/network-wide similarity queries; drop it
     if you never run those (it costs write time and ~8 KB per row: measured 781 MB for 100k rows).
  5. `match_customer_memory()`  per-customer top-k by cosine similarity, filtered by embedding model.

  Rollout: nothing reads these objects until the edge function flag CUSTOMER_MEMORY_EMBEDDINGS=on is set.
  Rollback: supabase/rollback/20290313000000_customer_memory_embeddings.rollback.sql
  NOT LIVE-VERIFIED against the production database; verified on a local Postgres 16 + pgvector 0.6.0 (see docs/ai/customer-memory-embeddings.md).
*/

create extension if not exists vector with schema extensions;

-- Resolve the `vector` type and operators whether the extension lives in `extensions` (Supabase) or `public`.
set search_path = public, extensions;

create table if not exists public.customer_memory_embeddings (
  memory_id    uuid primary key references public.customer_memory(id) on delete cascade,
  model        text not null check (char_length(model) between 1 and 80),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),   -- sha256 of the embedded fact text
  embedding    vector(1024) not null,
  created_at   timestamptz not null default now()
);

comment on table public.customer_memory_embeddings is
  'Semantic embeddings of customer_memory.fact. Derived data: written only by the service role; rows vanish with their memory.';

create index if not exists customer_memory_embeddings_hnsw
  on public.customer_memory_embeddings using hnsw (embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

alter table public.customer_memory_embeddings enable row level security;

drop policy if exists "Owners read their own customer memory embeddings" on public.customer_memory_embeddings;
create policy "Owners read their own customer memory embeddings"
  on public.customer_memory_embeddings for select
  to authenticated
  using (
    exists (
      select 1 from public.customer_memory m
      where m.id = customer_memory_embeddings.memory_id
        and m.user_id = (select auth.uid())
    )
  );
-- No insert/update/delete policy: only the service role (edge function) writes.

revoke all on public.customer_memory_embeddings from anon, authenticated;
grant select on public.customer_memory_embeddings to authenticated;

-- ---------------------------------------------------------------------------
-- Retrieval. SECURITY INVOKER on purpose: for `authenticated` callers RLS on both tables still applies, so
-- passing another tenant's p_user_id returns nothing. The service role (edge function) bypasses RLS and MUST pass
-- the tenant id it resolved server-side (tenant.userId), never a value taken from the caller.
-- The materialized CTE forces "filter to this customer first, then exact-sort", so results never depend on the
-- approximate HNSW scan (which would post-filter by tenant and could return too few rows).
-- ---------------------------------------------------------------------------
create or replace function public.match_customer_memory(
  p_user_id        uuid,
  p_customer_phone text,
  p_query_embedding vector(1024),
  p_model          text,
  p_match_count    integer default 5,
  p_min_similarity double precision default 0.30
)
returns table (
  memory_id  uuid,
  fact       text,
  category   text,
  similarity double precision,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public, extensions, pg_temp
as $$
  with cand as materialized (
    select m.id, m.fact, m.category, m.created_at
    from public.customer_memory m
    where m.user_id = p_user_id
      and m.customer_phone = p_customer_phone
    order by m.created_at desc
    limit 200
  )
  select c.id,
         c.fact,
         c.category,
         1 - (e.embedding <=> p_query_embedding) as similarity,
         c.created_at
  from cand c
  join public.customer_memory_embeddings e on e.memory_id = c.id
  where e.model = p_model
    and p_query_embedding is not null
    and 1 - (e.embedding <=> p_query_embedding) >= p_min_similarity
  order by e.embedding <=> p_query_embedding
  limit least(greatest(coalesce(p_match_count, 5), 1), 50);
$$;

revoke all on function public.match_customer_memory(uuid, text, vector, text, integer, double precision) from public, anon;
grant execute on function public.match_customer_memory(uuid, text, vector, text, integer, double precision) to authenticated, service_role;
