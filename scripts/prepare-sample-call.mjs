#!/usr/bin/env node
/**
 * Turns a REAL, consented call recording into everything the homepage "Sample call" section needs:
 *   - public/audio/sarah-sample-call.m4a   (AAC, mono, 64 kbps, loudness-normalised, fast-start)
 *   - public/audio/sarah-sample-call.ogg   (Opus, mono, 32 kbps; skipped with a warning if ffmpeg lacks libopus)
 *   - src/lib/sarahSampleCall.data.ts      (duration, waveform peaks, timed transcript, consent flag)
 *
 * Usage:
 *   node scripts/prepare-sample-call.mjs <recording> --transcript <file.txt> --recorded YYYY-MM-DD --consent
 *
 * Transcript file, one spoken turn per line, copied word for word from the recording:
 *   [0:02] Sarah: Thanks for calling ...
 *   [0:09] Caller: Hi, my furnace ...
 *   (blank lines and lines starting with # are ignored; times are m:ss, m:ss.s or h:mm:ss)
 *
 * The script does NOT edit the audio (no cuts, no denoise). It refuses to run without --consent: pass it only when
 * every voice on the recording agreed to publication. Requires ffmpeg and ffprobe on PATH.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const PEAK_BARS = 96;
const OUT_DIR = resolve(process.cwd(), 'public/audio');
const NAME = 'sarah-sample-call';
const DATA_FILE = resolve(process.cwd(), 'src/lib/sarahSampleCall.data.ts');

const fail = (msg) => {
  console.error(`\nERROR: ${msg}\n`);
  process.exit(1);
};

function parseArgs(argv) {
  const out = { input: '', transcript: '', recorded: '', consent: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--transcript') out.transcript = argv[++i] ?? '';
    else if (a === '--recorded') out.recorded = argv[++i] ?? '';
    else if (a === '--consent') out.consent = true;
    else if (a.startsWith('--')) fail(`Unknown option ${a}`);
    else if (!out.input) out.input = a;
    else fail(`Unexpected argument ${a}`);
  }
  return out;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: opts.binary ? 'buffer' : 'utf8', maxBuffer: 512 * 1024 * 1024 });
  if (r.error) fail(`${cmd} is not available: ${r.error.message}`);
  return r;
}

function clock(totalSeconds) {
  const s = Math.floor(totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function parseTranscript(text) {
  const lines = [];
  const re = /^\[(\d+):(\d{2})(?::(\d{2}))?(?:\.(\d+))?\]\s*(Sarah|Caller)\s*:\s*(.+)$/i;
  text.split(/\r?\n/).forEach((raw, idx) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const m = re.exec(line);
    if (!m) fail(`Transcript line ${idx + 1} is not in the form "[m:ss] Sarah: text": ${line.slice(0, 80)}`);
    const [, a, b, c, frac, who, body] = m;
    const start = c !== undefined ? Number(a) * 3600 + Number(b) * 60 + Number(c) : Number(a) * 60 + Number(b);
    const startFull = start + (frac ? Number(`0.${frac}`) : 0);
    lines.push({ who: who[0].toUpperCase() + who.slice(1).toLowerCase(), text: body.trim(), start: Math.round(startFull * 10) / 10 });
  });
  return lines;
}

const args = parseArgs(process.argv.slice(2));
if (!args.input || !args.transcript || !args.recorded) {
  fail('Usage: node scripts/prepare-sample-call.mjs <recording> --transcript <file.txt> --recorded YYYY-MM-DD --consent');
}
if (!args.consent) {
  fail('Refusing to publish without --consent. Pass it only if every voice on the recording agreed to its publication.');
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(args.recorded) || Number.isNaN(Date.parse(args.recorded))) fail('--recorded must be a valid YYYY-MM-DD date');
if (Date.parse(args.recorded) > Date.now() + 86_400_000) fail('--recorded is in the future');

if (run('ffmpeg', ['-version']).status !== 0 || run('ffprobe', ['-version']).status !== 0) fail('ffmpeg and ffprobe must be installed and on PATH');

mkdirSync(OUT_DIR, { recursive: true });
const m4a = resolve(OUT_DIR, `${NAME}.m4a`);
const ogg = resolve(OUT_DIR, `${NAME}.ogg`);
const FILTER = 'loudnorm=I=-16:TP=-1.5:LRA=11';

let r = run('ffmpeg', ['-y', '-v', 'error', '-i', args.input, '-vn', '-ac', '1', '-ar', '44100', '-af', FILTER, '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', m4a]);
if (r.status !== 0) fail(`ffmpeg could not convert the recording:\n${r.stderr}`);

let hasOgg = true;
r = run('ffmpeg', ['-y', '-v', 'error', '-i', args.input, '-vn', '-ac', '1', '-ar', '48000', '-af', FILTER, '-c:a', 'libopus', '-b:a', '32k', ogg]);
if (r.status !== 0) {
  hasOgg = false;
  console.warn('WARN: libopus not available; skipping the .ogg alternative (the .m4a alone is fine).');
}

r = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', m4a]);
const durationSeconds = Math.round(Number.parseFloat(String(r.stdout).trim()));
if (!Number.isFinite(durationSeconds)) fail('Could not read the audio duration');
if (durationSeconds < 10 || durationSeconds > 300) fail(`The clip is ${durationSeconds}s. A sample call should be between 10 s and 5 min.`);

// Waveform: RMS per bucket of the real decoded audio, sqrt-compressed so quiet speech stays visible.
r = run('ffmpeg', ['-v', 'error', '-i', m4a, '-f', 's16le', '-ac', '1', '-ar', '8000', '-'], { binary: true });
if (r.status !== 0) fail('Could not decode the audio for the waveform');
const pcm = r.stdout;
const samples = Math.floor(pcm.length / 2);
if (samples < PEAK_BARS) fail('Audio is too short to build a waveform');
const per = Math.floor(samples / PEAK_BARS);
const rms = [];
for (let b = 0; b < PEAK_BARS; b++) {
  let sum = 0;
  for (let i = b * per; i < (b + 1) * per; i++) {
    const v = pcm.readInt16LE(i * 2) / 32768;
    sum += v * v;
  }
  rms.push(Math.sqrt(sum / per));
}
const maxRms = Math.max(...rms) || 1;
const peaks = rms.map((v) => Math.max(8, Math.min(100, Math.round(100 * Math.sqrt(v / maxRms)))));

const transcript = parseTranscript(readFileSync(args.transcript, 'utf8'));
if (transcript.length < 2) fail('The transcript needs at least two lines');
if (transcript[0].who !== 'Sarah') fail('The transcript must open with Sarah answering the call');
transcript.forEach((l, i) => {
  if (l.start >= durationSeconds) fail(`Transcript line ${i + 1} starts at ${l.start}s, after the audio ends (${durationSeconds}s)`);
  if (i > 0 && l.start < transcript[i - 1].start) fail(`Transcript line ${i + 1} starts before the previous line`);
});

const data = {
  src: `/audio/${NAME}.m4a`,
  ...(hasOgg ? { altSrc: `/audio/${NAME}.ogg` } : {}),
  durationLabel: clock(durationSeconds),
  durationSeconds,
  peaks,
  transcript,
  recordedOn: args.recorded,
  consentConfirmed: true,
};

const q = (s) => JSON.stringify(s);
const peakRows = [];
for (let i = 0; i < peaks.length; i += 24) peakRows.push(`    ${peaks.slice(i, i + 24).join(', ')},`);
const ts = `import type { SampleCallData } from './sarahSampleCall';

/**
 * GENERATED by \`node scripts/prepare-sample-call.mjs\` from a real, consented recording. Do not edit by hand.
 * While this is null the homepage renders no sample-call section and no placeholder.
 */
