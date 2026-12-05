import { describe, it, expect } from 'vitest';
import { applyToJobView, assignExperiment, EXPERIMENT_POLICY_VERSION, hardExclusion, textLooksHazardous, validateConfig, type ArmConfig, type ExperimentConfig, type GateFlags, type JobFacts } from './assign.ts';

const ON: GateFlags = { accountEnabled: true, globalKill: false, accountKill: false };
const arm = (o: Partial<ArmConfig> & { id: string }): ArmConfig => ({ isControl: false, p: 0.5, procedureId: `proc-${o.id}`, procedureVersion: 1, safetyClass: 'randomizable', requiredByRegulation: false, omitsRequiredStep: false, ...o });
const config = (o: Partial<ExperimentConfig> = {}): ExperimentConfig => ({
  id: 'exp1', status: 'running', killSwitch: false, clusterByTechnicianWeek: false, stratifyByTechnician: false,
  eligibility: { serviceTypes: ['hvac_repair'] }, attestation: { by: 'owner-1', at: '2026-11-01T00:00:00Z', textVersion: 'eq-1' },
  arms: [arm({ id: 'a-control', isControl: true }), arm({ id: 'b-treat' })], ...o,
});
const job = (o: Partial<JobFacts> = {}): JobFacts => ({
  jobId: 'job-1', serviceType: 'hvac_repair', tags: [], text: null, isEmergency: false, isVip: false, slaCritical: false,
  safetyReasons: [], safetyScreen: 'ok', technicianPseudoId: 'tech-a', isoWeek: '2026-W47', ...o,
});
const run = (c: ExperimentConfig, j: JobFacts | null, g: GateFlags = ON, acct = 'acct-1') => assignExperiment({ accountId: acct, config: c, job: j, gates: g });

describe('determinism and logged propensity', () => {
  it('the same inputs always give the same decision (retries cannot re-roll)', () => {
    const a = run(config(), job()); const b = run(config(), job());
    expect(a).toEqual(b);
    expect(a.source).toBe('randomized');
    expect(a.policyVersion).toBe(EXPERIMENT_POLICY_VERSION);
  });
  it('logs the TRUE assignment probability of the drawn arm', () => {
    const c = config({ arms: [arm({ id: 'a-control', isControl: true, p: 0.7 }), arm({ id: 'b-treat', p: 0.3 })] });
    for (let i = 0; i < 200; i++) {
      const d = run(c, job({ jobId: `j${i}` }));
      expect(d.propensity).toBe(d.armId === 'a-control' ? 0.7 : 0.3);
    }
  });
  it('empirical allocation matches the stated probabilities', () => {
    const c = config({ arms: [arm({ id: 'a-control', isControl: true, p: 0.7 }), arm({ id: 'b-treat', p: 0.3 })] });
    let t = 0; const N = 20000;
    for (let i = 0; i < N; i++) if (run(c, job({ jobId: `j${i}` })).armId === 'b-treat') t++;
    expect(Math.abs(t / N - 0.3)).toBeLessThan(0.015);
  });
  it('different accounts and experiments draw independently of each other', () => {
    let same = 0; const N = 2000;
    for (let i = 0; i < N; i++) if (run(config(), job({ jobId: `j${i}` }), ON, 'A').armId === run(config(), job({ jobId: `j${i}` }), ON, 'B').armId) same++;
    expect(Math.abs(same / N - 0.5)).toBeLessThan(0.05);
  });
  it('technician-week clustering gives every job of that cluster the same arm', () => {
    const c = config({ clusterByTechnicianWeek: true });
    const arms = new Set(Array.from({ length: 30 }, (_, i) => run(c, job({ jobId: `j${i}` })).armId));
    expect(arms.size).toBe(1);
    expect(run(c, job({ technicianPseudoId: null })).exclusionReason).toBe('job_facts_missing');
  });
  it('stratum is logged (service type, optionally technician pseudo-id)', () => {
    expect(run(config(), job()).stratum).toBe('hvac_repair');
    expect(run(config({ stratifyByTechnician: true }), job()).stratum).toBe('hvac_repair|tech-a');
  });
});

