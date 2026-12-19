import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { supabase } from '@/lib/supabase';
import { initialsFor } from '@/lib/accountHelpers';
import {
  AVATAR_ACCEPT,
  AVATAR_BUCKET,
  avatarObjectPath,
  ownAvatarPathFromUrl,
  resizeToSquare,
  validateAvatarFile,
} from '@/lib/avatar';

/** Profile photo with initials fallback. Upload → resize/strip EXIF in the browser → own-folder storage → profiles.avatar_url. */
export function AvatarUploader() {
  const { t } = useTranslation('dashboard');
  const { user, profile, refreshProfile } = useAuth();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState(false);

  const avatarUrl = profile?.avatar_url ?? null;
  useEffect(() => setBroken(false), [avatarUrl]);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id || busy) return;

    const check = validateAvatarFile(file);
    if (check !== 'ok') {
      toast(t(check === 'tooLarge' ? 'account.avatar.tooLarge' : check === 'empty' ? 'account.avatar.unreadable' : 'account.avatar.badType'), 'error');
      return;
    }

    setBusy(true);
    let uploadedPath: string | null = null;
    try {
      const { blob, ext } = await resizeToSquare(file);
      const path = avatarObjectPath(user.id, ext);
      const { error: upErr } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
      if (upErr) throw upErr;
      uploadedPath = path;

      const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path);
      const { error: dbErr } = await supabase.from('profiles').update({ avatar_url: data.publicUrl }).eq('id', user.id);
      if (dbErr) throw dbErr;

      const oldPath = ownAvatarPathFromUrl(avatarUrl, user.id);
      if (oldPath && oldPath !== path) void supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
      await refreshProfile();
      toast(t('account.avatar.uploaded'), 'success');
    } catch (err) {
      if (uploadedPath) void supabase.storage.from(AVATAR_BUCKET).remove([uploadedPath]);
      toast(t(err instanceof Error && err.message === 'decode_failed' ? 'account.avatar.unreadable' : 'account.avatar.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async () => {
    if (!user?.id || !avatarUrl || busy) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', user.id);
      if (error) throw error;
      const oldPath = ownAvatarPathFromUrl(avatarUrl, user.id);
      if (oldPath) void supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
      await refreshProfile();
      toast(t('account.avatar.removed'), 'success');
    } catch {
      toast(t('account.avatar.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const showImage = Boolean(avatarUrl) && !broken;
  const label = avatarUrl ? t('account.avatar.change') : t('account.avatar.add');

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <input ref={inputRef} type="file" accept={AVATAR_ACCEPT} onChange={onPick} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        aria-label={label}
        title={t('account.avatar.hint')}
        className="focus-ring group relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-accent/20 bg-accent/10 text-xl font-semibold text-accent disabled:cursor-wait"
      >
        {showImage ? (
          <img src={avatarUrl ?? ''} alt="" width={64} height={64} decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden="true">{initialsFor(profile?.full_name, user?.email)}</span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
        </span>
      </button>
      <span className="sr-only" role="status">{busy ? t('account.avatar.uploading') : ''}</span>
      {avatarUrl && (
        <button type="button" onClick={() => void onRemove()} disabled={busy} className="focus-ring inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-text-secondary hover:text-danger disabled:opacity-50">
          <Trash2 size={11} aria-hidden="true" />
          {t('account.avatar.remove')}
        </button>
      )}
    </div>
  );
}
