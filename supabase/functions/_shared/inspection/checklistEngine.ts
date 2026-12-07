// supabase/functions/_shared/inspection/checklistEngine.ts
//
// Pure, deterministic rules for Inspection Checklists (template builder ->
// attached to a job -> inspection report). No I/O, no clock reads, no imports
// that are not type-only, so it is shared by the dashboard client AND the
// inspection-reports edge function and is unit-tested with `node --test`.
//
// The database is authoritative: supabase/migrations/20290312000101_inspection_checklists.sql
// re-validates everything below (inspection_checklist_schema_error,
// save_job_inspection_answers, complete_job_inspection_checklist). These
// helpers only exist so the UI can explain problems early and the report
// compiler can read the stored shape. Keep both in step.
//
// Honesty rule (same as reportEngine): nothing here invents data. An item with
// no answer stays unanswered; a report built from an empty checklist is empty.

import type { ChecklistItem } from "./reportEngine.ts";

export type PhotoRule = "never" | "on_fail" | "always";
export type ItemResult = "pass" | "fail" | "na";

export interface ChecklistItemDef {
  id: string;
  label: string;
  photo: PhotoRule;
  allow_na: boolean;
}

export interface ChecklistSection {
  id: string;
  title: string;
  items: ChecklistItemDef[];
}

export interface ChecklistSchema {
  sections: ChecklistSection[];
}

export interface ItemAnswer {
  result: ItemResult;
  note?: string;
  photos?: string[];
  answered_at?: string;
  answered_by?: string;
}

export type AnswerMap = Record<string, ItemAnswer>;

export const LIMITS = {
  maxSections: 20,
  maxItemsPerSection: 60,
  maxItems: 150,
  titleLength: 120,
  labelLength: 200,
  noteLength: 500,
  maxPhotosPerItem: 10,
  nameLength: 120,
  descriptionLength: 500,
} as const;

export const ID_PATTERN = /^[a-z0-9_]{1,40}$/;
export const TRADE_PATTERN = /^[a-z0-9_-]{1,40}$/;

export const PHOTO_RULES: PhotoRule[] = ["never", "on_fail", "always"];

export const PHOTO_RULE_LABEL: Record<PhotoRule, string> = {
  never: "No photo needed",
  on_fail: "Photo required if it fails",
  always: "Photo always required",
};

export const RESULT_ITEM_LABEL: Record<ItemResult, string> = {
  pass: "Pass",
  fail: "Fail",
  na: "N/A",
};

export function isPhotoRule(v: unknown): v is PhotoRule {
  return v === "never" || v === "on_fail" || v === "always";
}

