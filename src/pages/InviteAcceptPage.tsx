import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  AuthShell,
  AuthHead,
  AuthStep,
  AuthStack,
  AuthButton,
  AuthBanner,
  AuthSpinner,
  AuthLtr,
} from '@/components/auth/AuthParts';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import {
  fetchInviteForToken,
  acceptTeamInvite,
  INVITE_ERROR_MESSAGES,
  PublicInviteInfo,
  AcceptInviteError,
} from '@/lib/invites';
import { setPendingInviteToken } from '@/lib/inviteRedirect';

const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  technician: 'Technician',
  member: 'Member',
};

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { session, user, loading: authLoading, signOut, refreshProfile } = useAuth();

  const [invite, setInvite] = useState<PublicInviteInfo | null | undefined>(undefined);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<AcceptInviteError | null>(null);

  useEffect(() => {
    if (!token) return;
    fetchInviteForToken(token).then(setInvite);
  }, [token]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    setAcceptError(null);
    const result = await acceptTeamInvite(token);
    if (result.success) {
      await refreshProfile();
      toast(`You're in — welcome to ${result.companyName ?? 'the team'}.`, 'success');
      navigate('/dashboard', { replace: true });
    } else {
      setAcceptError(result.error ?? 'unknown');
    }
    setAccepting(false);
  };

  const goToAuth = (mode: 'login' | 'signup') => {
    if (token) setPendingInviteToken(token);
    navigate(mode === 'login' ? '/login' : '/signup?invited=1');
  };

  const emailMatches =
    !!user?.email && !!invite && user.email.toLowerCase() === invite.member_email.toLowerCase();

  return (
    <AuthShell variant="story">
      {invite === undefined && (
        <AuthStep role="status" ariaLive="polite">
          <AuthHead badge="clock" title="Loading your invite…" />
          <AuthStack>
            <AuthSpinner />
          </AuthStack>
        </AuthStep>
      )}

      {invite === null && (
        <AuthStep>
          <AuthHead
            badge="alert"
            title="Invite not found"
            sub="This link doesn't match an active invite. Ask whoever invited you to resend it."
          />
          <AuthStack>
            <AuthButton pri to="/login">
              Back to sign in
            </AuthButton>
          </AuthStack>
        </AuthStep>
      )}

      {invite && invite.invite_status === 'active' && (
        <AuthStep>
          <AuthHead
            badge="check"
            title="Already accepted"
            sub={`This invite has already been accepted. ${session ? 'Head to your dashboard.' : 'Log in to continue.'}`}
          />
          <AuthStack>
            <AuthButton pri onClick={() => navigate(session ? '/dashboard' : '/login')}>
              {session ? 'Go to dashboard' : 'Log in'}
            </AuthButton>
          </AuthStack>
        </AuthStep>
      )}

      {invite && invite.invite_status === 'pending' && invite.is_expired && (
        <AuthStep>
          <AuthHead
            badge="clock"
            title="This invite has expired"
            sub={`Ask ${invite.inviter_name ?? 'the account owner'} to send you a new invite from the Team page.`}
          />
          <AuthStack>
            <AuthButton pri to="/login">
              Back to sign in
            </AuthButton>
          </AuthStack>
        </AuthStep>
      )}

      {invite && invite.invite_status === 'pending' && !invite.is_expired && (
        <AuthStep>
          <AuthHead
            badge="user"
            title={`Join ${invite.company_name ?? 'the workspace'} on Vireek`}
            sub={`${invite.inviter_name ?? 'Someone'} invited you as ${ROLE_LABELS[invite.role] ?? invite.role}`}
          />
          <AuthBanner
            type="info"
            message={
              <>
                This invite is for <AuthLtr>{invite.member_email}</AuthLtr>
              </>
            }
          />

          {authLoading ? (
            <AuthStack>
              <AuthSpinner />
            </AuthStack>
          ) : !session ? (
            <div className="vk-form">
              <AuthButton pri onClick={() => goToAuth('signup')}>
                Create account &amp; accept
              </AuthButton>
              <AuthButton onClick={() => goToAuth('login')}>I already have an account</AuthButton>
            </div>
          ) : emailMatches ? (
            <div className="vk-form">
              <AuthButton pri onClick={handleAccept} busy={accepting} busyLabel="Joining…">
                Accept invite &amp; join workspace
              </AuthButton>
              {acceptError && <AuthBanner type="error" message={INVITE_ERROR_MESSAGES[acceptError]} />}
            </div>
          ) : (
            <div className="vk-form">
              <AuthBanner
                type="info"
                message={
                  <>
                    You're signed in as <AuthLtr>{user?.email}</AuthLtr>, but this invite was sent to{' '}
                    <AuthLtr>{invite.member_email}</AuthLtr>.
                  </>
                }
              />
              <AuthButton pri onClick={() => signOut()}>
                Sign out &amp; switch account
              </AuthButton>
            </div>
          )}
        </AuthStep>
      )}
    </AuthShell>
  );
}
