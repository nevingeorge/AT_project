import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Body, Button, Card, ErrorText, Field, Screen, Title } from '../../components/ui';
import { friendlyError } from '../../lib/errors';
import type { Group } from '../../lib/groups';
import { useSession } from '../../lib/session';
import { supabase } from '../../lib/supabase';

type Invite = { invite_id: number; group_name: string; inviter_name: string; member_count: number; accepted: boolean };

export default function Groups() {
  const { profile } = useSession();
  const [groups, setGroups] = useState<Group[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [list, mine] = await Promise.all([supabase.rpc('list_groups'), supabase.rpc('my_group_invites')]);
    const failed = list.error ?? mine.error;
    setError(friendlyError(failed));
    if (failed) return;
    setGroups(list.data);
    setInvites(mine.data);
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

  async function respond(invite: Invite, accept: boolean) {
    const { error } = await supabase.rpc('respond_to_group_invite', { invite_id: invite.invite_id, accept });
    setError(friendlyError(error));
    await load();
  }

  return (
    <Screen>
      <Body muted>
        Post to just one group instead of all your connections. Groups have up to 30 people, and everyone in a group is
        connected to everyone else in it, so someone joins only once every member says yes.
      </Body>

      {invites.length > 0 && <Title>Invitations</Title>}
      {invites.map((i) => (
        <Card key={i.invite_id}>
          <Body>
            {i.inviter_name} invited you to {i.group_name} ({i.member_count}{' '}
            {i.member_count === 1 ? 'person' : 'people'}).
          </Body>
          {i.accepted ? (
            <Body muted>{"You said yes. You'll join once everyone in the group has approved."}</Body>
          ) : (
            <>
              <Body muted>{"Joining connects you with everyone in it you aren't connected to yet."}</Body>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button title="Join" onPress={() => respond(i, true)} />
                <Button title="Decline" variant="secondary" onPress={() => respond(i, false)} />
              </View>
            </>
          )}
        </Card>
      ))}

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
              {g.to_review > 0 ? ` · ${g.to_review} waiting for you to approve` : ''}
            </Body>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
