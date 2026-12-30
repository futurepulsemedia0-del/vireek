import { describe, expect, it } from 'vitest';
import { DEPRECATIONS, LABS, labsProblem, normalizePath, redirectFor } from './governance';

describe('route governance', () => {
  it('has no invalid or expired Labs entry', () => {
    expect(LABS.map((e) => [e.slug, labsProblem(e)]).filter(([, p]) => p)).toEqual([]);
  });
  it('has no redirect chains', () => {
    const from = new Set(DEPRECATIONS.map((d) => d.from));
    expect(DEPRECATIONS.filter((d) => from.has(d.to))).toEqual([]);
  });
  it('redirects keeping query and hash', () => {
    expect(redirectFor('/dashboard/a', '?x=1', '#y', [{ from: '/dashboard/a', to: '/dashboard/b' }])).toBe('/dashboard/b?x=1#y');
  });
  it('removes identifiers', () => {
    expect(normalizePath('/dashboard/jobs/6f1c2a9e-1b2c-4d5e-8f90-123456789abc/')).toBe('/dashboard/jobs/:id');
    expect(normalizePath('/dashboard/hours-audit')).toBe('/dashboard/hours-audit');
  });
});