export function isItemResult(v: unknown): v is ItemResult {
  return v === "pass" || v === "fail" || v === "na";
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Mirrors inspection_checklist_schema_error(): null when valid, else a short message. */
export function validateSchema(schema: unknown): string | null {
  if (!isRecord(schema)) return "schema must be an object";
  const sections = schema.sections;
  if (!Array.isArray(sections)) return "schema.sections must be an array";
  if (sections.length < 1 || sections.length > LIMITS.maxSections) {
    return `a checklist needs between 1 and ${LIMITS.maxSections} sections`;
  }
  const seenSections = new Set<string>();
  const seenItems = new Set<string>();
  let total = 0;

  for (let s = 0; s < sections.length; s++) {
    const section = sections[s];
    if (!isRecord(section)) return `section ${s + 1} must be an object`;
    const sid = section.id;
    if (typeof sid !== "string" || !ID_PATTERN.test(sid)) return `section ${s + 1} has an invalid id`;
    if (seenSections.has(sid)) return `duplicate section id "${sid}"`;
    seenSections.add(sid);
    const title = typeof section.title === "string" ? section.title.trim() : "";
    if (title.length < 1 || title.length > LIMITS.titleLength) return `section "${sid}" needs a title (1-${LIMITS.titleLength} characters)`;
    const items = section.items;
    if (!Array.isArray(items) || items.length < 1 || items.length > LIMITS.maxItemsPerSection) {
      return `section "${sid}" needs between 1 and ${LIMITS.maxItemsPerSection} items`;
    }
    for (const item of items) {
      total += 1;
      if (total > LIMITS.maxItems) return `a checklist can have at most ${LIMITS.maxItems} items`;
      if (!isRecord(item)) return `an item in section "${sid}" must be an object`;
      const iid = item.id;
      if (typeof iid !== "string" || !ID_PATTERN.test(iid)) return `an item in section "${sid}" has an invalid id`;
      if (seenItems.has(iid)) return `duplicate item id "${iid}"`;
      seenItems.add(iid);
      const label = typeof item.label === "string" ? item.label.trim() : "";
      if (label.length < 1 || label.length > LIMITS.labelLength) return `item "${iid}" needs a label (1-${LIMITS.labelLength} characters)`;
      if (!isPhotoRule(item.photo)) return `item "${iid}" photo must be never, on_fail or always`;
      if (typeof item.allow_na !== "boolean") return `item "${iid}" allow_na must be true or false`;
    }
  }
  return null;
}

/** Flat, ordered list of items with their section attached. */
export function flattenItems(schema: ChecklistSchema): (ChecklistItemDef & { sectionId: string; sectionTitle: string })[] {
  const out: (ChecklistItemDef & { sectionId: string; sectionTitle: string })[] = [];
  for (const section of schema.sections ?? []) {
    for (const item of section.items ?? []) {
      out.push({ ...item, sectionId: section.id, sectionTitle: section.title });
    }
  }
  return out;
}

export function photoCount(answer: ItemAnswer | undefined): number {
  return Array.isArray(answer?.photos) ? answer!.photos!.length : 0;
}

/** Is a photo mandatory for this item given the CURRENT answer? */
export function photoRequired(item: Pick<ChecklistItemDef, "photo">, result: ItemResult | null | undefined): boolean {
  if (!result) return false;
  if (item.photo === "always") return result !== "na";
  if (item.photo === "on_fail") return result === "fail";
  return false;
}

export interface Progress {
  total: number;
  answered: number;
  passed: number;
  failed: number;
  na: number;
  unanswered: string[];
  missingPhoto: string[];
  /** true when complete_job_inspection_checklist() would accept it */
  complete: boolean;
  percent: number;
}

/** Mirrors the completion gate in complete_job_inspection_checklist(). */
export function evaluateProgress(schema: ChecklistSchema, answers: AnswerMap | null | undefined): Progress {
  const map = answers ?? {};
  const items = flattenItems(schema);
  const unanswered: string[] = [];
  const missingPhoto: string[] = [];
  let passed = 0;
  let failed = 0;
  let na = 0;
  for (const item of items) {
    const a = Object.prototype.hasOwnProperty.call(map, item.id) ? map[item.id] : undefined;
    if (!a || !isItemResult(a.result)) {
      unanswered.push(item.id);
      continue;
    }
    if (a.result === "pass") passed += 1;
    else if (a.result === "fail") failed += 1;
    else na += 1;
    if (photoRequired(item, a.result) && photoCount(a) === 0) missingPhoto.push(item.id);
  }
  const total = items.length;
  const answered = total - unanswered.length;
  return {
    total,
    answered,
    passed,
    failed,
    na,
    unanswered,
    missingPhoto,
    complete: total > 0 && unanswered.length === 0 && missingPhoto.length === 0,
    percent: total === 0 ? 0 : Math.round((answered / total) * 100),
  };
}

/** Client-side check of one answer before it is sent (the RPC re-validates). */
export function validateAnswer(item: ChecklistItemDef, answer: unknown): string | null {
  if (!isRecord(answer)) return "answer must be an object";
  if (!isItemResult(answer.result)) return "choose Pass, Fail or N/A";
  if (answer.result === "na" && !item.allow_na) return "N/A is not allowed for this item";
  if (answer.note !== undefined && answer.note !== null) {
    if (typeof answer.note !== "string" || answer.note.length > LIMITS.noteLength) return `note must be at most ${LIMITS.noteLength} characters`;
  }
  if (answer.photos !== undefined) {
    if (!Array.isArray(answer.photos) || answer.photos.length > LIMITS.maxPhotosPerItem) return `at most ${LIMITS.maxPhotosPerItem} photos per item`;
  }
  return null;
}

/** Same rule as isSafeStoragePath() in reportEngine, kept local to stay import-free at runtime. */
function safePath(p: unknown): p is string {
  if (typeof p !== "string") return false;
  const t = p.trim();
  if (!t || t.length > 300) return false;
  if (t.startsWith("/") || t.includes("..") || t.includes("\\") || /^[a-z]+:/i.test(t)) return false;
  return true;
}

export interface JobChecklistRow {
  id: string;
  template_name: string;
  schema: ChecklistSchema;
  answers: AnswerMap | null;
  status: "open" | "completed";
}

export interface ReportChecklistFeed {
  items: ChecklistItem[];
  /** photos attached to failed (or photo-required) items, with a human caption */
  photos: { bucket: "job-evidence-photos"; path: string; caption: string }[];
}

/**
 * Turns the job's attached checklists into the inspection-report snapshot.
 *  - done  = the item has an answer (N/A counts as handled).
 *  - result/section/note/photo_count are carried so the report can show findings.
 * Unanswered items stay `done: false`, which makes the suggested overall result
 * "attention" (see deriveOverallResult in reportEngine).
 */
export function buildReportFeed(rows: JobChecklistRow[], maxPhotos = 30): ReportChecklistFeed {
  const items: ChecklistItem[] = [];
  const photos: ReportChecklistFeed["photos"] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    if (validateSchema(row.schema) !== null) continue; // never trust a malformed snapshot
    const answers = row.answers ?? {};
    for (const item of flattenItems(row.schema)) {
      const a = Object.prototype.hasOwnProperty.call(answers, item.id) ? answers[item.id] : undefined;
      const answered = !!a && isItemResult(a.result);
      const note = typeof a?.note === "string" && a.note.trim() ? a.note.trim().slice(0, LIMITS.noteLength) : undefined;
      const entry: ChecklistItem = {
        label: item.label.slice(0, LIMITS.labelLength),
        done: answered,
        completed_at: answered && typeof a?.answered_at === "string" ? a.answered_at : null,
        section: item.sectionTitle,
        result: answered ? a!.result : null,
        photo_count: photoCount(a),
      };
      if (note) entry.note = note;
      items.push(entry);

      if (!answered) continue;
      const include = a!.result === "fail" || photoRequired(item, a!.result);
      if (!include) continue;
      for (const p of a!.photos ?? []) {
        if (photos.length >= maxPhotos) break;
        if (!safePath(p)) continue;
        const path = p.trim();
        if (seen.has(path)) continue;
        seen.add(path);
        const tag = a!.result === "fail" ? "Failed" : "Required";
        photos.push({ bucket: "job-evidence-photos", path, caption: `${item.sectionTitle} — ${item.label} (${tag})`.slice(0, 200) });
      }
    }
  }
  return { items, photos };
}

