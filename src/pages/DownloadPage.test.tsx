import { describe, expect, it } from 'vitest';
import { DEVICES, DOWNLOAD_URL, SECTIONS, TRADES } from '@/lib/downloadPageContent';
import { INFO_PAGES } from '@/lib/infoPages';

describe('/download content', () => {
  it('is no longer served by the generic info page', () => {
    expect(INFO_PAGES.some((p) => p.path === '/download')).toBe(false);
  });
  it('has unique ids and complete steps', () => {
    for (const list of [SECTIONS, DEVICES]) expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const d of DEVICES) expect(d.steps.length).toBeGreaterThanOrEqual(3);
    for (const t of TRADES) expect(t.capture.length).toBe(4);
    expect(DOWNLOAD_URL).toBe('https://vireek.com/download');
  });
});
