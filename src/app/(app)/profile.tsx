import { router } from 'expo-router';
import { useState } from 'react';
import { ProfileForm } from '../../components/ProfileForm';
import { Body, Button, ErrorText, Field, Screen } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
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
      <PasswordForm />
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

// Sets a password, or changes it. Signing in with an email code always works
// too, so a forgotten password can be replaced from here.
function PasswordForm() {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    setMessage('');
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(friendlyError(error));
    else {
      setPassword('');
      setMessage('Password saved. You can sign in with it next time.');
    }
  }

  return (
    <>
      <Field
        label="New password"
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        secureTextEntry
        placeholder="8+ characters: Aa, 1 and a symbol"
      />
      <ErrorText>{error}</ErrorText>
      {message ? <Body muted>{message}</Body> : null}
      <Button title="Set password" variant="secondary" onPress={save} busy={busy} disabled={password.length < 8} />
    </>
  );
}
