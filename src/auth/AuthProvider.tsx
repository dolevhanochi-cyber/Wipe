import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import {
  getSupabaseConfigStatus,
  isSupabaseConfigured,
  type SupabaseConfigStatus,
} from '@/lib/env';
import { fetchProfile } from '@/lib/profile';
import { getSupabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

type AuthContextValue = {
  ready: boolean;
  configStatus: SupabaseConfigStatus;
  session: Session | null;
  profile: Profile | null;
  preview: boolean;
  isAuthed: boolean;
  pendingRecovery: boolean;
  clearRecovery: () => void;
  enterPreview: () => void;
  adoptSession: (session: Session | null) => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function recoveryLinkOnWeb(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location.hash.includes('type=recovery')
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configStatus = getSupabaseConfigStatus();
  const supabase = configStatus === 'ready' ? getSupabase() : null;
  const [ready, setReady] = useState(supabase === null);
  const [session, setSession] = useState<Session | null>(null);
  const [loadedProfile, setLoadedProfile] = useState<Profile | null>(null);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [pendingRecovery, setPendingRecovery] = useState(recoveryLinkOnWeb);
  const userId = session?.user.id ?? null;
  const profile = userId !== null && profileUserId === userId ? loadedProfile : null;

  useEffect(() => {
    if (!supabase) return undefined;

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      setReady(true);
      if (event === 'PASSWORD_RECOVERY') setPendingRecovery(true);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    fetchProfile(userId).then((next) => {
      if (!active) return;
      setLoadedProfile(next);
      setProfileUserId(userId);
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

  const adoptSession = useCallback((next: Session | null) => {
    setSession(next);
    setReady(true);
  }, []);

  const enterPreview = useCallback(() => {
    if (isSupabaseConfigured()) return;
    setPreview(true);
  }, []);

  const signOut = useCallback(async () => {
    setPreview(false);
    const supabase = getSupabase();
    if (supabase) await supabase.auth.signOut();
    setSession(null);
    setLoadedProfile(null);
    setProfileUserId(null);
  }, []);

  const clearRecovery = useCallback(() => setPendingRecovery(false), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      configStatus,
      session,
      profile,
      preview,
      isAuthed: Boolean(session) || preview,
      pendingRecovery,
      clearRecovery,
      enterPreview,
      adoptSession,
      refreshProfile,
      signOut,
    }),
    [
      ready,
      configStatus,
      session,
      profile,
      preview,
      pendingRecovery,
      clearRecovery,
      enterPreview,
      adoptSession,
      refreshProfile,
      signOut,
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