// ------------------------------------------------------------------
// Builder helpers (pure; used by the template builder UI)
// ------------------------------------------------------------------

export function slugify(text: string, taken: Set<string>, fallback: string): string {
  let base = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32)
    .replace(/_+$/g, "");
  if (!base) base = fallback;
  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const suffix = `_${n}`;
    const candidate = `${base.slice(0, 40 - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base.slice(0, 30)}_${taken.size + 1000}`;
}

/** Collects every section and item id so new ones never collide. */
export function takenIds(schema: ChecklistSchema): Set<string> {
  const ids = new Set<string>();
  for (const s of schema.sections) {
    ids.add(s.id);
    for (const i of s.items) ids.add(i.id);
  }
  return ids;
}

/**
 * Trims text fields and drops empty rows so the editor can keep half-typed
 * state. Returns what should be sent to save_inspection_checklist_template.
 */
export function cleanSchemaForSave(schema: ChecklistSchema): ChecklistSchema {
  return {
    sections: schema.sections
      .map((s) => ({
        id: s.id,
        title: s.title.trim(),
        items: s.items
          .map((i) => ({ id: i.id, label: i.label.trim(), photo: i.photo, allow_na: i.allow_na }))
          .filter((i) => i.label.length > 0),
      }))
      .filter((s) => s.items.length > 0 || s.title.length > 0)
      .filter((s) => s.items.length > 0),
  };
}

/** Item/section moves return new arrays (never mutate). */
export function moveItem<T>(list: T[], from: number, delta: -1 | 1): T[] {
  const to = from + delta;
  if (from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
