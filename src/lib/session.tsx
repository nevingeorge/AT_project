import type { Session } from '@supabase/supabase-js';
import { createContext, use, useCallback, useEffect, useState, type PropsWithChildren } from 'react';
import { supabase } from './supabase';

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  // Under-18 mode: a lower connection cap and different prompts. Only you see it.
  under_18: boolean;
};

type SessionState = {
  isLoading: boolean;
  // Loading the profile failed (e.g. offline); call refreshProfile to retry.
  loadFailed: boolean;
  session: Session | null;
  // null once loaded means the user still needs to create their profile.
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Which user the profile was loaded for, so we know when it's stale.
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const userId = session?.user.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const applyProfile = useCallback(
    ({ data, error }: { data: Profile | null; error: unknown }) => {
      setLoadFailed(!!error);
      if (error) return;
      setProfile(data);
      setProfileUserId(userId);
    },
    [userId],
  );

  const refreshProfile = useCallback(async () => {
    if (userId) applyProfile(await fetchProfile(userId));
  }, [userId, applyProfile]);

  useEffect(() => {
    if (userId) fetchProfile(userId).then(applyProfile);
  }, [userId, applyProfile]);

  const isLoading = !sessionLoaded || (userId !== null && profileUserId !== userId);

  return (
    <SessionContext.Provider
      value={{
        isLoading,
        loadFailed,
        session,
        profile: userId && profileUserId === userId ? profile : null,
        refreshProfile,
      }}>
      {children}
    </SessionContext.Provider>
  );
}

async function fetchProfile(userId: string) {
  const [profile, under18] = await Promise.all([
    supabase.from('profiles').select('id, username, display_name, bio').eq('id', userId).maybeSingle(),
    supabase.rpc('am_i_under_18'),
  ]);
  const error = profile.error ?? under18.error;
  if (error || !profile.data) return { data: null, error };
  return { data: { ...profile.data, under_18: under18.data === true }, error: null };
}
