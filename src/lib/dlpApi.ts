// src/lib/dlpApi.ts
//
// Data-protection (DLP) settings: load/save the tenant policy and list recent detections.
// The server (set_dlp_policy) validates and normalises; the helpers here only shape UI input.

import { supabase } from '@/lib/supabase';
import {
  DLP_ACTIONS,
  DLP_CATEGORIES,
  DLP_SURFACES,
  RANK,
  normalizePolicy,
  type DlpPolicy,
  type DlpSurface,
  type DlpType,
} from '../../supabase/functions/_shared/dlp/policy';

export { DLP_ACTIONS, DLP_CATEGORIES, DLP_SURFACES, type DlpPolicy, type DlpSurface };

const COLUMN_RE = /^[a-z0-9_ .-]{1,64}$/;

/** "ssn, Tax_ID\nnotes" -> valid lower-cased unique names (max 50) + the names that were rejected. */
export function parseExemptColumns(text: string): { columns: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const invalid: string[] = [];
  for (const part of text.split(/[\n,]/)) {
    const name = part.trim().toLowerCase();
    if (!name) continue;
    if (!COLUMN_RE.test(name)) {
      if (invalid.length < 5) invalid.push(name.slice(0, 40));
      continue;
    }
    seen.add(name);
  }
  return { columns: [...seen].slice(0, 50), invalid };
}

/** True when `next` lets through anything `prev` caught, or switches scanning off. Drives the warning banner. */
export function isWeakening(prev: DlpPolicy, next: DlpPolicy): boolean {
  if (prev.enabled && !next.enabled) return true;
  if (!next.enabled) return false;
  for (const s of DLP_SURFACES) {
    for (const c of DLP_CATEGORIES) if (RANK[next.actions[s][c]] < RANK[prev.actions[s][c]]) return true;
  }
  return false;
}

export async function loadDlpPolicy(): Promise<DlpPolicy> {
  const { data, error } = await supabase.rpc('get_dlp_policy');
  if (error) throw new Error(error.message);
  return normalizePolicy(data);
}

export async function saveDlpPolicy(policy: DlpPolicy): Promise<DlpPolicy> {
  const { data, error } = await supabase.rpc('set_dlp_policy', { p_policy: policy });
  if (error) throw new Error(error.message);
  return normalizePolicy(data);
}

export interface DlpEventRow {
  id: string;
  createdAt: string;
  outcome: 'blocked' | 'masked' | 'detected';
  surface: DlpSurface;
  source: string;
  counts: Partial<Record<DlpType, number>>;
}

const OUTCOME: Record<string, DlpEventRow['outcome']> = { dlp_blocked: 'blocked', dlp_masked: 'masked', dlp_detected: 'detected' };

export function parseDlpEvents(rows: unknown): DlpEventRow[] {
  if (!Array.isArray(rows)) return [];
  const out: DlpEventRow[] = [];
  for (const r of rows as Array<Record<string, unknown>>) {
    const outcome = OUTCOME[String(r.action)];
    const meta = (r.metadata && typeof r.metadata === 'object' ? r.metadata : {}) as Record<string, unknown>;
    const surface = (DLP_SURFACES as readonly string[]).includes(String(meta.surface)) ? (meta.surface as DlpSurface) : null;
    if (!outcome || !surface) continue;
    const counts: DlpEventRow['counts'] = {};
    if (meta.counts && typeof meta.counts === 'object') {
      for (const [k, v] of Object.entries(meta.counts as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v)) counts[k as DlpType] = v;
    }
    out.push({ id: String(r.id), createdAt: String(r.created_at), outcome, surface, source: String(meta.source ?? '').slice(0, 80), counts });
  }
  return out;
}

export async function listDlpEvents(limit = 20): Promise<DlpEventRow[]> {
  const { data, error } = await supabase
    .from('audit_log')
    .select('id, action, metadata, created_at')
    .in('action', ['dlp_blocked', 'dlp_masked', 'dlp_detected'])
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return parseDlpEvents(data);
}
