// Client API for Inspection Checklists (template builder + job checklist).
// Schema + RPCs: supabase/migrations/20290312000101_inspection_checklists.sql
// Pure rules: supabase/functions/_shared/inspection/checklistEngine.ts (shared with the
// inspection-reports edge function, so client and server can never disagree).
// The database re-validates every write; this file only talks to it and maps errors.

import { supabase } from '@/lib/supabase';
import type { UserPermissions } from '@/contexts/AuthContext';
import {
  LIMITS,
  PHOTO_RULES,
  PHOTO_RULE_LABEL,
  RESULT_ITEM_LABEL,
  cleanSchemaForSave,
  evaluateProgress,
  flattenItems,
  moveItem,
  photoRequired,
  slugify,
  takenIds,
  validateAnswer,
  validateSchema,
  type AnswerMap,
  type ChecklistItemDef,
  type ChecklistSchema,
  type ChecklistSection,
  type ItemAnswer,
  type ItemResult,
  type PhotoRule,
  type Progress,
} from '../../supabase/functions/_shared/inspection/checklistEngine';

export {
  LIMITS,
  PHOTO_RULES,
  PHOTO_RULE_LABEL,
  RESULT_ITEM_LABEL,
  cleanSchemaForSave,
  evaluateProgress,
  flattenItems,
  moveItem,
  photoRequired,
  slugify,
  takenIds,
  validateAnswer,
  validateSchema,
};
export type { AnswerMap, ChecklistItemDef, ChecklistSchema, ChecklistSection, ItemAnswer, ItemResult, PhotoRule, Progress };

export const EVIDENCE_BUCKET = 'job-evidence-photos';
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export const CHECKLIST_TRADES = [
  { value: '', label: 'Any trade' },
  { value: 'general', label: 'General' },
  { value: 'hvac', label: 'HVAC' },
  { value: 'plumbing', label: 'Plumbing' },
  { value: 'electrical', label: 'Electrical' },
] as const;

