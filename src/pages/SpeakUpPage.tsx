import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Copy, Loader2, ShieldCheck } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { useSEO } from '@/lib/seo';
import {
  EMPTY_SPEAK_UP, OUTCOME_LABEL, SPEAK_UP_CATEGORIES, SPEAK_UP_CONTENT, SPEAK_UP_LIMITS, SPEAK_UP_RELATIONSHIPS, STATUS_LABEL,
  validateSpeakUp, type SpeakUpErrors, type SpeakUpValues,
} from '@/lib/speakUp';
import { SpeakUpApiError, fetchAvailability, fetchStatus, submitReport, type StatusResult, type SubmitResult } from '@/lib/speakUpApi';

type Availability = 'loading' | 'open' | 'closed';

function Radios<T extends string>({ legend, name, value, options, onChange, error, required }: {
  legend: string; name: string; value: T | ''; error?: string; required?: boolean; onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string; hint?: string }>;
}) {
  const errId = `${name}-error`;
  return (
    <fieldset aria-describedby={error ? errId : undefined}>
      <legend className="mb-2 text-sm font-medium text-text-primary">
        {legend}{required && <span aria-hidden="true" className="ml-0.5 text-danger">*</span>}
      </legend>
      <div className="grid gap-2">
        {options.map((o) => (
          <label key={o.value} className="relative block cursor-pointer">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)}
              aria-invalid={Boolean(error)} className="peer sr-only" />
            <span className={`block rounded-xl border bg-bg-primary p-4 transition-colors hover:border-accent/40 peer-checked:border-accent peer-checked:bg-accent/[0.06] peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${error ? 'border-danger/60' : 'border-border'}`}>
              <span className="block text-sm font-semibold text-text-primary">{o.label}</span>
              {o.hint && <span className="mt-1 block text-xs leading-snug text-text-secondary">{o.hint}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && <p id={errId} role="alert" className="mt-1.5 text-xs font-medium text-danger">{error}</p>}
    </fieldset>
  );
}

function Pending({ children }: { children: string | null }) {
  return <p className="text-sm leading-relaxed text-text-secondary">{children ?? 'This statement is being prepared and will be published here once it has been reviewed.'}</p>;
}

function StatusLookup() {
  const [caseRef, setCaseRef] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<StatusResult | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(''); setResult(null);
    if (!caseRef.trim() || !code.trim()) { setError('Enter both your case reference and your access code.'); return; }
    setBusy(true);
    try { setResult(await fetchStatus(caseRef, code)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' }) : null);

  return (
    <Card interactive={false} padding="md" className="space-y-4">
      <h2 className="text-lg font-semibold text-text-primary">Check on a report you made</h2>
      <p className="text-sm text-text-secondary">Use the case reference and access code you were shown when you sent it. We cannot look them up for you.</p>
      <form onSubmit={onSubmit} noValidate aria-label="Report status" className="space-y-4">
        <Input label="Case reference" name="caseRef" value={caseRef} autoComplete="off" spellCheck={false} placeholder="SU-0A1B2C3D" onChange={(e) => setCaseRef(e.target.value)} />
        <Input label="Access code" name="accessCode" value={code} autoComplete="off" spellCheck={false} type="password" onChange={(e) => setCode(e.target.value)} />
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        <Button type="submit" variant="secondary" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}{busy ? 'Checking…' : 'Check status'}
        </Button>
      </form>
      {result && (
        <div aria-live="polite" className="space-y-2 rounded-xl border border-border bg-bg-primary p-4 text-sm">
          <p><span className="font-semibold text-text-primary">Status:</span> <span className="text-text-secondary">{STATUS_LABEL[result.status] ?? result.status}</span></p>
          {result.outcome && <p><span className="font-semibold text-text-primary">Outcome:</span> <span className="text-text-secondary">{OUTCOME_LABEL[result.outcome] ?? result.outcome}</span></p>}
          <p className="text-text-secondary">Received {when(result.createdAt)}{when(result.acknowledgedAt) ? ` · acknowledged ${when(result.acknowledgedAt)}` : ''}{when(result.closedAt) ? ` · closed ${when(result.closedAt)}` : ''}</p>
          {result.feedback && <p className="whitespace-pre-wrap rounded-lg bg-bg-tertiary p-3 text-text-primary">{result.feedback}</p>}
        </div>
      )}
    </Card>
  );
}

export function SpeakUpPage() {
  useSEO({
    title: 'Speak up: report a concern | Vireek',
    description: 'Raise a concern about misconduct, misuse of data or access, fraud or retaliation at Vireek. You can report anonymously.',
    canonical: 'https://vireek.com/speak-up',
  });

  const [availability, setAvailability] = useState<Availability>('loading');
  const [values, setValues] = useState<SpeakUpValues>(EMPTY_SPEAK_UP);
  const [errors, setErrors] = useState<SpeakUpErrors>({});
  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [receipt, setReceipt] = useState<SubmitResult | null>(null);
  const [copied, setCopied] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetchAvailability().then((open) => live && setAvailability(open ? 'open' : 'closed')).catch(() => live && setAvailability('closed'));
    return () => { live = false; };
  }, []);
  useEffect(() => { if (receipt) headingRef.current?.focus(); }, [receipt]);

  const set = useCallback(<K extends keyof SpeakUpValues>(k: K, v: SpeakUpValues[K]) => {
    setValues((p) => ({ ...p, [k]: v }));
    setErrors((p) => (p[k] ? { ...p, [k]: undefined } : p));
  }, []);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');
    const found = validateSpeakUp(values);
    if (Object.keys(found).length > 0) { setErrors(found); requestAnimationFrame(() => summaryRef.current?.focus()); return; }
    setSubmitting(true);
    try { setReceipt(await submitReport(values, honeypot)); setValues(EMPTY_SPEAK_UP); }
    catch (err) {
      if (err instanceof SpeakUpApiError && err.code === 'channel_unavailable') setAvailability('closed');
      setFormError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally { setSubmitting(false); }
  };

  const copy = async () => {
    if (!receipt) return;
    try { await navigator.clipboard.writeText(`${receipt.caseRef}\n${receipt.accessCode}`); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the values are visible and selectable */ }
  };

  const errorCount = Object.values(errors).filter(Boolean).length;
  const L = SPEAK_UP_LIMITS;

  return (
    <>
      <Header />
      <main className="bg-bg-primary pt-24">
        <div className="mx-auto max-w-7xl px-6"><div className="py-8"><BackButton /></div></div>
        <section className="pb-24">
          <div className="mx-auto max-w-7xl px-6">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-accent">Speak up</p>
              <h1 ref={headingRef} tabIndex={-1} className="mt-3 text-4xl font-bold tracking-tight text-text-primary outline-none md:text-5xl">
                {receipt ? 'Report received' : 'Raise a concern'}
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-text-secondary">
                If you have seen something at Vireek that looks wrong, you can tell us here: misuse of data or access, fraud, harassment, or retaliation.
                You do not need an account, and you can choose not to give your name.
              </p>
              <p className="mt-3 text-sm text-text-secondary">
                Found a security vulnerability in the product? Please use the <Link className="font-semibold text-accent hover:underline" to="/security">security page</Link> instead.
                Need help with your account? Use <Link className="font-semibold text-accent hover:underline" to="/contact">contact</Link>.
              </p>
            </div>

            <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-8">
                {receipt ? (
                  <Card interactive={false} padding="lg" className="space-y-6" aria-live="polite">
                    <div className="flex items-center gap-3"><CheckCircle2 size={28} className="text-success" aria-hidden="true" /><p className="text-lg font-semibold text-text-primary">Your report has been recorded.</p></div>
                    <div role="alert" className="rounded-xl border border-warning/40 bg-warning/[0.08] p-4 text-sm text-text-primary">
                      <strong>Save these two lines now.</strong> The access code is shown only once and we cannot recover it. It is the only way to check on this report, especially if you reported anonymously.
                    </div>
                    <dl className="grid gap-4 rounded-xl border border-border bg-bg-primary p-5 sm:grid-cols-2">
                      <div><dt className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Case reference</dt><dd className="mt-1"><code className="select-all font-mono text-base font-semibold text-text-primary">{receipt.caseRef}</code></dd></div>
                      <div><dt className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Access code</dt><dd className="mt-1"><code className="select-all break-all font-mono text-base font-semibold text-text-primary">{receipt.accessCode}</code></dd></div>
                    </dl>
                    <div className="flex flex-wrap gap-3">
                      <Button type="button" variant="secondary" onClick={copy}>{copied ? <CheckCircle2 size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}{copied ? 'Copied' : 'Copy both'}</Button>
                      <Button type="button" variant="ghost" onClick={() => setReceipt(null)}>Done</Button>
                    </div>
                  </Card>
                ) : availability === 'loading' ? (
                  <Card interactive={false} padding="lg" aria-busy="true"><p className="flex items-center gap-2 text-text-secondary"><Loader2 size={18} className="animate-spin" aria-hidden="true" />Checking that this form is available…</p></Card>
                ) : availability === 'closed' ? (
                  <Card interactive={false} padding="lg" className="space-y-3" role="status">
                    <h2 className="text-lg font-semibold text-text-primary">The online form is not available right now</h2>
                    <p className="text-sm leading-relaxed text-text-secondary">We would rather tell you this now than let you write a long report that cannot be read. Please use one of the other routes listed on this page.</p>
                  </Card>
                ) : (
                  <Card interactive={false} padding="lg" className="relative">
                    <form onSubmit={onSubmit} noValidate aria-label="Report a concern" className="space-y-7">
                      {(errorCount > 0 || formError) && (
                        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-xl border border-danger/40 bg-danger/[0.06] p-4 text-sm text-danger outline-none">
                          {formError || `Please fix ${errorCount} ${errorCount === 1 ? 'field' : 'fields'} below.`}
                        </div>
                      )}
                      <Radios legend="What is your concern about?" name="category" required value={values.category} error={errors.category} onChange={(v) => set('category', v)} options={SPEAK_UP_CATEGORIES} />
                      <Textarea label="What happened?" name="description" rows={7} required maxLength={L.descriptionMax} value={values.description} error={errors.description}
                        helperText={`${values.description.length}/${L.descriptionMax}. Facts, not conclusions. Do not paste customer data, passwords or payment card numbers.`}
                        onChange={(e) => set('description', e.target.value)} />
                      <div className="grid gap-5 sm:grid-cols-2">
                        <Input label="When? (optional)" name="occurredWhen" maxLength={L.whenMax} value={values.occurredWhen} error={errors.occurredWhen} onChange={(e) => set('occurredWhen', e.target.value)} />
                        <Input label="Who or what is involved? (optional)" name="peopleInvolved" maxLength={L.peopleMax} value={values.peopleInvolved} error={errors.peopleInvolved} onChange={(e) => set('peopleInvolved', e.target.value)} />
                      </div>
                      <Radios legend="Your connection to Vireek (optional)" name="relationship" value={values.relationship} onChange={(v) => set('relationship', v)} options={SPEAK_UP_RELATIONSHIPS} />
                      <fieldset className="space-y-4">
                        <legend className="text-sm font-medium text-text-primary">How should we treat your identity?</legend>
                        <label className="flex cursor-pointer items-start gap-3 text-sm text-text-secondary">
                          <input type="checkbox" checked={values.anonymous} onChange={(e) => set('anonymous', e.target.checked)}
                            className="focus-ring mt-0.5 h-5 w-5 shrink-0 rounded border-border accent-[rgb(var(--accent-primary))]" />
                          <span>Report anonymously. We will not ask for or store a name or contact. You will get a case reference and an access code to check on progress and read any reply.</span>
                        </label>
                        {!values.anonymous && (
                          <div className="grid gap-5 sm:grid-cols-2">
                            <Input label="Name (optional)" name="name" autoComplete="name" maxLength={L.nameMax} value={values.name} error={errors.name} onChange={(e) => set('name', e.target.value)} />
                            <Input label="Email or phone" name="contact" required autoComplete="email" maxLength={L.contactMax} value={values.contact} error={errors.contact}
                              helperText="Only the people handling this report can see it." onChange={(e) => set('contact', e.target.value)} />
                          </div>
                        )}
                      </fieldset>
                      <div aria-hidden="true" className="absolute left-[-9999px] top-0 h-0 w-0 overflow-hidden">
                        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} /></label>
                      </div>
                      <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={submitting}>
                        {submitting && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}{submitting ? 'Sending…' : 'Send report'}
                      </Button>
                    </form>
                  </Card>
                )}
                <StatusLookup />
              </div>

              <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start" aria-label="About this channel">
                <Card interactive={false} padding="md" className="space-y-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary"><ShieldCheck size={18} className="text-accent" aria-hidden="true" />Protection from retaliation</h2>
                  <Pending>{SPEAK_UP_CONTENT.noRetaliation}</Pending>
                  <h2 className="pt-2 text-sm font-semibold text-text-primary">Confidentiality</h2>
                  <Pending>{SPEAK_UP_CONTENT.confidentiality}</Pending>
                </Card>
                <Card interactive={false} padding="md" className="space-y-3">
                  <h2 className="text-sm font-semibold text-text-primary">Other ways to report</h2>
                  {SPEAK_UP_CONTENT.otherRoutes.length === 0
                    ? <p className="text-sm text-text-secondary">Other routes will be listed here once they have been set up and tested.</p>
                    : <ul className="space-y-2 text-sm text-text-secondary">{SPEAK_UP_CONTENT.otherRoutes.map((r) => <li key={r.label}><strong className="text-text-primary">{r.label}:</strong> {r.detail}</li>)}</ul>}
                </Card>
                <Card interactive={false} padding="md">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-text-secondary">Related</p>
                  <ul className="mt-3 space-y-2 text-sm font-semibold text-accent">
                    <li><Link className="hover:underline" to="/privacy">Privacy Policy &rarr;</Link></li>
                    <li><Link className="hover:underline" to="/data-request">Data request &rarr;</Link></li>
                    <li><Link className="hover:underline" to="/trust">Trust Center &rarr;</Link></li>
                  </ul>
                </Card>
              </aside>
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
