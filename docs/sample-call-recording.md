# Publishing the homepage sample call

The homepage "Sample call" section appears only when `src/lib/sarahSampleCall.data.ts` holds a real, consented
recording. While that file exports `null`, nothing is rendered and nothing is faked. Do not add synthetic or
re-enacted audio: the section says "a real call answered by Sarah" and the claims register forbids unverifiable proof.

## 1. Record
1. From your own phone, call Sarah at the number in `SARAH_PHONE_DISPLAY` and run one realistic scenario
   (for example: no heat on a cold night, or booking a water-heater service). You are the caller, so you consent.
2. Aim for 45 s to 2 min. Pick a call that shows the job being booked and the details being read back.
3. Record on a second device next to the phone (voice memo on speaker) or use your call-recording app. Keep the
   original file untouched. Do not use a voice that is not yours without written consent.
4. Remove nothing from the audio. Do not say anything personal (home address, real phone number): call from a test
   identity, or use a fictional address. If a real detail is spoken, re-record.

## 2. Transcript (`transcript.txt`)
One spoken turn per line, copied word for word from the recording. Sarah must open the call.

    [0:01] Sarah: <exactly what she says>
    [0:09] Caller: <exactly what you say>

Times are `m:ss` (or `m:ss.s`, `h:mm:ss`) and mark where each turn starts. Lines starting with `#` are ignored.

## 3. Generate
    node scripts/prepare-sample-call.mjs raw-call.m4a --transcript transcript.txt --recorded 2026-12-10 --consent

Pass `--consent` only if every voice agreed to publication. The script converts the audio (mono AAC and Opus),
builds the waveform from the real audio, validates the transcript against the duration and rewrites
`src/lib/sarahSampleCall.data.ts`. It never edits the audio itself. Needs `ffmpeg` and `ffprobe` on PATH.

## 4. Check before you ship
- `npm run test -- sarahSampleCall` and `npm run build` pass.
- Open the homepage: play, scrub with the mouse and with the arrow keys, click a transcript line, try 1.25x.
- Listen once to the whole clip while reading the transcript. Fix any word that differs, then re-run the script.
- Commit `public/audio/*` and `src/lib/sarahSampleCall.data.ts` together.

## Replacing or removing the clip
Re-run the script with a new recording, or reset `SAMPLE_CALL_DATA` to `null` to hide the section.
