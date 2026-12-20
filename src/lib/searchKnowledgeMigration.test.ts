import { describe, expect, it } from 'vitest';
import base from '../../supabase/migrations/20260921000000_advanced_knowledge_base.sql?raw';
import hardening from '../../supabase/migrations/20290404000000_search_knowledge_hardening.sql?raw';

/**
 * Contract tests for the search_knowledge hardening migration. They cannot run Postgres;
 * they pin the security-critical properties so a later edit cannot silently reopen them.
 * (supabase/tests/database/search_knowledge.test.sql executes them against a real database.)
 */
const fn = (sql: string, name: string) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${name}(`);
  expect(start).toBeGreaterThan(-1);
  return sql.slice(start, sql.indexOf('$$;', sql.indexOf('AS $$', start)) + 3);
};

describe('base migration', () => {
  it('does not call the STABLE array_to_string inside the generated column', () => {
    const col = base.slice(base.indexOf('search_vector tsvector GENERATED'), base.indexOf('CREATE INDEX IF NOT EXISTS idx_knowledge_articles_user'));
    expect(col).not.toContain('array_to_string');
    expect(col).toContain('public.knowledge_keywords_text(keywords)');
    expect(base).toMatch(/knowledge_keywords_text[\s\S]*?IMMUTABLE/);
  });
});

describe('record_knowledge_gap', () => {
  const body = fn(hardening, 'record_knowledge_gap');
  it('only lets a signed-in caller write to its own account', () => {
    expect(body).toContain('auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM public.get_account_owner_id()');
  });
  it('drops a call id that belongs to another tenant', () => {
    expect(body).toMatch(/c\.id = v_call_id AND c\.user_id = p_user_id/);
  });
  it('is not executable by PUBLIC or anon', () => {
    expect(hardening).toMatch(/REVOKE ALL ON FUNCTION public\.record_knowledge_gap\(uuid, text, text, uuid, text, numeric\) FROM PUBLIC, anon;/);
    expect(hardening).not.toMatch(/GRANT EXECUTE ON FUNCTION public\.record_knowledge_gap[^;]*\b(anon|PUBLIC)\b/);
  });
});

describe('touch_knowledge_articles', () => {
  it('is not executable by PUBLIC or anon', () => {
    expect(hardening).toMatch(/REVOKE ALL ON FUNCTION public\.touch_knowledge_articles\(uuid\[\]\) FROM PUBLIC, anon;/);
  });
});

describe('search_knowledge_articles', () => {
  const body = fn(hardening, 'search_knowledge_articles');
  it('stays SECURITY INVOKER so RLS keeps applying', () => {
    expect(body).not.toContain('SECURITY DEFINER');
  });
  it('fails closed on a NULL audience', () => {
    expect(body).toContain("(a.audience = 'all' OR a.audience = p_audience)");
    expect(body).not.toContain('p_audience IS NULL');
  });
  it('never returns unpublished or expired articles', () => {
    expect(body).toContain("a.status = 'published'");
    expect(body).toContain('a.expires_on >= CURRENT_DATE');
  });
  it('restricts semantic matches to vectors of the query model and clamps the limit', () => {
    expect(body).toContain('b.embedding_model = p_embedding_model');
    expect(body).toMatch(/LEAST\(COALESCE\(p_limit, 5\), 20\)/);
  });
  it('tags the any-word fallback so it can never be treated as confident', () => {
    expect(body).toContain("'lexical_loose'");
    expect(body).toContain('NOT EXISTS (SELECT 1 FROM lex_strict)');
  });
  it('is not executable by PUBLIC or anon', () => {
    expect(hardening).toMatch(/REVOKE ALL ON FUNCTION public\.search_knowledge_articles\([^)]*\) FROM PUBLIC, anon;/);
  });
});

describe('knowledge_requeue_model_mismatch', () => {
  it('is service_role only and bounded', () => {
    expect(hardening).toMatch(/REVOKE ALL ON FUNCTION public\.knowledge_requeue_model_mismatch\(text, uuid, integer\) FROM PUBLIC, anon, authenticated;/);
    expect(hardening).toMatch(/GRANT EXECUTE ON FUNCTION public\.knowledge_requeue_model_mismatch\(text, uuid, integer\) TO service_role;/);
    expect(fn(hardening, 'knowledge_requeue_model_mismatch')).toContain('LEAST(COALESCE(p_limit, 200), 1000)');
  });
});
