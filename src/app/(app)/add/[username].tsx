import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Body, Button, ErrorText, Screen, Title } from '../../../components/ui';
import { friendlyError } from '../../../lib/errors';
import { supabase } from '../../../lib/supabase';

// Opened from someone's invite link or QR code. Asks before sending, so
// following a link never connects you to anyone by itself.
export default function AddFromLink() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    setBusy(true);
    const { error } = await supabase.rpc('send_connection_request', { target_username: username });
    setBusy(false);
    if (error) setError(friendlyError(error));
    else router.replace('/connections');
  }

  return (
    <Screen>
      <Title>Connect with @{username}?</Title>
      <Body muted>{"They'll get a request and can accept it."}</Body>
      <ErrorText>{error}</ErrorText>
      <Button title="Send request" onPress={send} busy={busy} />
      <Button title="Not now" variant="secondary" onPress={() => router.replace('/')} />
    </Screen>
  );
}
