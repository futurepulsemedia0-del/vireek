import { AuthIcon, type AuthIconName } from './AuthIcon';
import { AuthSpinner } from './AuthParts';

/**
 * Sign-in buttons that sit beside <GoogleButton> in AuthParts.tsx and share its look
 * (.vk-btn): Phone (SMS code) and Passkey (WebAuthn).
 */

interface ButtonProps {
  onClick: () => void;
  loading: boolean;
  disabled: boolean;
  label: string;
}

const icon = (name: AuthIconName) => <AuthIcon name={name} />;

export function PhoneButton({ onClick, disabled, label }: { onClick: () => void; disabled: boolean; label: string }) {
  return (
    <button type="button" className="vk-btn" onClick={onClick} disabled={disabled}>
      {icon('phone')}
      <span>{label}</span>
    </button>
  );
}

export function PasskeyButton({ onClick, loading, disabled, label }: ButtonProps) {
  return (
    <button
      type="button"
      className="vk-btn"
      onClick={loading ? undefined : onClick}
      disabled={disabled && !loading}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
    >
      {loading ? (
        <>
          <AuthSpinner />
          <span>Waiting for your passkey…</span>
        </>
      ) : (
        <>
          {icon('key')}
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
