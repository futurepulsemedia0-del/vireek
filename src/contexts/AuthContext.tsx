import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, Profile, TeamMember } from '@/lib/supabase';
import { clearSessionStart } from '@/lib/enterpriseSecurity';
import { recordLoginEvent } from '@/lib/loginSecurity';

// Supabase re-emits SIGNED_IN (tab focus) and INITIAL_SESSION / TOKEN_REFRESHED for the same user. Those must not
// re-download the profile or re-record the login each time.
let loginRecordedFor: string | null = null;
import { clearScheduleCache } from '@/lib/technicianSchedule';
import { isIntentionalSignOut } from '@/lib/session/signOutIntent';

export interface UserPermissions {
  can_view_billing: boolean;
  can_manage_numbers: boolean;
  can_manage_team: boolean;
  can_edit_business_profile: boolean;
  can_view_all_jobs: boolean;
  can_view_audit_log: boolean;
  can_manage_security: boolean;
  can_issue_refunds: boolean;
  can_export_data: boolean;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  teamMember: TeamMember | null;
  isOwner: boolean;
  permissions: UserPermissions;
  loading: boolean;
  profileLoading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const OWNER_PERMISSIONS: UserPermissions = {
  can_view_billing: true,
  can_manage_numbers: true,
  can_manage_team: true,
  can_edit_business_profile: true,
  can_view_all_jobs: true,
  can_view_audit_log: true,
  can_manage_security: true,
  can_issue_refunds: true,
  can_export_data: true,
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [teamMember, setTeamMember] = useState<TeamMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const profileUserRef = useRef<string | null>(null);

  // fetchProfile can be triggered from several independent places (initial
  // getSession(), every onAuthStateChange event — including the
  // TOKEN_REFRESHED/SIGNED_IN events supabase-js re-emits when the tab
  // regains focus — and manual refreshProfile() calls after a save). None of
  // those calls are cancelled or sequenced, so if an older call happens to
  // resolve AFTER a newer one (e.g. a focus-triggered refetch that started
  // before the onboarding save landed, but whose response arrives after it),
  // it would blindly overwrite the fresh profile with stale data — which is
  // exactly what caused onboarding_completed to "revert" a few seconds after
  // reaching the dashboard. requestIdRef guards against that: only the
  // response from the most recently *started* call is ever applied.
  const requestIdRef = useRef(0);

  const fetchProfile = useCallback(async (userId: string) => {
    const requestId = ++requestIdRef.current;
    setProfileLoading(true);
    try {
      // The `profiles` row is created by a database trigger right after
      // auth signup (email or OAuth). That trigger can lag the client by a
      // few hundred ms, so a query fired immediately after signup can race
      // it and come back empty. Retry briefly instead of accepting a false
      // "no profile" result — this is what previously caused things like
      // the upgrade banner to silently stay hidden for freshly created
      // (especially Google OAuth) accounts until a manual refresh.
      let prof: Profile | null = null;
      const maxAttempts = 4;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        if (error) throw error;
        prof = data as Profile | null;
        if (prof) break;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
        }
      }

      // A newer fetchProfile call has started since this one began — this
      // result is stale, discard it instead of clobbering fresher state.
      if (requestId !== requestIdRef.current) return;

      setProfile(prof);

      // If not an owner, fetch their team_members record for permissions
      if (prof && prof.role !== 'owner') {
        const { data: tmData, error: tmError } = await supabase
          .from('team_members')
          .select('*, custom_role:custom_roles(permissions)')
          .eq('user_id', userId)
          .in('invite_status', ['active', 'accepted'])
          .is('deactivated_at', null)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (requestId !== requestIdRef.current) return;
        if (!tmError && tmData) {
          setTeamMember(tmData as TeamMember);
        } else {
          setTeamMember(null);
        }
      } else {
        setTeamMember(null);
      }
    } catch {
      if (requestId !== requestIdRef.current) return;
      // Let the next auth event retry (e.g. the read was refused until the second factor was entered).
      profileUserRef.current = null;
      setProfile(null);
      setTeamMember(null);
    } finally {
      if (requestId === requestIdRef.current) setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
      if (session?.user) {
        profileUserRef.current = session.user.id;
        fetchProfile(session.user.id);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'SIGNED_OUT' && !isIntentionalSignOut()) {
        // The session died (expired/revoked refresh token). Keep the last-known state so the
        // page and unsaved work survive; SessionGuard shows the re-auth modal.
        return;
      }
      (async () => {
        setSession(newSession);
        setUser(newSession?.user ?? null);
        if (newSession?.user) {
          const passive = event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN';
          if (!(passive && profileUserRef.current === newSession.user.id)) {
            profileUserRef.current = newSession.user.id;
            await fetchProfile(newSession.user.id);
          }
          if (event === 'SIGNED_IN' && loginRecordedFor !== newSession.user.id) {
            loginRecordedFor = newSession.user.id;
            void recordLoginEvent();
          }
        } else {
          profileUserRef.current = null;
          loginRecordedFor = null;
          setProfile(null);
          setTeamMember(null);
        }
      })();
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signOut = useCallback(async () => {
    clearSessionStart();
    await supabase.auth.signOut();
    clearScheduleCache();
    // Explicit sign-out only (session expiry goes through the re-auth modal and keeps the cache).
    void import('@/lib/offline/wipe').then((m) => m.wipeLocalData({ includeUnsynced: false })).catch(() => undefined);
    setProfile(null);
    setTeamMember(null);
    setSession(null);
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  const isOwner = profile?.role === 'owner';
  const BASE_PERMISSIONS: UserPermissions = {
    can_view_billing: false,
    can_manage_numbers: false,
    can_manage_team: false,
    can_edit_business_profile: false,
    can_view_all_jobs: false,
    can_view_audit_log: false,
    can_manage_security: false,
    can_issue_refunds: false,
    can_export_data: false,
  };
  // A custom role (Enterprise RBAC) overrides the base team_members
  // permission flags wherever it defines a value.
  const customRolePermissions = (teamMember as unknown as { custom_role?: { permissions?: Partial<UserPermissions> } | null })?.custom_role?.permissions;
  const permissions: UserPermissions = isOwner
    ? OWNER_PERMISSIONS
    : { ...BASE_PERMISSIONS, ...teamMember?.permissions, ...customRolePermissions };

  return (
    <AuthContext.Provider
      value={{ session, user, profile, teamMember, isOwner, permissions, loading, profileLoading, signOut, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
