/**
 * Customer sign-off on completed work. One capture path for every job: the shared SignaturePad (draw with finger,
 * stylus or mouse, or the typed-name fallback that works with a keyboard and screen readers). The server stamps the
 * time and hashes (migration 20290313000000), so what is shown after saving is what the database stored.
 */

import { useState } from 'react';
import { Loader2, PenTool, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { SignaturePad, TYPED_SIGNATURE_FONTS, type SignaturePadValue } from '@/components/signatures/SignaturePad';
import { useToast } from '@/contexts/ToastContext';
import { formatDateTime } from '@/lib/format';
import { loadSignatureFonts } from '@/lib/loadSignatureFonts';
import { clearCustomerSignature, saveCustomerSignature, type SavedCustomerSignature } from '@/lib/jobQualityGate';
import {
  SIGNATURE_ERROR_MESSAGES,
  collectDeviceInfo,
  padValueToSignatureImage,
  shortHash,
  validateSignature,
} from '@/lib/signatureEvidence';
import type { Job } from '@/lib/supabase';

type SignatureFields = Pick<
  Job,
  'customer_signature_data_url' | 'customer_signature_name' | 'customer_signature_at' | 'customer_signature_method' | 'customer_signature_sha256'
>;

interface Props {
  job: Pick<Job, 'id' | 'customer_name'> & SignatureFields;
  /** Called after a save or clear so the parent can refresh the quality-gate report. */
  onChanged: () => void;
}

const fontFamilyFor = (id: string | undefined) => (TYPED_SIGNATURE_FONTS.find((f) => f.id === id) ?? TYPED_SIGNATURE_FONTS[0]).family;

export function JobCompletionSignature({ job, onChanged }: Props) {
  const { toast } = useToast();
  // `override` shows the server's saved values immediately; `null` means "use the job prop", `'cleared'` means removed.
  const [override, setOverride] = useState<SavedCustomerSignature | 'cleared' | null>(null);
  const [pad, setPad] = useState<SignaturePadValue | null>(null);
  const [name, setName] = useState(job.customer_name ?? '');
  const [padKey, setPadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current: Partial<SignatureFields> =
    override === 'cleared' ? {} : override ?? job;
  const dataUrl = current.customer_signature_data_url ?? null;

  const handleSave = async () => {
    setError(null);
    if (!pad) {
      setError(SIGNATURE_ERROR_MESSAGES.signature_required);
      return;
    }
    setSaving(true);
    try {
      if (pad.type === 'typed') await loadSignatureFonts(); // the PNG must be drawn with the handwriting font, not the fallback
      const image = padValueToSignatureImage(pad, fontFamilyFor);
      const checked = validateSignature(image?.dataUrl, name);
      if (!image || !checked.ok) {
        setError(SIGNATURE_ERROR_MESSAGES[checked.ok ? 'not_png' : checked.reason]);
        return;
      }
      const saved = await saveCustomerSignature(job.id, {
        dataUrl: image.dataUrl,
        method: image.method,
        signerName: checked.name,
        device: collectDeviceInfo(pad.pointer),
      });
      setOverride(saved);
      setPad(null);
      toast('Signature captured.', 'success');
      onChanged();
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : 'Could not save the signature.';
      setError(message);
      toast('Could not save the signature.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecapture = async () => {
    try {
      await clearCustomerSignature(job.id);
      setOverride('cleared');
      setPad(null);
      setPadKey((k) => k + 1);
      onChanged();
    } catch {
      toast('Could not clear signature.', 'error');
    }
  };

  if (dataUrl) {
    const code = shortHash(current.customer_signature_sha256);
    return (
      <div className="flex items-start gap-3">
        <img
          src={dataUrl}
          alt={`Signature of ${current.customer_signature_name || 'customer'}`}
          className="h-16 rounded border border-border bg-bg-secondary"
        />
        <div className="min-w-0 text-xs text-text-secondary">
          <p className="font-medium text-text-primary">{current.customer_signature_name || 'Customer'}</p>
          {current.customer_signature_at && <p>{formatDateTime(current.customer_signature_at)}</p>}
          {current.customer_signature_method && <p>{current.customer_signature_method === 'typed' ? 'Typed name' : 'Drawn'}</p>}
          {code && <p>Verification code: <span className="font-mono">{code}</span></p>}
          <button
            type="button"
            onClick={() => void handleRecapture()}
            className="focus-ring mt-1 flex items-center gap-1 text-danger hover:underline"
          >
            <Trash2 size={12} aria-hidden="true" /> Recapture
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-3">
      <Input label="Name of the person signing" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
      <SignaturePad key={padKey} defaultName={name} onChange={setPad} />
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={!pad || !name.trim() || saving}
        className="focus-ring flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-on-accent hover:opacity-90 disabled:opacity-50"
      >
        {saving ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <PenTool size={13} aria-hidden="true" />} Save signature
      </button>
    </div>
  );
}
