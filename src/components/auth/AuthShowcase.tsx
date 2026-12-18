/* Legacy entry point. The panels now live in AuthPanels.tsx / AuthTopo.tsx and are mounted by <AuthShell variant="…"/>.
   Kept so any remaining `<AuthShowcase variant="login|signup" />` import keeps working. */
import { TidePanel } from './AuthPanels';
import { TopoPanel } from './AuthTopo';
import '@/styles/auth-design.css';

export function AuthShowcase({ variant }: { variant: 'login' | 'signup' }) {
  return (
    <aside className="vk-app vk-panel" style={{ height: '100%', minHeight: 480 }}>
      <div className="vk-arch" style={{ margin: '0 auto' }}>
        {variant === 'signup' ? <TidePanel /> : <TopoPanel />}
      </div>
    </aside>
  );
}
