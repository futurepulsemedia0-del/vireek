// @vitest-environment node
// Guards the router's shape. A <Route> that loses its opening tag still parses, but React Router then throws on
// every URL (including /login, the destination of auth.vireek.com).
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const code = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
const file = ts.createSourceFile('App.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const tagOf = (node: ts.Node): string | null => {
  if (ts.isJsxElement(node)) return node.openingElement.tagName.getText(file);
  return ts.isJsxSelfClosingElement(node) ? node.tagName.getText(file) : null;
};

/** Children of <Routes>/<Route> that are not a route: stray text, or an element or expression of another kind. */
function strayChildren(node: ts.Node, found: string[] = []): string[] {
  if (ts.isJsxElement(node) && ['Routes', 'Route'].includes(tagOf(node) ?? '')) {
    for (const child of node.children) {
      if (ts.isJsxText(child)) {
        if (child.text.trim()) found.push(child.text.trim());
      } else if (ts.isJsxExpression(child)) {
        // Comments have no expression; conditional and mapped routes still contain "<Route".
        if (child.expression && !/<Route[\s>]/.test(child.getText(file))) found.push(child.getText(file));
      } else if (tagOf(child) !== 'Route') {
        found.push(child.getText(file).slice(0, 80));
      }
    }
  }
  ts.forEachChild(node, (child) => void strayChildren(child, found));
  return found;
}

describe('App router', () => {
  it('has no syntax errors', () => {
    const { diagnostics } = ts.transpileModule(code, {
      reportDiagnostics: true,
      fileName: 'App.tsx',
      compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022 },
    });
    expect(diagnostics).toEqual([]);
  });

  it('has only routes inside <Routes>', () => {
    expect(strayChildren(file)).toEqual([]);
  });
});
