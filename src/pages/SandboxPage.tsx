import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { useSEO } from '@/lib/seo';
import { parseEnabledHosts } from '@/lib/hosts';
import { isSandboxHost, sandboxCanonical } from '@/lib/sandboxRoutes';
import { SandboxDocs } from '@/components/sandbox/SandboxDocs';

const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

function SEO() {
  useSEO({
    title: 'Sandbox — Test Environment | Vireek',
    description:
      'Test Vireek API integrations against live endpoints and synthetic webhook payloads in a developer sandbox — before you go live.',
    canonical: sandboxCanonical(ENABLED_HOSTS),
  });
  return null;
}

export function SandboxPage() {
  const testOnly = isSandboxHost(window.location.hostname, ENABLED_HOSTS);

  return (
    <>
      <SEO />
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <SandboxDocs testOnly={testOnly} />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
