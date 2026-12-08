import { describe, expect, it } from 'vitest';
import { PARTNER_LESSONS } from './partnerAcademy';
import { ENABLEMENT_ID_PREFIX, ENABLEMENT_ITEMS, SELF_ITEM_IDS, computeEnablementProgress, toStoredId } from './partnerEnablement';

const allLessonIds = PARTNER_LESSONS.map((l) => l.id);
const byId = (p: ReturnType<typeof computeEnablementProgress>, id: string) => p.items.find((i) => i.id === id)!;

describe('computeEnablementProgress', () => {
  it('starts at zero for a new partner', () => {
    const p = computeEnablementProgress([], false);
    expect(p.doneCount).toBe(0);
    expect(p.percent).toBe(0);
    expect(p.totalCount).toBe(ENABLEMENT_ITEMS.length);
    expect(byId(p, 'lessons').progressLabel).toBe(`0 of ${PARTNER_LESSONS.length}`);
  });

  it('derives the lessons item from academy rows: partial does not count, all does', () => {
    const partial = computeEnablementProgress(allLessonIds.slice(0, -1), false);
    expect(byId(partial, 'lessons').done).toBe(false);
    expect(byId(partial, 'lessons').progressLabel).toBe(`${allLessonIds.length - 1} of ${allLessonIds.length}`);
    expect(byId(computeEnablementProgress(allLessonIds, false), 'lessons').done).toBe(true);
  });

  it('derives the certificate item only from the certified flag, never from stored ids', () => {
    expect(byId(computeEnablementProgress([toStoredId('certificate'), 'certificate'], false), 'certificate').done).toBe(false);
    expect(byId(computeEnablementProgress([], true), 'certificate').done).toBe(true);
  });

  it('counts a self-reported item only with the exact prefixed id', () => {
    const id = SELF_ITEM_IDS[0];
    expect(byId(computeEnablementProgress([toStoredId(id)], false), id).done).toBe(true);
    expect(byId(computeEnablementProgress([id], false), id).done).toBe(false);
    expect(byId(computeEnablementProgress([`${ENABLEMENT_ID_PREFIX}${id}-x`], false), id).done).toBe(false);
  });

  it('ignores unknown enablement rows and cannot be inflated by them', () => {
    const p = computeEnablementProgress([`${ENABLEMENT_ID_PREFIX}made-up`, `${ENABLEMENT_ID_PREFIX}`], false);
    expect(p.doneCount).toBe(0);
  });

  it('does not let academy lesson ids satisfy self-reported items', () => {
    expect(computeEnablementProgress(allLessonIds, false).items.filter((i) => i.kind === 'self').every((i) => !i.done)).toBe(true);
  });

  it('reaches 100% only when every item is done', () => {
    const everything = [...allLessonIds, ...SELF_ITEM_IDS.map(toStoredId)];
    const full = computeEnablementProgress(everything, true);
    expect(full.percent).toBe(100);
    expect(full.doneCount).toBe(full.totalCount);
    expect(computeEnablementProgress(everything, false).percent).toBeLessThan(100);
  });

  it('keeps item ids unique and self ids free of the stored prefix', () => {
    const ids = ENABLEMENT_ITEMS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((i) => !i.startsWith(ENABLEMENT_ID_PREFIX))).toBe(true);
    // stored ids must stay clear of every academy lesson id
    expect(SELF_ITEM_IDS.map(toStoredId).some((s) => allLessonIds.includes(s))).toBe(false);
  });
});
