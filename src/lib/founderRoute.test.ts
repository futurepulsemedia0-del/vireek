import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Guards the "/founder returns 404" failure: the production worker only serves paths that are
// declared in src/App.tsx, and only prerenders/sitemaps paths listed in scripts/seo/routes.mjs.
const root = path.resolve(__dirname, '../..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');

describe('/founder is wired end to end', () => {
  it('has a lazy import and a <Route> in src/App.tsx', () => {
    const app = read('src/App.tsx');
    expect(app).toMatch(/import\('@\/pages\/FounderPage'\)/);
    expect(app).toMatch(/<Route\s+path="\/founder"\s+element=\{<FounderPage \/>\}\s*\/>/);
  });
  it('is listed for prerender + sitemap', () => {
    expect(read('scripts/seo/routes.mjs')).toMatch(/'\/founder'/);
    expect(read('src/lib/brand/endorsement.ts')).toMatch(/'\/founder'/);
  });
  it('is no longer rendered on the home page', () => {
    expect(read('src/pages/HomePage.tsx')).not.toMatch(/FounderNote/);
  });
});
