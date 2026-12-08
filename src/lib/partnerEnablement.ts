// Partner enablement checklist (docs/partners/enablement.md). Pure helpers, no I/O.
//
// Reuses the existing Academy tables; there is no new table and no new LMS:
//  - lesson completion  -> partner_academy_progress rows for PARTNER_LESSONS ids (derived, tracked by the Academy itself)
//  - certificate        -> partner_certifications (derived; the 80% bar is enforced server-side by record_partner_certification)
//  - self-reported items -> partner_academy_progress rows whose lesson_id starts with "enablement:"
//                           (the table's own-row insert/delete policies already allow this; nothing else reads those ids)
// Self-reported items are the partner's own statement. They never unlock anything and are not evidence of certification.

import { PARTNER_LESSONS } from './partnerAcademy';

export const ENABLEMENT_ID_PREFIX = 'enablement:';

export type EnablementKind = 'derived' | 'self';

export interface EnablementItemDef {
  id: string;
  kind: EnablementKind;
  title: string;
  detail: string;
}

/** Order is the order shown. Self-reported ids are stored with ENABLEMENT_ID_PREFIX, so rename with care. */
export const ENABLEMENT_ITEMS: readonly EnablementItemDef[] = [
  {
    id: 'lessons',
    kind: 'derived',
    title: 'Finish the academy lessons',
    detail: 'Tracked automatically from the Certification page.',
  },
  {
    id: 'certificate',
    kind: 'derived',
    title: 'Earn your partner certificate',
    detail: 'Tracked automatically once you pass the quiz.',
  },
  {
    id: 'resources-read',
    kind: 'self',
    title: 'Read the one-pager and the objection answers',
    detail: 'Both are on this page. Tick when done.',
  },
  {
    id: 'demo-rehearsed',
    kind: 'self',
    title: 'Run the demo once end to end with a colleague',
    detail: 'Tick when done. You report this yourself; Vireek does not verify it.',
  },
] as const;

export const SELF_ITEM_IDS: readonly string[] = ENABLEMENT_ITEMS.filter((i) => i.kind === 'self').map((i) => i.id);

export const toStoredId = (itemId: string): string => `${ENABLEMENT_ID_PREFIX}${itemId}`;

export interface EnablementItemState extends EnablementItemDef {
  done: boolean;
  /** Only for the 'lessons' item: "3 of 5". */
  progressLabel: string | null;
}

export interface EnablementProgress {
  items: EnablementItemState[];
  doneCount: number;
  totalCount: number;
  /** Whole percent, 0-100. */
  percent: number;
}

/**
 * @param storedLessonIds every lesson_id the partner has in partner_academy_progress (academy lessons and enablement rows mixed)
 * @param certified       whether a partner_certifications row exists for the partner
 */
export function computeEnablementProgress(storedLessonIds: Iterable<string>, certified: boolean): EnablementProgress {
  const stored = new Set(storedLessonIds);
  const lessonsDone = PARTNER_LESSONS.filter((l) => stored.has(l.id)).length;
  const allLessons = PARTNER_LESSONS.length > 0 && lessonsDone === PARTNER_LESSONS.length;

  const items: EnablementItemState[] = ENABLEMENT_ITEMS.map((def) => {
    if (def.id === 'lessons') {
      return { ...def, done: allLessons, progressLabel: `${lessonsDone} of ${PARTNER_LESSONS.length}` };
    }
    if (def.id === 'certificate') {
      return { ...def, done: certified === true, progressLabel: null };
    }
    return { ...def, done: stored.has(toStoredId(def.id)), progressLabel: null };
  });

  const doneCount = items.filter((i) => i.done).length;
  const totalCount = items.length;
  return { items, doneCount, totalCount, percent: totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100) };
}
