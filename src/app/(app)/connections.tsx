import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Body, Button, Card, ErrorText, Field, Screen, Title } from '../../components/ui';
import { openChat } from '../../lib/chats';
import { friendlyError } from '../../lib/errors';
import { addMeLink } from '../../lib/invite';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';

type Connection = {
  connection_id: number;
  other_id: string;
  username: string;
  display_name: string | null;
  status: 'pending' | 'accepted';
  incoming: boolean;
};

export default function Connections() {
  const { profile } = useSession();
  const [showQr, setShowQr] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [limit, setLimit] = useState<{ used: number; cap: number } | null>(null);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [list, lim] = await Promise.all([
      supabase.rpc('list_connections'),
      supabase.rpc('my_connection_limit').single<{ used: number; cap: number }>(),
    ]);
    if (list.error || lim.error) {
      setError(friendlyError(list.error ?? lim.error));
      return;
    }
    setConnections(list.data);
    setLimit(lim.data);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Runs a connection action, then reloads the lists.
  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError('');
    setNotice('');
    const { error } = await fn();
    if (error) setError(friendlyError(error));
    await load();
    return !error;
  }

  async function sendRequest() {
    setBusy(true);
    const ok = await act(() => supabase.rpc('send_connection_request', { target_username: username }));
    setBusy(false);
    if (ok) {
      setNotice(`Request sent to @${username.trim().toLowerCase()}.`);
      setUsername('');
    }
  }

  function confirmRemove(c: Connection) {
    Alert.alert(`Remove ${c.display_name}?`, "They won't be told, but you'll stop seeing each other's profiles.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => act(() => supabase.rpc('remove_connection', { connection_id: c.connection_id })),
      },
    ]);
  }

  const incoming = connections.filter((c) => c.status === 'pending' && c.incoming);
  const outgoing = connections.filter((c) => c.status === 'pending' && !c.incoming);
  const accepted = connections.filter((c) => c.status === 'accepted');

  return (
    <Screen>
      {limit && (
        <Body muted>
          {limit.used} of {limit.cap} connections
        </Body>
      )}

      <Card>
        <Field
          label="Add someone by username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="their_username"
        />
        <Button title="Send request" onPress={sendRequest} busy={busy} disabled={!username.trim()} />
      </Card>
      <Card>
        <Body>Invite someone from your contacts. Nothing from your contacts is uploaded.</Body>
        <Row>
          <Button
            title="Send invite"
            onPress={() =>
              Share.share({
                message: `Add me on AT Project! Open this link: ${addMeLink(profile!.username)} (or add my username: ${profile!.username})`,
              })
            }
          />
          <Button title={showQr ? 'Hide QR code' : 'Show QR code'} variant="secondary" onPress={() => setShowQr(!showQr)} />
        </Row>
        {showQr && (
          <View style={{ alignItems: 'center', padding: 8 }}>
            <QRCode value={addMeLink(profile!.username)} size={200} />
            <Body muted>Ask them to scan this with their phone camera.</Body>
          </View>
        )}
      </Card>

      <ErrorText>{error}</ErrorText>
      {notice ? <Body>{notice}</Body> : null}

      {incoming.length > 0 && <Title>Requests</Title>}
      {incoming.map((c) => (
        <Card key={c.connection_id}>
          <Body>
            {c.display_name} (@{c.username}) wants to connect.
          </Body>
          <Row>
            <Button
              title="Accept"
              onPress={() =>
                act(() => supabase.rpc('respond_to_connection_request', { request_id: c.connection_id, accept: true }))
              }
            />
            <Button
              title="Decline"
              variant="secondary"
              onPress={() =>
                act(() => supabase.rpc('respond_to_connection_request', { request_id: c.connection_id, accept: false }))
              }
            />
          </Row>
        </Card>
      ))}

      <Title>Your connections</Title>
      {accepted.length === 0 && <Body muted>No connections yet.</Body>}
      {accepted.map((c) => (
        <Card key={c.connection_id}>
          <Body>
            {c.display_name} (@{c.username})
          </Body>
          <Row>
            <Button
              title="Message"
              onPress={() => openChat({ other_id: c.other_id, group_id: null, name: c.display_name! })}
            />
            <Button title="Remove" variant="secondary" onPress={() => confirmRemove(c)} />
          </Row>
        </Card>
      ))}

      {outgoing.length > 0 && <Title>Sent</Title>}
      {outgoing.map((c) => (
        <Card key={c.connection_id}>
          <Body>Waiting for @{c.username}</Body>
          <Row>
            <Button
              title="Cancel request"
              variant="secondary"
              onPress={() => act(() => supabase.rpc('remove_connection', { connection_id: c.connection_id }))}
            />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>;
}
