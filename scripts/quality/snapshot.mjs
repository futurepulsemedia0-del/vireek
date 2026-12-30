// Usage: node scripts/quality/audit.mjs . --out quality-out && node scripts/quality/snapshot.mjs
import fs from 'node:fs';
const a = JSON.parse(fs.readFileSync('quality-out/audit.json', 'utf8'));
const files = {};
for (const line of fs.readFileSync('quality-out/top-offenders.csv', 'utf8').split('\n').slice(1)) {
  const m = /^(\w+),(\d+),"(.*)",(\d+)$/.exec(line);
  if (m && Number(m[2]) <= 10) (files[m[1]] ||= []).push([m[3].replace(/""/g, '"'), Number(m[4])]);
}
const metrics = {};
for (const [id, v] of Object.entries(a.metrics)) if (typeof v.value === 'number') metrics[id] = { value: v.value, estimated: v.status === 'INFERRED', files: files[id] ?? [] };
fs.mkdirSync('src/data', { recursive: true });
fs.writeFileSync('src/data/codeQualitySnapshot.json', JSON.stringify({ generatedAt: a.generatedAt, findings: a.findings.map((f) => ({ p: f.p, title: f.title, fix: f.sug })), metrics }) + '\n');
console.log(`snapshot: ${Object.keys(metrics).length} metrics`);
