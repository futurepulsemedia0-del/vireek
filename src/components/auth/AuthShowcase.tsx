/* Legacy entry point. The panels now live in AuthPanels.tsx / AuthVideo.tsx and are mounted by <AuthShell variant="…"/>.
   Kept so any remaining `<AuthShowcase variant="login|signup" />` import keeps working. */
import { TidePanel } from './AuthPanels';
import { LoginVideoPanel } from './AuthKaleidoscope';
import '@/styles/auth-design.css';

export function AuthShowcase({ variant }: { variant: 'login' | 'signup' }) {
  return (
    <aside className="vk-app vk-panel" style={{ height: '100%', minHeight: 480 }}>
      <div className="vk-arch" style={{ margin: '0 auto' }}>
        {variant === 'signup' ? <TidePanel /> : <LoginVideoPanel />}
      </div>
    </aside>
  );
}
