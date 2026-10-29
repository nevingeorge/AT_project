import { router } from 'expo-router';
import { useState } from 'react';
import { ProfileForm } from '../../components/ProfileForm';
import { Body, Button, Screen } from '../../components/ui';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';

export default function ProfileScreen() {
  const { profile, session, refreshProfile } = useSession();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Body muted>Signed in as {session!.user.email}. Only your connections can see your profile.</Body>
      {profile!.under_18 && (
        <Body muted>You are in under-18 mode: you can have up to 150 connections. Only you can see this.</Body>
      )}
      <ProfileForm
        initial={profile!}
        submitLabel={saved ? 'Saved!' : 'Save'}
        onSubmit={async (values) => {
          const { error } = await supabase.from('profiles').update(values).eq('id', profile!.id);
          if (!error) {
            await refreshProfile();
            setSaved(true);
          }
          return error;
        }}
      />
      <Button title="Your posts" variant="secondary" onPress={() => router.push('/my-posts')} />
      <Button title="Connections" variant="secondary" onPress={() => router.push('/connections')} />
      <Button title="Groups" variant="secondary" onPress={() => router.push('/groups')} />
      <Button
        title="Sign out"
        variant="secondary"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          await supabase.auth.signOut();
        }}
      />
    </Screen>
  );
}
