import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Card, Chip, ErrorText, Field, Screen, Title } from '../../../components/ui';
import { openChat } from '../../../lib/chats';
import { friendlyError } from '../../../lib/errors';
import type { Group } from '../../../lib/groups';
import { useSession } from '../../../lib/session';
import { supabase } from '../../../lib/supabase';

type Person = { member_id: string; username: string; display_name: string };
type Invite = {
  invite_id: number;
  username: string;
  display_name: string;
  inviter_name: string;
  accepted: boolean;
  approved_by_me: boolean;
  waiting_on: string[];
};

export default function GroupScreen() {
  const { profile } = useSession();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [group, setGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<Person[]>([]);
  const [queue, setQueue] = useState<Invite[]>([]);
  const [invitable, setInvitable] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const isOwner = group?.owner_id === profile!.id;
  const canInvite = isOwner || group?.invite_policy === 'everyone';

  const load = useCallback(async () => {
    const [groups, memberList, invites, invitableList] = await Promise.all([
      supabase.rpc('list_groups'),
      supabase.rpc('list_group_members', { group_id: id }),
      supabase.rpc('list_group_invites', { group_id: id }),
      supabase.rpc('invitable_connections', { group_id: id }),
    ]);
    const failed = groups.error ?? memberList.error ?? invites.error ?? invitableList.error;
    setError(friendlyError(failed));
    if (failed) return;
    const found = (groups.data as Group[]).find((g) => g.id === id) ?? null;
    setGroup(found);
    setName(found?.name ?? '');
    setMembers(memberList.data);
    setQueue(invites.data);
    setInvitable(invitableList.data);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Runs a group action, then reloads.
  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError('');
    const { error } = await fn();
    if (error) setError(friendlyError(error));
    await load();
    return !error;
  }

  function confirm(title: string, message: string, action: string, onConfirm: () => void) {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: 'destructive', onPress: onConfirm },
    ]);
  }

  if (!group) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
      </Screen>
    );
  }

  const setPolicy = (policy: Group['invite_policy']) =>
    act(() => supabase.rpc('set_group_invite_policy', { group_id: id, policy }));

  return (
    <Screen>
      <Stack.Screen options={{ title: group.name }} />
      <Button title="Open group chat" onPress={() => openChat({ group_id: id, other_id: null, name: group.name })} />
      {isOwner ? (
        <Card>
          <Field label="Group name" value={name} onChangeText={setName} maxLength={50} />
          <Button
            title="Rename"
            variant="secondary"
            disabled={!name.trim() || name.trim() === group.name}
            onPress={() => act(() => supabase.rpc('rename_group', { group_id: id, group_name: name }))}
          />
          <Body>Who can invite people?</Body>
          <Row>
            <Chip label="Everyone" selected={group.invite_policy === 'everyone'} onPress={() => setPolicy('everyone')} />
            <Chip label="Only me" selected={group.invite_policy === 'owner'} onPress={() => setPolicy('owner')} />
          </Row>
        </Card>
      ) : (
        <Body muted>
          {group.owner_name}&apos;s group.{' '}
          {group.invite_policy === 'owner' ? 'Only they can invite people.' : 'Anyone in it can invite people.'}
        </Body>
      )}
      <ErrorText>{error}</ErrorText>

      {queue.length > 0 && <Title>Waiting to join</Title>}
      {queue.map((q) => (
        <Card key={q.invite_id}>
          <Body>
            {q.display_name} (@{q.username}), invited by {q.inviter_name}
          </Body>
          <Body muted>
            Waiting on: {[...(q.accepted ? [] : [`${q.display_name} to say yes`]), ...q.waiting_on].join(', ')}
          </Body>
          <Row>
            {!q.approved_by_me && (
              <Button
                title="Approve"
                onPress={() => act(() => supabase.rpc('review_group_invite', { invite_id: q.invite_id, approve: true }))}
              />
            )}
            <Button
              title={q.approved_by_me ? 'Cancel invite' : 'Decline'}
              variant="secondary"
              onPress={() => act(() => supabase.rpc('review_group_invite', { invite_id: q.invite_id, approve: false }))}
            />
          </Row>
        </Card>
      ))}

      <Title>{members.length} of 30 people</Title>
      {members.map((m) => (
        <Card key={m.member_id}>
          <Body>
            {m.display_name} (@{m.username})
            {m.member_id === group.owner_id ? ' · owner' : ''}
          </Body>
          {isOwner && m.member_id !== profile!.id && (
            <Row>
              <Button
                title="Remove"
                variant="secondary"
                onPress={() => act(() => supabase.rpc('remove_group_member', { group_id: id, member: m.member_id }))}
              />
            </Row>
          )}
        </Card>
      ))}

      {canInvite && (
        <>
          <Title>Invite people</Title>
          <Body muted>
            Invite one of your connections. They join once they say yes and everyone in the group approves, and
            they&apos;re then connected with everyone in it.
          </Body>
          {invitable.length === 0 && <Body muted>Nobody to invite right now.</Body>}
          {invitable.map((p) => (
            <Card key={p.member_id}>
              <Body>
                {p.display_name} (@{p.username})
              </Body>
              <Row>
                <Button
                  title="Invite"
                  onPress={() => act(() => supabase.rpc('invite_to_group', { group_id: id, invitee: p.member_id }))}
                />
              </Row>
            </Card>
          ))}
        </>
      )}

      {isOwner ? (
        <Button
          title="Delete group"
          variant="secondary"
          onPress={() =>
            confirm(`Delete ${group.name}?`, 'Posts made to this group are deleted too.', 'Delete', async () => {
              if (await act(() => supabase.rpc('delete_group', { group_id: id }))) router.back();
            })
          }
        />
      ) : (
        <Button
          title="Leave group"
          variant="secondary"
          onPress={() =>
            confirm(`Leave ${group.name}?`, "You'll stop seeing posts made to it.", 'Leave', async () => {
              if (await act(() => supabase.rpc('remove_group_member', { group_id: id, member: profile!.id })))
                router.back();
            })
          }
        />
      )}
    </Screen>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}
