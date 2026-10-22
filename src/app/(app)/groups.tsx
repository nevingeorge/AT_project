import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Screen, Title } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';

export default function Groups() {
  const { profile } = useSession();
  const [groups, setGroups] = useState<Group[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('list_groups');
    setError(friendlyError(error));
    if (!error) setGroups(data);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function create() {
    setBusy(true);
    const { data, error } = await supabase.rpc('create_group', { group_name: name });
    setBusy(false);
    setError(friendlyError(error));
    if (error) return;
    setName('');
    router.push({ pathname: '/group/[id]', params: { id: data } });
  }

  return (
    <Screen>
      <Body muted>
        Post to just one group instead of all your connections. Groups have up to 30 people, and everyone in a group has
        to be connected to everyone else in it.
      </Body>
      <Card>
        <Field label="New group" value={name} onChangeText={setName} maxLength={50} placeholder="Summer in Munich" />
        <Button title="Create group" onPress={create} busy={busy} disabled={!name.trim()} />
      </Card>
      <ErrorText>{error}</ErrorText>

      <Title>Your groups</Title>
      {groups.map((g) => (
        <Pressable
          key={g.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/group/[id]', params: { id: g.id } })}>
          <Card>
            <Body>{g.name}</Body>
            <Body muted>
              {g.member_count} {g.member_count === 1 ? 'person' : 'people'}
              {g.owner_id === profile!.id ? '' : ` · ${g.owner_name}'s group`}
            </Body>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
