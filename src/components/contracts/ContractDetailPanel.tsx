/**
 * Staff — one agreement's detail: version history + signed-PDF upload + commitment links.
 * Rendered by StaffContractsPage. All data access goes through @/lib/vireekContractsApi (staff RLS does the scoping).
 * There is no e-signature here: staff upload a PDF that has already been signed elsewhere.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { WifiOff, FileText } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { EmptyState, EmptyStateError } from '@/components/EmptyState';
import { SkeletonCardList } from '@/components/Skeleton';
import { useToast } from '@/contexts/ToastContext';
import { addLink, fetchLinks, fetchVersions, removeLink, signedPdfUrl, uploadVersion } from '@/lib/vireekContractsApi';
import {
  LINK_MESSAGES, OBLIGATION_KINDS, OBLIGATION_LABEL, TYPE_LABEL, emptyLinkDraft, formatBytes, todayUtc, validateLinkDraft,
  type ContractRow, type LinkDraft, type LinkErrors, type LinkRow, type ObligationKind, type VersionRow,
} from '@/lib/vireekContracts';

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; versions: VersionRow[]; links: LinkRow[] };

const SELECT_CLASS = 'focus-ring min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 text-sm text-text-primary';

export function ContractDetailPanel({ contract, onClose, onChanged }: { contract: ContractRow; onClose: () => void; onChanged: () => void }) {
  const { toast } = useToast();
  const uid = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  const [file, setFile] = useState<File | null>(null);
  const [signedOn, setSignedOn] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [link, setLink] = useState<LinkDraft>(emptyLinkDraft);
  const [linkErrors, setLinkErrors] = useState<LinkErrors>({});
  const [linkSubmitted, setLinkSubmitted] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoad({ kind: 'loading' });
    try {
      const [versions, links] = await Promise.all([fetchVersions(contract.id), fetchLinks(contract.id)]);
      setLoad({ kind: 'ready', versions, links });
    } catch {
      setLoad({ kind: 'error' });
    }
  }, [contract.id]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  async function submitUpload() {
    if (uploading) return;
    if (!file) { setUploadError('Choose the signed PDF first.'); return; }
    setUploading(true);
    setUploadError(null);
    try {
      const { duplicate } = await uploadVersion({ contractId: contract.id, file, signedOn, label, note });
      toast(duplicate ? 'This exact file is already stored as a version.' : 'Version saved', duplicate ? 'info' : 'success');
      setFile(null); setSignedOn(''); setLabel(''); setNote('');
      if (fileRef.current) fileRef.current.value = '';
      await reload();
      onChanged();
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'Could not upload. Try again.');
    } finally {
      setUploading(false);
    }
  }

  async function download(v: VersionRow) {
    try {
      const url = await signedPdfUrl(v.storage_path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not open the file.', 'error');
    }
  }

  const setLinkField = <K extends keyof LinkDraft>(k: K, v: LinkDraft[K]) => {
    const next = { ...link, [k]: v };
    setLink(next);
    if (linkSubmitted) setLinkErrors(validateLinkDraft(next));
  };

  async function submitLink() {
    if (linkBusy) return;
    const found = validateLinkDraft(link);
    setLinkSubmitted(true);
    setLinkErrors(found);
    const first = Object.keys(found)[0];
    if (first) { document.getElementById(`${uid}-${first}`)?.focus(); return; }
    setLinkBusy(true);
    try {
      await addLink(contract.id, link);
      toast('Commitment linked', 'success');
      setLink(emptyLinkDraft()); setLinkErrors({}); setLinkSubmitted(false);
      await reload();
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not link. Try again.', 'error');
    } finally {
      setLinkBusy(false);
    }
  }

  async function doRemove(id: string) {
    try {
      await removeLink(id);
      toast('Link removed', 'success');
      setConfirmRemove(null);
      await reload();
      onChanged();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not remove the link.', 'error');
    }
  }

  const lm = (k: keyof LinkDraft) => (linkErrors[k] ? LINK_MESSAGES[linkErrors[k] as keyof typeof LINK_MESSAGES] : undefined);

  return (
    <section aria-labelledby={`${uid}-title`} className="mb-6">
      <Card padding="md" interactive={false}>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <h2 id={`${uid}-title`} ref={headingRef} tabIndex={-1} className="text-lg font-semibold text-text-primary focus:outline-none">
            {contract.title} <span className="text-text-secondary">({TYPE_LABEL[contract.contract_type]})</span>
          </h2>
          <Button size="xs" variant="secondary" onClick={onClose}>Close details</Button>
        </div>

        {load.kind === 'loading' && <div aria-busy="true"><span role="status" className="sr-only">Loading contract details</span><SkeletonCardList count={2} rows={2} /></div>}
        {load.kind === 'error' && (
          <EmptyStateError icon={WifiOff} title="Couldn't load contract details" description="Check your connection, then try again." onRetry={() => void reload()} />
        )}

        {load.kind === 'ready' && (
          <div className="grid gap-8">
            <div>
              <h3 className="mb-2 text-base font-semibold text-text-primary">Version history</h3>
              {load.versions.length === 0 ? (
                <EmptyState icon={FileText} title="No signed PDF yet" description="Upload the signed document below. A contract can only be marked active once it has one." />
              ) : (
                <div className="overflow-x-auto rounded-inset border border-border">
                  <table className="w-full text-start text-sm">
                    <caption className="sr-only">Stored versions of this contract, newest first</caption>
                    <thead className="bg-bg-secondary text-text-secondary">
                      <tr>
                        {['Version', 'Signed on', 'Label', 'File', 'Size', ''].map((h, i) => (
                          <th key={i} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{h || <span className="sr-only">Actions</span>}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {load.versions.map((v) => (
                        <tr key={v.id}>
                          <th scope="row" className="whitespace-nowrap px-3 py-2 text-start font-medium text-text-primary">v{v.version_no}</th>
                          <td className="whitespace-nowrap px-3 py-2 text-text-primary">{v.signed_on}</td>
                          <td className="px-3 py-2 text-text-primary">{v.version_label ?? '—'}{v.change_note ? <span className="block text-xs text-text-secondary">{v.change_note}</span> : null}</td>
                          <td className="px-3 py-2 text-text-primary"><span className="break-all">{v.file_name}</span><span className="block text-xs text-text-secondary" title={v.sha256}>SHA-256 {v.sha256.slice(0, 12)}…</span></td>
                          <td className="whitespace-nowrap px-3 py-2 text-text-primary">{formatBytes(v.size_bytes)}</td>
                          <td className="px-3 py-2 text-end"><Button size="xs" variant="secondary" onClick={() => void download(v)} aria-label={`Download version ${v.version_no}`}>Download</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <form noValidate onSubmit={(e) => { e.preventDefault(); void submitUpload(); }} className="mt-4 grid gap-4 sm:grid-cols-2" aria-label="Upload a signed version">
                <div className="sm:col-span-2">
                  <label htmlFor={`${uid}-file`} className="mb-1.5 block text-sm font-medium text-text-primary">Signed PDF (max 25 MB)</label>
                  <input
                    ref={fileRef} id={`${uid}-file`} type="file" accept="application/pdf,.pdf"
                    onChange={(e) => { setFile(e.target.files?.[0] ?? null); setUploadError(null); }}
                    aria-describedby={uploadError ? `${uid}-upload-error` : undefined}
                    className="focus-ring block min-h-11 w-full rounded-control border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <Input id={`${uid}-signed`} label="Signed on" type="date" max={todayUtc()} value={signedOn} onChange={(e) => setSignedOn(e.target.value)} />
                <Input id={`${uid}-label`} label="Version label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} autoComplete="off" />
                <div className="sm:col-span-2">
                  <Textarea id={`${uid}-note`} label="What changed (optional)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} helperText="Do not paste contract text or personal data." />
                </div>
                {uploadError && <p id={`${uid}-upload-error`} role="alert" className="text-sm text-danger sm:col-span-2">{uploadError}</p>}
                <div className="sm:col-span-2">
                  <Button type="submit" loading={uploading} loadingLabel="Uploading">Upload version</Button>
                </div>
              </form>
            </div>

            <div>
              <h3 className="mb-1 text-base font-semibold text-text-primary">Linked commitments</h3>
              <p className="mb-2 text-sm text-text-secondary">
                Link the commitments this agreement creates (SLA, security, data protection, residency, renewal). Enter the id from the
                commitments register. TODO(owner): the register is not in this codebase yet, so ids are stored as typed.
              </p>
              {load.links.length === 0 ? (
                <p className="text-sm text-text-secondary">No commitments linked yet.</p>
              ) : (
                <ul className="divide-y divide-border rounded-inset border border-border">
                  {load.links.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span>
                        <span className="font-medium text-text-primary">{l.commitment_label}</span>{' '}
                        <span className="text-text-secondary">· {OBLIGATION_LABEL[l.obligation_kind]} · {l.commitment_ref}{l.source_clause ? ` · ${l.source_clause}` : ''}</span>
                      </span>
                      {confirmRemove === l.id ? (
                        <span className="flex gap-2">
                          <Button size="xs" variant="secondary" onClick={() => void doRemove(l.id)}>Confirm remove</Button>
                          <Button size="xs" variant="secondary" onClick={() => setConfirmRemove(null)}>Keep</Button>
                        </span>
                      ) : (
                        <Button size="xs" variant="secondary" onClick={() => setConfirmRemove(l.id)} aria-label={`Remove link ${l.commitment_label}`}>Remove</Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              <form noValidate onSubmit={(e) => { e.preventDefault(); void submitLink(); }} className="mt-4 grid gap-4 sm:grid-cols-2" aria-label="Link a commitment">
                <Input id={`${uid}-commitment_ref`} label="Commitment id" value={link.commitment_ref} onChange={(e) => setLinkField('commitment_ref', e.target.value)} error={lm('commitment_ref')} maxLength={120} autoComplete="off" />
                <Input id={`${uid}-commitment_label`} label="Commitment (short description)" value={link.commitment_label} onChange={(e) => setLinkField('commitment_label', e.target.value)} error={lm('commitment_label')} maxLength={200} autoComplete="off" />
                <div className="w-full">
                  <label htmlFor={`${uid}-kind`} className="mb-1.5 block text-sm font-medium text-text-primary">Kind</label>
                  <select id={`${uid}-kind`} value={link.obligation_kind} onChange={(e) => setLinkField('obligation_kind', e.target.value as ObligationKind)} className={SELECT_CLASS}>
                    {OBLIGATION_KINDS.map((k) => <option key={k} value={k}>{OBLIGATION_LABEL[k]}</option>)}
                  </select>
                </div>
                <Input id={`${uid}-source_clause`} label="Clause in the document (optional)" value={link.source_clause} onChange={(e) => setLinkField('source_clause', e.target.value)} error={lm('source_clause')} maxLength={200} autoComplete="off" />
                <div className="sm:col-span-2">
                  <Button type="submit" variant="secondary" loading={linkBusy} loadingLabel="Linking">Link commitment</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
