// @vitest-environment jsdom
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
const empty = { clients: [{ id:'c1',name:'CRM',key_prefix:'vrk_agent_ab',scopes:['jobs:read'],daily_call_limit:9,expires_at:null,last_used_at:null,created_at:'2026-01-01',revoked_at:null,calls_24h:0 }], netCalls: [{id:'k',client_name:'CRM',protocol:'mcp',tool:'get_job',is_write:false,status:'ok',governance_log_id:null,error_code:null,latency_ms:5,args:{},created_at:'2026-02-01T00:00:00Z'}], phoneCalls: [], holds: [], denials: [], log: [], pending: [], monthLog: [], catalog: [], perms: [], limits: [], settings: { enabled:false, approvalMode:'hold_for_approval' }, failed: 0 };
vi.mock('@/lib/agentCommerceApi', () => ({ PAGE_SIZE: 200, fetchCommerceData: async () => empty, fetchNetworkCalls: async () => [] }));
vi.mock('@/lib/agentNetwork', async (orig) => ({ ...(await orig<object>()), createAgentClient: async () => ({ id: 'n', rawKey: 'vrk_agent_once' }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ profile: { id: 'u' }, teamMember: null, isOwner: true, permissions: {} }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ toast: () => '' }) }));
vi.mock('@/components/DashboardNav', () => ({ DashboardLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
import { AgentCommercePage } from '@/pages/AgentCommercePage';
afterEach(cleanup);
it('renders every tab in en and fa', async () => {
  const i18n = (await import('@/i18n')).default;
  for (const lng of ['en', 'fa']) {
    await i18n.changeLanguage(lng);
    for (const tab of ['agents','consumer','company','network','audit','spec']) {
      render(<MemoryRouter initialEntries={[`/?tab=${tab}`]}><AgentCommercePage /></MemoryRouter>);
      const panel = await screen.findByRole('tabpanel');
      expect(panel.textContent).not.toMatch(/\b(tabs|col|kpi|rules|state|network|company|spec|toast|empty)\.[a-z_]+/i);
      if (tab === 'agents') fireEvent.click(screen.getByRole('button', { name: 'CRM' }));
      cleanup();
    }
  }
});

it('keeps a newly created key on screen after the data reloads', async () => {
  await (await import('@/i18n')).default.changeLanguage('en');
  render(<MemoryRouter initialEntries={['/?tab=network']}><AgentCommercePage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Add connection' }));
  fireEvent.change(screen.getByLabelText(/Agent name/), { target: { value: 'New' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create key' }));
  expect(await screen.findByText('vrk_agent_once')).toBeTruthy();
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByText('vrk_agent_once')).toBeTruthy();
});
