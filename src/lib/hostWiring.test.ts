// src/lib/hostWiring.test.ts
// Guards the two ways a subdomain page can be silently disconnected.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEnabledHosts } from './hosts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('host wiring', () => {
  it('renders every *HostGate component in App.tsx', () => {
    const app = read('src/App.tsx');
    const gates = [...readdirSync(resolve(process.cwd(), 'src/components')), 'SupportHostGate.tsx']
      .filter((file) => file.endsWith('HostGate.tsx') && file !== 'HostGate.tsx')
      .map((file) => file.replace('.tsx', ''));
    expect(gates.filter((name) => !app.includes(`<${name}>`))).toEqual([]);
  });

  it('knows every host id that cf-build.sh enables', () => {
    const ids = /VITE_ENABLED_HOSTS:-([^}]+)\}/.exec(read('cf-build.sh'))?.[1].split(',') ?? [];
    const known = parseEnabledHosts(ids.join(','));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !known.has(id as never))).toEqual([]);
  });
});