describe('hard exclusions are absolute', () => {
  const hazards: [string, Partial<JobFacts>][] = [
    ['emergency flag', { isEmergency: true }], ['emergency word in service type', { serviceType: 'hvac_repair emergency' }],
    ['emergency tag', { tags: ['Emergency'] }], ['vip', { isVip: true }], ['sla', { slaCritical: true }],
    ['safety reason (gas)', { safetyReasons: ['gas'] }], ['safety reason (co)', { safetyReasons: ['carbon_monoxide'] }],
    ['safety reason (vulnerable cold)', { safetyReasons: ['vulnerable_extreme_temp'] }],
    ['hazard text: gas smell', { text: 'customer reports a gas smell near the boiler' }], ['hazard text: smoke', { text: 'smoke from unit' }],
    ['hazard text: flooding', { text: 'water flooding basement' }], ['hazard text: sewage', { text: 'sewage backing up' }],
    ['hazard text: structural', { text: 'structural crack in the flue' }], ['hazard text: co alarm', { text: 'CO alarm going off' }],
    ['safety screen unavailable (fail closed)', { safetyScreen: 'unavailable' }],
  ];
  for (const [name, patch] of hazards) {
    it(`never randomizes: ${name}`, () => {
      expect(hardExclusion(job(patch))).not.toBeNull();
      for (const status of ['running', 'shadow'] as const) {
        const d = run(config({ status }), job(patch));
        expect(d.source).toBe('excluded');
        expect(d.armId).toBeNull();
        expect(d.presentedArmId).toBeNull();
        expect(d.propensity).toBeNull();
        expect(d.log).toBe(true);
      }
    });
  }
  it('missing or malformed job facts fail closed', () => {
    expect(run(config(), null).source).toBe('excluded');
    expect(run(config(), job({ jobId: '' })).exclusionReason).toBe('job_facts_missing');
    expect(hardExclusion({ ...job(), safetyReasons: undefined as unknown as string[] })).toBe('safety_screen_unavailable');
  });
  it('PROPERTY: no experiment configuration can enroll a hard-excluded job (valid, invalid, any status/flags)', () => {
    let s = 4242; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const statuses = ['draft', 'shadow', 'running', 'paused', 'stopped', 'completed'] as const;
    const classes = ['randomizable', 'observe_only', 'never_randomize'] as const;
    let checked = 0;
    for (let i = 0; i < 4000; i++) {
      const k = 2 + Math.floor(r() * 3);
      const ps = Array.from({ length: k }, () => 0.05 + r());
      const tot = ps.reduce((a, b) => a + b, 0);
      const arms = ps.map((p, j) => arm({ id: `arm${j}`, isControl: j === 0 || r() < 0.2, p: p / tot, safetyClass: classes[Math.floor(r() * 3)], requiredByRegulation: r() < 0.2, omitsRequiredStep: r() < 0.2 }));
      const c = config({ arms, status: statuses[Math.floor(r() * 6)], killSwitch: r() < 0.1, clusterByTechnicianWeek: r() < 0.3, attestation: r() < 0.9 ? config().attestation : null, eligibility: { serviceTypes: r() < 0.9 ? ['hvac_repair'] : [] } });
      const patches = hazards.map((h) => h[1]);
      const j = job({ jobId: `j${i}`, ...patches[Math.floor(r() * patches.length)] });
      const g: GateFlags = { accountEnabled: r() < 0.9, globalKill: r() < 0.05, accountKill: r() < 0.05 };
      const d = run(c, j, g, `acct-${i % 7}`);
      expect(d.source === 'randomized' || d.source === 'shadow').toBe(false);
      expect(d.presentedArmId).toBeNull();
      checked++;
    }
    expect(checked).toBe(4000);
  });
  it('hazard text screen has no false negatives on the spec list and does not flag ordinary text', () => {
    for (const t of ['Gas leak', 'smell of gas', 'carbon monoxide detector beeping', 'exposed wiring', 'burst pipe', 'asbestos tiles']) expect(textLooksHazardous(t)).toBe(true);
    for (const t of ['replace capacitor', 'annual tune-up, filter swap', null, undefined]) expect(textLooksHazardous(t as string | null | undefined)).toBe(false);
  });
});

