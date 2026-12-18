/* Legacy entry point. The panels now live in AuthPanels.tsx and are mounted by <AuthShell variant="…"/>.
   Kept so any remaining `<AuthShowcase variant="login|signup" />` import keeps working. */
import { SkyPanel, TidePanel } from './AuthPanels';
import '@/styles/auth-design.css';

export function AuthShowcase({ variant }: { variant: 'login' | 'signup' }) {
  return (
    <aside className="vk-app vk-panel" style={{ height: '100%', minHeight: 480 }}>
      <div className="vk-arch" style={{ margin: '0 auto' }}>
        {variant === 'signup' ? <TidePanel /> : <SkyPanel />}
      </div>
    </aside>
  );
}
