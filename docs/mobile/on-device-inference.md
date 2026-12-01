# On-device inference: offline transcription and intent for technician devices

Status: **FEASIBILITY + SPIKE (flag-gated). Not a production claim.** · Owner: mobile-platform · Flag: `on_device_inference_spike` (default off, expires 2027-02-22)
Evidence: static read of the snapshot. **No model, device or audio was run. All measurements below are NOT RUN.**

## 1. Why, and what "done" would mean

Technicians often work without signal (basements, rooftops). Today voice logs go to the cloud: audio is sent to Gemini, which transcribes and extracts in one step (`scripts/eval-voice-log.mjs`, `supabase/functions/_shared/voice-log/extract.ts`). Offline, the technician cannot dictate. Goal of this spike: learn whether transcription (and at least safety triage) can run on the device with acceptable accuracy, time and battery. Decision rule: section 6.

## 2. What exists

- Mobile: Capacitor 8 shell (`capacitor.config.ts`). **No speech, audio-recording or ML-inference plugin in `package.json`.** Rule from `docs/mobile/adr-001-mobile-architecture.md`: only `src/lib/native/*` imports Capacitor plugins, and a new native capability needs an entry in its ownership table and is flag-gated, default off.
- Evaluation assets: 100 labeled **synthetic text** dictations (50 en, 35 es, 15 fa) in `src/lib/voiceLog/eval/dictations.ts` and thresholds in `src/lib/voiceLog/eval/scoring.ts` (`safetyRecall: 1`). Real audio evaluation needs real recordings (`--audio-dir`).
- Languages in scope are the repo's: en, es, fa. German is not a voice-log language today. TODO(owner): confirm.

## 3. Options (all cells to be measured; nothing here is a result)

| Option | Offline | New dependency / native work | Size | Accuracy en/es/fa | Battery | Notes |
|---|---|---|---|---|---|---|
| A. OS speech recognizers (iOS on-device mode, Android offline packs) via a Capacitor plugin | partly, language packs vary **[VERIFY]** | one community or custom plugin | small (OS-managed) | MEASURE | MEASURE | Persian offline support is the main risk **[VERIFY]** |
| B. Whisper-family model in the WebView (WASM/WebGPU) | yes | JS runtime + model file | tiny/base/small published at roughly 39M/74M/244M parameters **[VERIFY]**; file size MEASURE | MEASURE | MEASURE | No native code; WebView memory and speed on low-end phones are the risk |
| C. Native engine (whisper.cpp or sherpa-onnx style) behind a plugin | yes | custom native plugin on both platforms | MEASURE | MEASURE | MEASURE | Best control, highest build and store-review cost |
| D. Web Speech API in the WebView | not reliable offline **[VERIFY]** | none | none | n/a | n/a | Listed only to rule out |

Intent options: (1) keyword/rule triage (built as the baseline), (2) small classifier, (3) on-device LLM. Only (1) is implemented. Full extraction (findings, parts, time) stays server-side until measured otherwise.

## 4. What the spike contains

- `src/lib/onDevice/spikeRunner.ts`: engine-agnostic harness. Injected `TranscriptionEngine` (`load`, `transcribe`, `dispose`). Refuses to run unless the flag value is exactly `true`. Measures cold-start (`loadMs`), per-clip latency p50/p95, real-time factor, WER overall and per language, failures and timeouts, and the safety-triage baseline. Transcripts are excluded from the report unless requested.
- `src/lib/onDevice/wer.ts`: WER with en/es/fa normalization. Known limit: digits versus number words count as errors.
- `src/lib/onDevice/safetyTriageBaseline.ts`: offline keyword hazard check (en, es). Fa and de are reported as **not covered**, never as safe. Ignores negation on purpose (over-flags). On the synthetic fixture it is circular and proves plumbing only.
- `src/hooks/useOnDeviceSpike.ts`: the flag gate. Nothing in the production app imports any of this.
- **Not built:** any engine, any UI, any plugin, battery measurement. They need a device and a dependency decision.

## 5. Measurement protocol (fill in; do not publish unmeasured numbers)

1. Devices: TODO(owner) (at least one low-end and one current phone per platform).
2. Clips: real, consented recordings per language and noise level, with reference text and a hazard label. Count: TODO(owner). Never use customer recordings without consent: TODO(counsel).
3. Run the same clips per engine in airplane mode (proves offline). Record `SpikeReport`.
4. Battery: use the platform profilers (Xcode Energy gauge, Android Battery Historian) over a fixed scenario **[VERIFY tool names]**; not measurable from the harness.
5. Compare against the cloud path on the same clips with `scripts/eval-voice-log.mjs --audio-dir`.

| Engine | Device | Lang | WER | p50 / p95 ms | RTF | Load ms | Model bytes | Battery | Triage recall | Date |
|---|---|---|---|---|---|---|---|---|---|---|
| NOT RUN | | | | | | | | | | |

## 6. Go / no-go (thresholds set by the owner before measuring)

WER ceiling per language: TODO(owner) · RTF ceiling: TODO(owner) · battery budget per hour of dictation: TODO(owner) · safety-triage recall: candidate `1.0` from `THRESHOLDS.safetyRecall` · model size cap versus store/OTA limits **[VERIFY]**: TODO(owner).

## 7. Privacy

Audio and transcripts stay on the device in the spike. Voice of identifiable people is personal data; recording consent rules apply: TODO(counsel). Any engine that downloads a model at runtime must be listed as a sub-processor or a third-party download: TODO(counsel).

## 8. Open decisions

Engine shortlist (A/B/C); device matrix; clip budget; thresholds; who records the clips; whether Persian offline is required for launch.