export interface ChecklistTemplate {
  id: string;
  user_id: string;
  name: string;
  trade: string | null;
  description: string | null;
  schema: ChecklistSchema;
  version: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface JobChecklist {
  id: string;
  job_id: string;
  template_id: string | null;
  template_name: string;
  template_version: number;
  trade: string | null;
  schema: ChecklistSchema;
  answers: AnswerMap;
  status: 'open' | 'completed';
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Same gate as the form builder and the database function can_manage_field_forms(). */
export function canManageChecklistTemplates(isOwner: boolean, permissions: UserPermissions): boolean {
  return isOwner || permissions.can_edit_business_profile === true;
}

/** Database errors are short machine tokens; show a sentence instead. */
export function checklistErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (raw.startsWith('forbidden')) return "You don't have permission to manage checklist templates.";
  if (raw.startsWith('duplicate_name')) return 'A template with this name already exists.';
  if (raw.startsWith('locked')) return 'This checklist is completed. Reopen it to make changes.';
  if (raw.startsWith('template_archived')) return 'This template is archived. Restore it before attaching it.';
  if (raw.startsWith('not_found')) return 'That item no longer exists. Refresh and try again.';
  if (raw.startsWith('incomplete')) return 'Answer every item and add the required photos before completing.';
  if (raw.startsWith('invalid:')) return raw.slice('invalid:'.length).trim() || 'Some of the values are not valid.';
  return 'Something went wrong. Please try again.';
}

function fail(error: unknown): never {
  throw new Error(checklistErrorMessage(error));
}

export async function listChecklistTemplates(): Promise<ChecklistTemplate[]> {
  const { data, error } = await supabase
    .from('inspection_checklist_templates')
    .select('id, user_id, name, trade, description, schema, version, is_active, created_at, updated_at')
    .order('name', { ascending: true })
    .limit(500);
  if (error) fail(error);
  return (data ?? []) as ChecklistTemplate[];
}

export interface SaveTemplateInput {
  id: string | null;
  name: string;
  trade: string;
  description: string;
  schema: ChecklistSchema;
  isActive: boolean;
}

export async function saveChecklistTemplate(input: SaveTemplateInput): Promise<ChecklistTemplate> {
  const schema = cleanSchemaForSave(input.schema);
  const problem = validateSchema(schema);
  if (problem) throw new Error(problem);
  const { data, error } = await supabase.rpc('save_inspection_checklist_template', {
    p_id: input.id,
    p_name: input.name.trim(),
    p_trade: input.trade || null,
    p_description: input.description.trim() || null,
    p_schema: schema,
    p_is_active: input.isActive,
  });
  if (error) fail(error);
  return data as ChecklistTemplate;
}

export async function deleteChecklistTemplate(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_inspection_checklist_template', { p_id: id });
  if (error) fail(error);
}

export async function listJobChecklists(jobId: string): Promise<JobChecklist[]> {
  const { data, error } = await supabase
    .from('job_inspection_checklists')
    .select('id, job_id, template_id, template_name, template_version, trade, schema, answers, status, completed_at, created_at, updated_at')
    .eq('job_id', jobId)
    .order('created_at', { ascending: true });
  if (error) fail(error);
  return (data ?? []) as JobChecklist[];
}

export async function attachChecklist(jobId: string, templateId: string): Promise<JobChecklist> {
  const { data, error } = await supabase.rpc('attach_job_inspection_checklist', { p_job_id: jobId, p_template_id: templateId });
  if (error) fail(error);
  return data as JobChecklist;
}

/** Sends only the changed items; `null` clears an item's answer. */
export async function saveChecklistAnswers(id: string, changes: Record<string, ItemAnswer | null>): Promise<JobChecklist> {
  const { data, error } = await supabase.rpc('save_job_inspection_answers', { p_id: id, p_answers: changes });
  if (error) fail(error);
  return data as JobChecklist;
}

export async function completeChecklist(id: string): Promise<JobChecklist> {
  const { data, error } = await supabase.rpc('complete_job_inspection_checklist', { p_id: id });
  if (error) fail(error);
  return data as JobChecklist;
}

export async function reopenChecklist(id: string): Promise<JobChecklist> {
  const { data, error } = await supabase.rpc('reopen_job_inspection_checklist', { p_id: id });
  if (error) fail(error);
  return data as JobChecklist;
}

/** Uploads one checklist photo into the caller's own folder (the only folder storage RLS allows). */
export async function uploadChecklistPhoto(userId: string, jobId: string, itemId: string, file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.');
  if (file.size > MAX_PHOTO_BYTES) throw new Error('That photo is larger than 10 MB.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg';
  const path = `${userId}/${jobId}/${itemId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw new Error('The photo could not be uploaded. Please try again.');
  return path;
}

export async function signedPhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  for (const row of data ?? []) if (row.signedUrl && row.path) out[row.path] = row.signedUrl;
  return out;
}

// ------------------------------------------------------------------
// Builder state helpers (pure)
// ------------------------------------------------------------------

export function emptySchema(): ChecklistSchema {
  return { sections: [{ id: 'section_1', title: 'General', items: [{ id: 'item_1', label: '', photo: 'never', allow_na: true }] }] };
}

export function addSection(schema: ChecklistSchema): ChecklistSchema {
  if (schema.sections.length >= LIMITS.maxSections) return schema;
  const taken = takenIds(schema);
  const id = slugify(`section_${schema.sections.length + 1}`, taken, 'section');
  taken.add(id);
  const itemId = slugify('item', taken, 'item');
  return { sections: [...schema.sections, { id, title: '', items: [{ id: itemId, label: '', photo: 'never', allow_na: true }] }] };
}

export function addItem(schema: ChecklistSchema, sectionId: string): ChecklistSchema {
  const total = flattenItems(schema).length;
  if (total >= LIMITS.maxItems) return schema;
  const taken = takenIds(schema);
  return {
    sections: schema.sections.map((s) =>
      s.id !== sectionId || s.items.length >= LIMITS.maxItemsPerSection
        ? s
        : { ...s, items: [...s.items, { id: slugify('item', taken, 'item'), label: '', photo: 'never', allow_na: true }] },
    ),
  };
}

export function updateSection(schema: ChecklistSchema, sectionId: string, patch: Partial<Pick<ChecklistSection, 'title'>>): ChecklistSchema {
  return { sections: schema.sections.map((s) => (s.id === sectionId ? { ...s, ...patch } : s)) };
}

export function updateItem(schema: ChecklistSchema, itemId: string, patch: Partial<Omit<ChecklistItemDef, 'id'>>): ChecklistSchema {
  return {
    sections: schema.sections.map((s) => ({ ...s, items: s.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) })),
  };
}

export function removeItem(schema: ChecklistSchema, itemId: string): ChecklistSchema {
  return { sections: schema.sections.map((s) => ({ ...s, items: s.items.filter((i) => i.id !== itemId) })) };
}

export function removeSection(schema: ChecklistSchema, sectionId: string): ChecklistSchema {
  return { sections: schema.sections.filter((s) => s.id !== sectionId) };
}

export function moveItemInSection(schema: ChecklistSchema, sectionId: string, itemId: string, delta: -1 | 1): ChecklistSchema {
  return {
    sections: schema.sections.map((s) => {
      if (s.id !== sectionId) return s;
      const from = s.items.findIndex((i) => i.id === itemId);
      return { ...s, items: moveItem(s.items, from, delta) };
    }),
  };
}

export function moveSectionBy(schema: ChecklistSchema, sectionId: string, delta: -1 | 1): ChecklistSchema {
  const from = schema.sections.findIndex((s) => s.id === sectionId);
  return { sections: moveItem(schema.sections, from, delta) };
}

/** A few trade-neutral, clearly-editable starting points. Content is intentionally generic: owners edit it. */
export function starterSchema(): ChecklistSchema {
  return {
    sections: [
      {
        id: 'arrival',
        title: 'Arrival & safety',
        items: [
          { id: 'work_area_safe', label: 'Work area is safe to enter', photo: 'on_fail', allow_na: false },
          { id: 'customer_greeted', label: 'Customer greeted and scope confirmed', photo: 'never', allow_na: true },
        ],
      },
      {
        id: 'findings',
        title: 'Findings',
        items: [
          { id: 'equipment_condition', label: 'Equipment condition', photo: 'always', allow_na: false },
          { id: 'visible_damage', label: 'No visible damage or leaks', photo: 'on_fail', allow_na: true },
        ],
      },
    ],
  };
}
