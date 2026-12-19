/**
 * Helpers for the "confirm it's you" step when changing a password.
 * Supabase (with "Secure password change" enabled) rejects updateUser({ password }) for a session that is not
 * recent with `reauthentication_needed`; the documented fix is auth.reauthenticate() (emails a code) and then
 * updateUser({ password, nonce }). With the setting off, no error is raised and this step never appears.
 * Pure and dependency-free so it can be unit-tested.
 */

type ErrLike = { code?: unknown; message?: unknown } | null | undefined;

function codeOf(err: ErrLike): string {
  return typeof err?.code === 'string' ? err.code.toLowerCase() : '';
}
function messageOf(err: ErrLike): string {
  return typeof err?.message === 'string' ? err.message.toLowerCase() : '';
}

/** The server wants a fresh confirmation (code) before it changes the password. */
export function isReauthNeeded(err: ErrLike): boolean {
  if (!err) return false;
  return codeOf(err) === 'reauthentication_needed' || /reauthentication (is )?(needed|required)|requires reauthentication/.test(messageOf(err));
}

/** The code that was entered is wrong or expired. */
export function isReauthInvalid(err: ErrLike): boolean {
  if (!err) return false;
  return codeOf(err) === 'reauthentication_not_valid' || /reauthentication.*(not valid|invalid|expired)|nonce.*(invalid|expired)/.test(messageOf(err));
}

/** Keeps digits only (people paste "123 456" or "123-456"), 6–10 digits, otherwise ''. Handles Persian/Arabic-Indic digits. */
export function normalizeReauthCode(raw: string): string {
  const latin = raw
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const digits = latin.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 10 ? digits : '';
}
