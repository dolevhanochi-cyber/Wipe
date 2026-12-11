import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { fetchIsAdmin } from '@/lib/admin';
import { accountDeletionRequestedAt } from '@/lib/account-deletion';
import { resetLinkMessage } from '@/lib/auth-link';
import {
  getSupabaseConfigStatus,
  isSupabaseConfigured,
  type SupabaseConfigStatus,
} from '@/lib/env';
import { fetchProfile } from '@/lib/profile';
import { getSupabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type Access = 'signed-out' | 'recovery' | 'signed-in';

type AuthContextValue = {
  ready: boolean;
  configStatus: SupabaseConfigStatus;
  session: Session | null;
  profile: Profile | null;
  preview: boolean;
  isAuthed: boolean;
  isRecovery: boolean;
  needsAvatar: boolean;
  isAdmin: boolean;
  adminKnown: boolean;
  resetLinkError: string | null;
  dismissResetLinkError: () => void;
  enterPreview: () => void;
  adoptSession: (session: Session | null, options?: { needsAvatar?: boolean }) => void;
  finishAvatar: () => void;
  finishRecovery: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  pendingDeletion: boolean;
  /** deletion_requested_at while pendingDeletion; drives the days-left line (spec 11.25). */
  pendingDeletionAt: string | null;
  deletionKnown: boolean;
  clearPendingDeletion: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const RECOVERY_KEY = 'wipe-password-recovery';

let capturedResetLinkError: string | null | undefined;

function captureResetLinkError(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  if (capturedResetLinkError !== undefined) return capturedResetLinkError;
  capturedResetLinkError = resetLinkMessage(
    window.location.hash,
    window.location.search,
    window.location.pathname,
  );
  return capturedResetLinkError;
}

function recoveryLinkOnWeb(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const hash = window.location.hash;
  if (hash.includes('type=recovery')) return true;
  const onReset = window.location.pathname.includes('reset-password');
  if (!onReset) return false;
  return hash.includes('access_token') || window.location.search.includes('code=');
}

function readWebRecovery(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    if (window.sessionStorage.getItem(RECOVERY_KEY) === '1') return true;
  } catch {
    // Private mode can block sessionStorage. The URL check still applies.
  }
  return recoveryLinkOnWeb();
}

function persistRecovery(active: boolean) {
  if (Platform.OS === 'web') {
    try {
      if (active) window.sessionStorage.setItem(RECOVERY_KEY, '1');
      else window.sessionStorage.removeItem(RECOVERY_KEY);
    } catch {
      // Ignore storage failures. The in-memory lock still applies this session.
    }
    return;
  }
  if (active) void AsyncStorage.setItem(RECOVERY_KEY, '1');
  else void AsyncStorage.removeItem(RECOVERY_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configStatus = getSupabaseConfigStatus();
  // Read a failed reset link before the Supabase client can strip the hash.
  const [resetLinkError, setResetLinkError] = useState<string | null>(() =>
    captureResetLinkError(),
  );
  // Read the recovery link before the Supabase client can strip the URL hash.
  const [access, setAccess] = useState<Access>(() => {
    const pending = readWebRecovery();
    if (pending) persistRecovery(true);
    return pending ? 'recovery' : 'signed-out';
  });
  const recoveryLock = useRef(access === 'recovery');
  const supabase = configStatus === 'ready' ? getSupabase() : null;
  const [ready, setReady] = useState(supabase === null);
  const [session, setSession] = useState<Session | null>(null);
  const [loadedProfile, setLoadedProfile] = useState<Profile | null>(null);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [needsAvatar, setNeedsAvatar] = useState(false);
  const [adminFor, setAdminFor] = useState<string | null>(null);
  const [adminFlag, setAdminFlag] = useState(false);
  const [pendingDeletion, setPendingDeletion] = useState(false);
  const [pendingDeletionAt, setPendingDeletionAt] = useState<string | null>(null);
  const [checkedUserId, setCheckedUserId] = useState<string | null>(null);
  const userId = access === 'recovery' ? null : (session?.user.id ?? null);
  const deletionKnown = userId === null || checkedUserId === userId;
  const isAdmin = userId !== null && adminFor === userId && adminFlag;
  const adminKnown = userId === null || adminFor === userId;
  const profile = userId !== null && profileUserId === userId ? loadedProfile : null;

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    let unsubscribe = () => {
      /* replaced once the auth listener is attached */
    };

    const apply = (next: Session | null, event?: string) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        recoveryLock.current = true;
        persistRecovery(true);
      }
      if (event === 'SIGNED_OUT') {
        recoveryLock.current = false;
        persistRecovery(false);
        setSession(null);
        setNeedsAvatar(false);
        setAccess('signed-out');
        setReady(true);
        return;
      }
      setSession(next);
      setReady(true);
      if (recoveryLock.current) {
        setAccess('recovery');
        return;
      }
      setAccess(next ? 'signed-in' : 'signed-out');
    };

    void (async () => {
      if (Platform.OS !== 'web') {
        const stored = await AsyncStorage.getItem(RECOVERY_KEY);
        if (!active) return;
        if (stored === '1') recoveryLock.current = true;
      } else if (recoveryLinkOnWeb()) {
        recoveryLock.current = true;
        persistRecovery(true);
      }
      const { data: sessionData } = await supabase.auth.getSession();
      if (!active) return;
      apply(sessionData.session);
      const { data } = supabase.auth.onAuthStateChange((event, next) => apply(next, event));
      unsubscribe = () => data.subscription.unsubscribe();
      if (!active) unsubscribe();
    })();

    return () => {
      active = false;
      unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    accountDeletionRequestedAt(userId).then((requestedAt) => {
      if (!active) return;
      setPendingDeletion(requestedAt !== null);
      setPendingDeletionAt(requestedAt);
      setCheckedUserId(userId);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    fetchProfile(userId).then((next) => {
      if (!active) return;
      setLoadedProfile(next);
      setProfileUserId(userId);
    });
    fetchIsAdmin().then((next) => {
      if (!active) return;
      setAdminFlag(next);
      setAdminFor(userId);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    setLoadedProfile(await fetchProfile(userId));
    setProfileUserId(userId);
  }, [userId]);

  const adoptSession = useCallback((next: Session | null, options?: { needsAvatar?: boolean }) => {
    recoveryLock.current = false;
    persistRecovery(false);
    capturedResetLinkError = null;
    setResetLinkError(null);
    setSession(next);
    setReady(true);
    setAccess(next ? 'signed-in' : 'signed-out');
    setNeedsAvatar(Boolean(options?.needsAvatar));
  }, []);

  const finishAvatar = useCallback(() => setNeedsAvatar(false), []);

  const dismissResetLinkError = useCallback(() => {
    capturedResetLinkError = null;
    setResetLinkError(null);
  }, []);

  const finishRecovery = useCallback(() => {
    recoveryLock.current = false;
    persistRecovery(false);
    setAccess('signed-in');
  }, []);

  const enterPreview = useCallback(() => {
    if (isSupabaseConfigured()) return;
    setPreview(true);
  }, []);

  const clearPendingDeletion = useCallback(() => setPendingDeletion(false), []);

  const signOut = useCallback(async () => {
    recoveryLock.current = false;
    persistRecovery(false);
    capturedResetLinkError = null;
    setResetLinkError(null);
    setPreview(false);
    setNeedsAvatar(false);
    const client = getSupabase();
    if (client) await client.auth.signOut();
    setSession(null);
    setLoadedProfile(null);
    setProfileUserId(null);
    setAccess('signed-out');
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      configStatus,
      session: access === 'recovery' ? null : session,
      profile,
      preview,
      isAuthed: access === 'signed-in' || preview,
      isRecovery: access === 'recovery',
      needsAvatar,
      isAdmin,
      adminKnown,
      resetLinkError,
      dismissResetLinkError,
      enterPreview,
      adoptSession,
      finishAvatar,
      finishRecovery,
      refreshProfile,
      signOut,
      pendingDeletion,
      pendingDeletionAt,
      deletionKnown,
      clearPendingDeletion,
    }),
    [
      ready,
      configStatus,
      session,
      access,
      profile,
      preview,
      needsAvatar,
      isAdmin,
      adminKnown,
      resetLinkError,
      dismissResetLinkError,
      enterPreview,
      adoptSession,
      finishAvatar,
      finishRecovery,
      refreshProfile,
      signOut,
      pendingDeletion,
      pendingDeletionAt,
      deletionKnown,
      clearPendingDeletion,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return value;
}
