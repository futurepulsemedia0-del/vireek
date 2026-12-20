import { describe, expect, it } from 'vitest';
import ar from './ar/callRoutingRuntime.json';
import de from './de/callRoutingRuntime.json';
import en from './en/callRoutingRuntime.json';
import es from './es/callRoutingRuntime.json';
import fa from './fa/callRoutingRuntime.json';
import fr from './fr/callRoutingRuntime.json';
import hi from './hi/callRoutingRuntime.json';
import ja from './ja/callRoutingRuntime.json';
import zh from './zh/callRoutingRuntime.json';

type Tree = { [k: string]: string | Tree };
const flat = (o: Tree, p = ''): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((a, [k, v]) => (typeof v === 'string' ? { ...a, [`${p}${k}`]: v } : { ...a, ...flat(v, `${p}${k}.`) }), {});
const E = flat(en as Tree);
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(',');

describe('callRoutingRuntime locales', () => {
  for (const [name, bundle] of [['ar', ar], ['de', de], ['es', es], ['fa', fa], ['fr', fr], ['hi', hi], ['ja', ja], ['zh', zh]] as const) {
    const L = flat(bundle as Tree);
    it(`${name}: same keys as en`, () => {
      expect(Object.keys(L).sort()).toEqual(Object.keys(E).sort());
    });
    it(`${name}: no empty values and identical {{placeholders}}`, () => {
      for (const k of Object.keys(E)) {
        expect(L[k]?.trim().length, k).toBeGreaterThan(0);
        expect(placeholders(L[k]), k).toBe(placeholders(E[k]));
      }
    });
  }
  it('every key the UI requests exists in English', () => {
    const keys = [
      'status.title', 'status.loading', 'status.off', 'status.shadow', 'status.live', 'status.livePreai', 'status.stats', 'status.statsEmpty', 'status.statsErrors', 'status.statsError',
      'history.title', 'history.empty', 'history.error', 'history.retry', 'history.current', 'history.version', 'history.published', 'history.restoredFrom', 'history.restore',
      'rollback.title', 'rollback.description', 'rollback.confirm', 'rollback.working', 'rollback.done', 'rollback.conflict', 'rollback.invalid', 'rollback.forbidden', 'rollback.failed',
      'publish.dialog.off', 'publish.dialog.shadow', 'publish.dialog.live', 'publish.dialog.livePreai', 'publish.done.off', 'publish.done.shadow', 'publish.done.live', 'publish.done.livePreai',
    ];
    for (const k of keys) expect(E[k], k).toBeTruthy();
    expect(Object.keys(E).sort()).toEqual([...keys].sort());
  });
});