export const SAMPLE_CALL_DATA: SampleCallData | null = {
  src: ${q(data.src)},
${hasOgg ? `  altSrc: ${q(data.altSrc)},\n` : ''}  durationLabel: ${q(data.durationLabel)},
  durationSeconds: ${durationSeconds},
  recordedOn: ${q(data.recordedOn)},
  consentConfirmed: true,
  peaks: [
${peakRows.join('\n')}
  ],
  transcript: [
${transcript.map((l) => `    { who: ${q(l.who)}, start: ${l.start}, text: ${q(l.text)} },`).join('\n')}
  ],
};
`;
writeFileSync(DATA_FILE, ts);

const kb = (f) => Math.round(statSync(f).size / 1024);
console.log(`OK  ${m4a} (${kb(m4a)} KB)${hasOgg ? `\nOK  ${ogg} (${kb(ogg)} KB)` : ''}`);
console.log(`OK  ${DATA_FILE}`);
console.log(`Duration ${data.durationLabel} · ${transcript.length} transcript lines · ${PEAK_BARS} waveform bars`);
if (statSync(m4a).size > 1.5 * 1024 * 1024) console.warn('WARN: the .m4a is over 1.5 MB; consider a shorter clip.');
console.log('\nNext: npm run build, then listen to the clip once and read the transcript against it.');