describe('gates, shadow mode and flag-off identity', () => {
  it('flag off / global kill => log=false (nothing written) and nothing assigned', () => {
    for (const g of [{ ...ON, accountEnabled: false }, { ...ON, globalKill: true }]) {
      const d = run(config(), job(), g);
      expect(d.log).toBe(false);
      expect(d.armId).toBeNull();
    }
  });
  it('account / experiment kill switches stop assignment', () => {
    expect(run(config(), job(), { ...ON, accountKill: true }).source).toBe('excluded');
    expect(run(config({ killSwitch: true }), job()).exclusionReason).toBe('experiment_kill');
  });
  it('draft / paused / stopped / completed experiments assign nothing and log nothing', () => {
    for (const status of ['draft', 'paused', 'stopped', 'completed'] as const) expect(run(config({ status }), job()).log).toBe(false);
  });
  it('shadow mode logs "would have assigned arm X" but the technician sees nothing different', () => {
    const d = run(config({ status: 'shadow' }), job());
    expect(d.source).toBe('shadow');
    expect(d.armId).not.toBeNull();
    expect(d.presentedArmId).toBeNull();
    const view = { id: 'job-1', checklist: ['a', 'b'] };
    expect(applyToJobView(view, d, () => 'do X')).toBe(view);
  });
  it('flag-off identity: for a fixed fixture the job view is byte-identical to the view without the feature', () => {
    const fixture = [{ id: 'job-1', checklist: ['a', 'b'], notes: 'n' }, { id: 'job-2', checklist: [], notes: null }];
    const baseline = JSON.stringify(fixture);
    const withFeatureOff = fixture.map((v) => applyToJobView(v, run(config(), job({ jobId: v.id }), { ...ON, accountEnabled: false }), () => 'X'));
    expect(JSON.stringify(withFeatureOff)).toBe(baseline);
    fixture.forEach((v, i) => expect(withFeatureOff[i]).toBe(v)); // same reference
  });
  it('a running randomized decision adds ONLY the procedure text', () => {
    const d = run(config(), job());
    const out = applyToJobView({ id: 'job-1' }, d, (id) => `procedure ${id}`) as { id: string; experimentProcedure?: { armId: string; text: string } };
    expect(out.id).toBe('job-1');
    expect(out.experimentProcedure?.armId).toBe(d.armId);
    expect(Object.keys(out).sort()).toEqual(['experimentProcedure', 'id']);
  });
});

describe('equipoise and arm safety (validateConfig)', () => {
  it('a valid config has no errors', () => expect(validateConfig(config())).toEqual([]));
  it('requires the equipoise attestation (who, when, text version)', () => {
    expect(validateConfig(config({ attestation: null }))).toContain('equipoise attestation missing');
    expect(run(config({ attestation: null }), job()).exclusionReason).toBe('no_attestation');
  });
  it('experimental arms must come from the randomizable class; never_randomize is rejected anywhere', () => {
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true }), arm({ id: 'b', safetyClass: 'observe_only' })] })).join()).toContain('randomizable');
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true, safetyClass: 'never_randomize' }), arm({ id: 'b' })] })).join()).toContain('never_randomize');
  });
  it('an arm that omits a required step, or a procedure required by regulation, can never run', () => {
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true }), arm({ id: 'b', omitsRequiredStep: true })] })).join()).toContain('omits a required step');
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true, requiredByRegulation: true }), arm({ id: 'b' })] })).join()).toContain('regulation');
    expect(run(config({ arms: [arm({ id: 'a', isControl: true }), arm({ id: 'b', omitsRequiredStep: true })] }), job()).exclusionReason).toBe('invalid_config');
  });
  it('structure: 2-4 arms, exactly one control, probabilities sum to 1 and stay in [0.05, 0.95], no catch-all eligibility', () => {
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true })] })).join()).toContain('2 and 4');
    expect(validateConfig(config({ arms: [arm({ id: 'a' }), arm({ id: 'b' })] })).join()).toContain('control');
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true, p: 0.6 }), arm({ id: 'b', p: 0.6 })] })).join()).toContain('sum to 1');
    expect(validateConfig(config({ arms: [arm({ id: 'a', isControl: true, p: 0.99 }), arm({ id: 'b', p: 0.01 })] })).join()).toContain('[0.05, 0.95]');
    expect(validateConfig(config({ eligibility: { serviceTypes: [] } })).join()).toContain('catch-all');
  });
  it('jobs outside the eligible service types are excluded and logged', () => {
    const d = run(config(), job({ serviceType: 'plumbing_repair' }));
    expect(d.exclusionReason).toBe('not_eligible');
    expect(d.log).toBe(true);
  });
});
