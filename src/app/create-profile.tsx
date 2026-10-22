import { useState } from 'react';
import { ProfileForm } from '../components/ProfileForm';
import { Body, Button, Screen, Title } from '../components/ui';
import { useSession } from '../lib/session';
import { supabase } from '../lib/supabase';

export default function CreateProfile() {
  const { session, refreshProfile } = useSession();
  const [busy, setBusy] = useState(false);

  return (
    <Screen>
      <Title>Make your profile</Title>
      <Body muted>Only people you connect with can see it. Share your username with friends so they can add you.</Body>
      <ProfileForm
        submitLabel="Create profile"
        onSubmit={async (values) => {
          const { error } = await supabase.from('profiles').insert({ id: session!.user.id, ...values });
          if (!error) await refreshProfile();
          return error;
        }}
      />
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
